import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { z } from 'zod'
import { authApi } from '../api/auth.api'
import { authStorage, type SessionRotationReceipt } from '../services/auth-storage'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../authorization/ability'
import { decodeJwtClaims } from '../services/jwt.utils'
import { releaseSeal, sealSession } from '../services/session-seal'
import { isAccessTokenExpiring, renewAccessToken } from '@/core/shared/api/http'
import { queryClient } from '@/core/shared/api/queryClient'
import type {
  AppAction,
  AppSubject,
  AuthPhase,
  AuthLoginRequest,
  LoginOtpChallenge,
  LoginResponse,
  TenantSummary,
  AuthUser,
  UserPermissionsResponse,
} from '../interfaces/auth.types'

// Validate the consumed wire contract, not JWT authenticity (the server owns proof).
const tokenSchema = z.string().regex(/^\S+$/)
const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
})
const tenantSchema = z.object({ id: z.string(), name: z.string(), slug: z.string() })
const sessionSchema = z.object({
  accessToken: tokenSchema,
  refreshToken: tokenSchema,
  user: userSchema,
})
const loginResultSchema = z.discriminatedUnion('requiresTenantSelection', [
  sessionSchema.extend({
    requiresTenantSelection: z.literal(false),
    tenants: z.array(tenantSchema),
  }),
  z.object({
    requiresTenantSelection: z.literal(true),
    user: userSchema,
    tenants: z.array(tenantSchema),
    tempToken: tokenSchema,
    expiresIn: z.number().finite(),
  }),
])
const permissionCodesSchema = z.object({ permissionCodes: z.array(z.string()) })
const refreshedCodesSchema = z.array(z.string())
const refreshedPermissionsSchema = z.array(z.object({ action: z.string(), subject: z.string() }))

/** How the store took a committed refresh rotation (SMOKE-02). */
export type SessionRotationOutcome = 'applied' | 'access-lost' | 'ignored'

/**
 * The branch permissions carried by a refresh body (handoff 51 §9), or null when an older
 * backend omits them or sends something malformed: then the previous ones stay.
 */
function readRefreshedPermissionCodes(body: Record<string, unknown>): string[] | null {
  const codes = refreshedCodesSchema.safeParse(body.permissionCodes)
  if (codes.success) return codes.data
  const permissions = refreshedPermissionsSchema.safeParse(body.permissions)
  if (permissions.success) return permissions.data.map((p) => `${p.action}:${p.subject}`)
  return null
}

function validateLoginPayload(schema: z.ZodType, payload: unknown) {
  if (!schema.safeParse(payload).success) {
    // Local reauthentication signal for the existing selection error handler.
    // Never expose validation details, payloads or tokens through this error.
    throw Object.assign(
      new Error('No se pudo completar el inicio de sesión. Vuelve a intentarlo.'),
      {
        response: { status: 401 },
      },
    )
  }
}

/** The backend returns one membership per role: list each branch once (ROLES-08). */
function uniqueTenants(tenants: TenantSummary[]): TenantSummary[] {
  const seen = new Set<string>()
  return tenants.filter((tenant) => {
    if (seen.has(tenant.id)) return false
    seen.add(tenant.id)
    return true
  })
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const accessToken = ref<string | null>(null)
  const refreshToken = ref<string | null>(null)
  const permissionCodes = ref<string[]>([])
  const permissionsLoaded = ref(false)
  const authPhase = ref<AuthPhase>('idle')
  const authError = ref<string | null>(null)
  const currentTenant = ref<TenantSummary | null>(null)
  const memberships = ref<TenantSummary[]>([])
  const isSuperAdmin = ref(false)
  /** SMOKE-02: the last refresh returned no permissions for the current branch. */
  const branchAccessLost = ref(false)
  const tempToken = ref<string | null>(null)
  const otpChallenge = ref<(LoginOtpChallenge & { expiresAt: number; resendAt: number }) | null>(
    null,
  )
  const otpError = ref<string | null>(null)
  const otpRestartRequired = ref(false)
  const otpRetryAt = ref(0)
  const loginBusy = ref(false)
  let loginGeneration = 0
  let activeLoginOperation: symbol | null = null

  function cancelLogin() {
    loginGeneration++
    activeLoginOperation = null
    loginBusy.value = false
    otpChallenge.value = null
    otpError.value = null
    otpRestartRequired.value = false
    otpRetryAt.value = 0
    authError.value = null
    if (authPhase.value === 'authenticating' || authPhase.value === 'selecting-tenant') {
      authPhase.value = accessToken.value ? 'authenticated' : 'idle'
    }
  }

  function beginLoginOperation() {
    let generation = loginGeneration
    const identity = Symbol('login operation')
    activeLoginOperation = identity
    loginBusy.value = true
    return {
      isCurrent: () => generation === loginGeneration && identity === activeLoginOperation,
      renew() {
        // Retire reads of the previous session without cancelling this proof owner.
        if (generation === loginGeneration && identity === activeLoginOperation) {
          generation = ++loginGeneration
        }
      },
      finish() {
        if (generation === loginGeneration && identity === activeLoginOperation) {
          activeLoginOperation = null
          loginBusy.value = false
        }
      },
    }
  }

  function replaceChallenge(value: LoginOtpChallenge) {
    // Reject mixed envelopes before any session effect.
    if (
      !value ||
      value.requiresOtp !== true ||
      typeof value.challengeId !== 'string' ||
      !value.challengeId ||
      !Number.isFinite(value.expiresIn) ||
      value.expiresIn <= 0 ||
      !Number.isFinite(value.resendAfter) ||
      value.resendAfter < 0 ||
      [
        'requiresTenantSelection',
        'accessToken',
        'refreshToken',
        'tempToken',
        'user',
        'tenants',
      ].some((key) => key in value)
    ) {
      throw new Error('Invalid login challenge')
    }
    const now = Date.now()
    otpChallenge.value = {
      requiresOtp: true,
      challengeId: value.challengeId,
      expiresIn: value.expiresIn,
      resendAfter: value.resendAfter,
      expiresAt: now + value.expiresIn * 1000,
      resendAt: now + value.resendAfter * 1000,
    }
    otpRetryAt.value = 0
    otpRestartRequired.value = false
  }

  function handleOtpError(error: unknown, operation: 'verify' | 'resend', proofConsumed = false) {
    const response = (
      error as {
        response?: {
          status?: number
          data?: { retryAfter?: number }
          headers?: Record<string, unknown>
        }
      }
    )?.response
    if (!proofConsumed && response?.status === 429) {
      const seconds = Number(response.data?.retryAfter ?? response.headers?.['retry-after'])
      otpRetryAt.value =
        Date.now() + (Number.isFinite(seconds) && seconds >= 0 ? seconds : 60) * 1000
      if (operation === 'resend' && otpChallenge.value) {
        otpChallenge.value = { ...otpChallenge.value, resendAt: otpRetryAt.value }
      }
      otpError.value = 'Demasiados intentos. Espera antes de volver a intentar.'
      return
    }
    if (
      !proofConsumed &&
      (response?.status === 400 || (operation === 'verify' && response?.status === 401))
    ) {
      otpError.value =
        response.status === 400
          ? 'Revisa el código e intenta de nuevo.'
          : 'No se pudo verificar el código. Intenta de nuevo o vuelve a iniciar sesión.'
      return
    }
    otpChallenge.value = null
    otpRestartRequired.value = true
    otpError.value = 'No se pudo completar la verificación. Vuelve a iniciar sesión.'
  }

  const isAuthenticated = computed(() => Boolean(accessToken.value))
  const currentTenantId = computed(() => currentTenant.value?.id ?? '')

  function setPermissionCodes(nextCodes: string[]) {
    const uniqueCodes = Array.from(new Set(nextCodes))
    permissionCodes.value = uniqueCodes
    permissionsLoaded.value = true
    authStorage.setPermissionCodes(uniqueCodes)
    updateAbilityFromPermissionCodes(uniqueCodes)
  }

  function clearPermissions(options?: { persist?: boolean }) {
    permissionCodes.value = []
    permissionsLoaded.value = false
    resetAbility()

    if (options?.persist !== false) {
      authStorage.clearPermissionCodes()
    }
  }

  function hydrateFromStorage() {
    cancelLogin()
    accessToken.value = authStorage.getAccessToken()
    refreshToken.value = authStorage.getRefreshToken()
    user.value = authStorage.getUser()
    hydrateTenantFromStorage()

    if (!accessToken.value) {
      authPhase.value = tempToken.value ? 'needs-tenant-selection' : 'idle'
      clearPermissions()
      return
    }

    authPhase.value = 'authenticated'

    const storedPermissionCodes = authStorage.getPermissionCodes()

    if (storedPermissionCodes !== null) {
      setPermissionCodes(storedPermissionCodes)
      return
    }

    clearPermissions()
  }

  function hydrateTenantFromStorage() {
    currentTenant.value = authStorage.getCurrentTenant()
    memberships.value = authStorage.getMemberships() ?? []
    isSuperAdmin.value = authStorage.getIsSuperAdmin() ?? false
    tempToken.value = authStorage.getTempToken()
  }

  function setSession(payload: { accessToken: string; refreshToken: string; user: AuthUser }) {
    setSessionFromTokens(payload.accessToken, payload.refreshToken)
    user.value = payload.user
    authStorage.setUser(payload.user)
    clearPermissions()
  }

  function setSessionFromTokens(nextAccessToken: string, nextRefreshToken: string) {
    cancelLogin()
    clearPermissions()
    applySessionTokens(nextAccessToken, nextRefreshToken)
  }

  // Storage has already committed this context-preserving rotation. Do not create
  // a replacement generation or cancel the login/switch that owns this session.
  //
  // SMOKE-02 (handoff 51 §9): the refresh body also carries `user` and the current permissions
  // of the token's branch. They replace the stored ones (and rebuild the ability); when absent
  // (older backend) the previous ones stay. An empty list for a non-super-admin means the
  // person was removed from this branch: reported once as 'access-lost'.
  function applySessionRotation(
    receipt: SessionRotationReceipt,
    refreshed?: unknown,
  ): SessionRotationOutcome {
    if (authStorage.getSessionGeneration() !== receipt.generation || !accessToken.value) {
      return 'ignored'
    }
    accessToken.value = receipt.accessToken
    refreshToken.value = receipt.refreshToken

    const body =
      typeof refreshed === 'object' && refreshed !== null && !Array.isArray(refreshed)
        ? (refreshed as Record<string, unknown>)
        : {}

    const nextUser = userSchema.safeParse(body.user)
    if (nextUser.success && (!user.value || user.value.id === nextUser.data.id)) {
      user.value = nextUser.data
      authStorage.setUser(nextUser.data)
    }

    const codes = readRefreshedPermissionCodes(body)
    if (codes === null) return 'applied'
    if (codes.length === 0) {
      // A super admin is never locked out by an empty branch list: keep what they had.
      if (isSuperAdmin.value || branchAccessLost.value) return 'applied'
      branchAccessLost.value = true
      setPermissionCodes([])
      const lostTenantId = currentTenant.value?.id
      memberships.value = memberships.value.filter((tenant) => tenant.id !== lostTenantId)
      authStorage.setMemberships(memberships.value)
      return 'access-lost'
    }
    branchAccessLost.value = false
    setPermissionCodes(codes)
    return 'applied'
  }

  function applySessionTokens(nextAccessToken: string, nextRefreshToken: string) {
    branchAccessLost.value = false
    accessToken.value = nextAccessToken
    refreshToken.value = nextRefreshToken
    authStorage.setTokens({ accessToken: nextAccessToken, refreshToken: nextRefreshToken })

    const claims = decodeJwtClaims(nextAccessToken)
    isSuperAdmin.value = claims.isSuperAdmin
    authStorage.setIsSuperAdmin(claims.isSuperAdmin)

    if (!claims.tenantId) {
      currentTenant.value = null
      authStorage.setCurrentTenant(null)
      return
    }

    const resolvedTenant = {
      id: claims.tenantId,
      name: memberships.value.find((tenant) => tenant.id === claims.tenantId)?.name ?? '',
      slug: claims.tenantSlug ?? '',
    }

    currentTenant.value = resolvedTenant
    authStorage.setCurrentTenant(resolvedTenant)
  }

  function clearSession() {
    cancelLogin()
    resetSession()
  }

  // Ends the session state without cancelling a login that is already under way.
  function resetSession(options?: { storage?: boolean }) {
    accessToken.value = null
    refreshToken.value = null
    user.value = null
    if (!loginBusy.value) authPhase.value = 'idle'
    currentTenant.value = null
    memberships.value = []
    isSuperAdmin.value = false
    branchAccessLost.value = false
    tempToken.value = null
    clearPermissions({ persist: false })
    if (options?.storage !== false) authStorage.clear()
  }

  async function login(payload: AuthLoginRequest) {
    if (loginBusy.value) return null
    cancelLogin()
    const operation = beginLoginOperation()
    authPhase.value = 'authenticating'
    try {
      const response = await authApi.login(payload)
      if (!operation.isCurrent()) return null
      // The server chooses OTP versus direct login. No client environment bypass.
      if (response && 'requiresOtp' in response) {
        replaceChallenge(response)
        authPhase.value = accessToken.value ? 'authenticated' : 'idle'
        return response
      }
      if (response && ['challengeId', 'resendAfter'].some((key) => key in response)) {
        throw new Error('Invalid login response')
      }
      return await completeVerifiedLogin(response, operation)
    } catch (error: unknown) {
      if (!operation.isCurrent()) return null
      authPhase.value = accessToken.value ? 'authenticated' : 'idle'
      const axiosError = error as {
        response?: { status?: number; data?: { message?: string; error?: string; code?: string } }
      }
      const status = axiosError?.response?.status
      const data = axiosError?.response?.data
      if (status === 403 && data?.message === 'User does not belong to an active tenant') {
        authError.value = 'No tienes acceso a ninguna sucursal. Contacta al administrador.'
      } else if (status === 429) {
        // A rate limit is not a wrong password (ROLES-14).
        authError.value = 'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
      } else if (data?.error === 'USER_INACTIVE' || data?.code === 'USER_INACTIVE') {
        authError.value = 'Tu cuenta está desactivada. Habla con tu administrador para reactivarla.'
      }
      throw error
    } finally {
      operation.finish()
    }
  }

  async function resendLoginOtp() {
    if (
      loginBusy.value ||
      !otpChallenge.value ||
      Date.now() < Math.max(otpChallenge.value.resendAt, otpRetryAt.value)
    )
      return null
    const challengeId = otpChallenge.value.challengeId
    const operation = beginLoginOperation()
    otpError.value = null
    try {
      const response = await authApi.resendLoginOtp({ challengeId })
      if (!operation.isCurrent()) return null
      replaceChallenge(response)
      return response
    } catch (error) {
      if (!operation.isCurrent()) return null
      handleOtpError(error, 'resend')
      throw error
    } finally {
      operation.finish()
    }
  }

  async function verifyLoginOtp(rawCode: string) {
    if (loginBusy.value || !otpChallenge.value || Date.now() < otpRetryAt.value) return null
    const code = rawCode.trim()
    if (!/^[0-9]{6}$/.test(code)) {
      otpError.value = 'Ingresa los 6 dígitos del código.'
      throw new Error('Invalid code format')
    }
    const challengeId = otpChallenge.value.challengeId
    const operation = beginLoginOperation()
    otpError.value = null
    let proofConsumed = false
    try {
      const response = await authApi.verifyLoginOtp({ challengeId, code })
      if (!operation.isCurrent()) return null
      proofConsumed = true
      const result = await completeVerifiedLogin(response, operation)
      if (!operation.isCurrent()) return null
      otpChallenge.value = null
      return result
    } catch (error) {
      if (!operation.isCurrent()) return null
      handleOtpError(error, 'verify', proofConsumed)
      throw error
    } finally {
      operation.finish()
    }
  }

  async function completeVerifiedLogin(
    response: LoginResponse,
    operation: ReturnType<typeof beginLoginOperation>,
  ) {
    validateLoginPayload(loginResultSchema, response)
    // Do not mix proof stages, even if their required fields are otherwise valid.
    const forbiddenFields = response.requiresTenantSelection
      ? ['requiresOtp', 'challengeId', 'resendAfter', 'accessToken', 'refreshToken']
      : ['requiresOtp', 'challengeId', 'resendAfter', 'tempToken']
    if (forbiddenFields.some((key) => key in response)) {
      throw new Error('Invalid login response')
    }
    if (response.requiresTenantSelection) {
      const tenants = uniqueTenants(response.tenants)
      tempToken.value = response.tempToken
      memberships.value = tenants
      user.value = response.user
      authStorage.setTempToken(response.tempToken)
      authStorage.setMemberships(tenants)
      // A reload of /select-tenant still greets the person by name (AUTH-RRHH-17).
      authStorage.setUser(response.user)
      authPhase.value = 'needs-tenant-selection'
      return response
    }

    const claims = decodeJwtClaims(response.accessToken)
    const requiresSuperAdminTenantSelection = claims.isSuperAdmin && !claims.tenantId
    const permissions = requiresSuperAdminTenantSelection
      ? null
      : await authApi.mePermissions(response.accessToken)
    if (!operation.isCurrent()) return null
    if (!requiresSuperAdminTenantSelection) validateLoginPayload(permissionCodesSchema, permissions)

    operation.renew()
    memberships.value = uniqueTenants(response.tenants)
    authStorage.setMemberships(memberships.value)
    applySessionTokens(response.accessToken, response.refreshToken)
    user.value = response.user
    authStorage.setUser(response.user)
    tempToken.value = null
    authStorage.setTempToken(null)
    clearPermissions()

    if (requiresSuperAdminTenantSelection) {
      authPhase.value = 'needs-tenant-selection'
      return response
    }

    if (permissions) setPermissionCodes(permissions.permissionCodes)
    authPhase.value = 'authenticated'
    return response
  }

  async function selectTenant(tenantId: string) {
    if (loginBusy.value || !tempToken.value) {
      throw new Error('Tenant selection unavailable')
    }
    const selectionToken = tempToken.value
    const operation = beginLoginOperation()
    authPhase.value = 'selecting-tenant'
    try {
      const response = await authApi.selectTenant({ tempToken: selectionToken, tenantId })
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      validateLoginPayload(sessionSchema, response)
      const permissions = await authApi.mePermissions(response.accessToken)
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      validateLoginPayload(permissionCodesSchema, permissions)
      operation.renew()
      applySessionTokens(response.accessToken, response.refreshToken)
      user.value = response.user
      authStorage.setUser(response.user)
      tempToken.value = null
      authStorage.setTempToken(null)
      setPermissionCodes(permissions.permissionCodes)
      authPhase.value = 'authenticated'
    } catch (error) {
      // Do not let a stale rejection redirect the selection composable to login.
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      tempToken.value = null
      authStorage.setTempToken(null)
      if (!accessToken.value) {
        memberships.value = []
        user.value = null
        authStorage.setMemberships([])
      }
      authPhase.value = accessToken.value ? 'authenticated' : 'idle'
      throw error
    } finally {
      operation.finish()
    }
  }

  async function switchTenant(tenantId: string | null) {
    cancelLogin()
    let operation = beginLoginOperation()
    authPhase.value = 'selecting-tenant'

    try {
      const response = await authApi.switchTenant({ tenantId })
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      // Also retire reads launched against the old tenant during the exchange.
      loginGeneration++
      operation = beginLoginOperation()
      clearPermissions()
      applySessionTokens(response.accessToken, response.refreshToken)
      queryClient.clear()
      await fetchPermissions()
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      authPhase.value = 'authenticated'
    } catch (error) {
      if (!operation.isCurrent()) throw new Error('Login operation cancelled')
      // Distinguish recoverable errors from unrecoverable ones
      const axiosError = error as { response?: { status?: number; data?: { code?: string } } }
      const errorCode = axiosError?.response?.data?.code
      const isRecoverableError =
        axiosError?.response?.status === 403 &&
        (errorCode === 'SUPER_ADMIN_REQUIRED' ||
          errorCode === 'TENANT_INACTIVE' ||
          errorCode === 'TENANT_ACCESS_DENIED')

      if (isRecoverableError) {
        // Keep session intact — user stays logged in with the current tenant
        authPhase.value = 'authenticated'
      } else {
        // Only clear session for unrecoverable errors (network, 500, unknown)
        clearSession()
      }

      throw error
    } finally {
      operation.finish()
    }
  }

  async function fetchMe() {
    if (!accessToken.value) return null

    const generation = loginGeneration
    let me: Awaited<ReturnType<typeof authApi.me>>
    try {
      me = await authApi.me()
    } catch (error) {
      if (generation !== loginGeneration || !accessToken.value) return null
      throw error
    }
    // /me enriches the JWT tenant; it cannot select a different session context.
    // Return null (not an error) so the router does not clear the session on mismatch.
    if (
      generation !== loginGeneration ||
      !accessToken.value ||
      (me.tenant?.id ?? null) !== decodeJwtClaims(accessToken.value).tenantId
    ) {
      return null
    }

    user.value = {
      id: me.id,
      email: me.email,
      name: me.name,
      isActive: me.isActive,
      createdAt: me.createdAt,
    }
    currentTenant.value = me.tenant
    memberships.value = uniqueTenants(me.memberships)

    authStorage.setUser(user.value)
    authStorage.setCurrentTenant(me.tenant)
    authStorage.setMemberships(memberships.value)

    return me
  }

  /** The session token the empty-permissions probe of /auth/me already ran for (once per token). */
  let probedEmptyFor: string | null = null

  /**
   * S7 (doc 80 §3.4): an identity with no permission at all (never a super admin) may be a moved
   * person. /auth/me is asked ONCE per session token, shared by the permissions read and the router
   * guard (review R3-001 / R4-002); its 403 MEMBERSHIP_MOVED opens the notice through http.ts. Never
   * rejects and nobody has to wait for it (review R3-002).
   */
  function probeMovedWithoutPermissions(): Promise<void> {
    const token = accessToken.value
    if (!token || isSuperAdmin.value || permissionCodes.value.length > 0 || probedEmptyFor === token) {
      return Promise.resolve()
    }
    probedEmptyFor = token
    return Promise.resolve()
      .then(() => authApi.me())
      .then(
        () => undefined,
        () => undefined,
      )
  }

  async function fetchPermissions(): Promise<UserPermissionsResponse | null> {
    if (!accessToken.value) return null

    const generation = loginGeneration
    try {
      const response = await authApi.mePermissions()
      if (generation !== loginGeneration || !accessToken.value) return null
      setPermissionCodes(response.permissionCodes)
      // S7 (doc 80 §3.4; live with backend e358d02d): a moved person gets 200 with no permissions
      // here; /auth/me answers 403 MEMBERSHIP_MOVED and http.ts opens «Te movieron a …». The probe
      // never changes this result.
      void probeMovedWithoutPermissions()
      return response
    } catch (error) {
      if (generation !== loginGeneration || !accessToken.value) return null
      throw error
    }
  }

  function userCan(action: AppAction, subject: AppSubject) {
    // Keep Vue reactivity linked to permission updates in templates/computed
    const currentPermissionCodes = permissionCodes.value
    void currentPermissionCodes

    return ability.can(action, subject)
  }

  let logoutFlight: Promise<void> | null = null

  // An expiring token is renewed first so the server can revoke the session, then the
  // session is fenced and the API called with the tokens captured before the fence, so a
  // 401 in that window can neither start nor join a refresh. Concurrent calls share one
  // logout. The seal never outlives it: when it settles the old session is ended (unless
  // someone ended or replaced it) without cancelling a login that is under way.
  async function runLogout() {
    cancelLogin()
    let token = accessToken.value ? (authStorage.getAccessToken() ?? accessToken.value) : null
    let renewalFailed = false
    // The refresh token stored when the logout started (to tell whether a failed renewal cleared it).
    const storedRefreshAtStart = authStorage.getRefreshToken()
    // Who owned the session when it started; a failed renewal cannot rotate it.
    let startedWith = accessToken.value
    if (token && isAccessTokenExpiring(token)) {
      const renewal = await renewAccessToken()
      // A login, switch or clear committed meanwhile: a new session is not ours to end;
      // if the old one was simply ended, only its cache is left to drop.
      if (renewal.kind === 'session-changed') {
        if (accessToken.value === null) queryClient.clear()
        return
      }
      if (renewal.kind === 'renewed') {
        token = renewal.token
        startedWith = accessToken.value
      } else if (renewal.kind === 'failed') {
        token = null
        renewalFailed = true
      }
    }
    const fence = token ? sealSession() : null
    try {
      if (token) {
        try {
          await authApi.logout(token)
        } catch {
          // Best effort (API failure or timeout): the local session ends either way.
        }
      }
      // A session that started meanwhile (new tokens, or a moved generation) owns the cache.
      const replaced =
        accessToken.value !== null &&
        (accessToken.value !== startedWith ||
          (fence !== null && fence !== authStorage.getSessionGeneration()))
      if (replaced) return
      // A failed renewal usually cleared storage already; do not clear it a second time. A refresh
      // answered 403 MEMBERSHIP_MOVED keeps it for the «Te movieron a …» notice: when the same
      // tokens are still stored, this logout is the one that must clear them.
      const storageStillOurs = storedRefreshAtStart !== null && authStorage.getRefreshToken() === storedRefreshAtStart
      resetSession({ storage: !renewalFailed || storageStillOurs })
      queryClient.clear()
    } finally {
      if (fence !== null) releaseSeal(fence)
    }
  }

  function logout(): Promise<void> {
    if (logoutFlight) return logoutFlight
    const flight = runLogout().finally(() => {
      if (logoutFlight === flight) logoutFlight = null
    })
    logoutFlight = flight
    return flight
  }

  return {
    user,
    accessToken,
    refreshToken,
    permissionCodes,
    permissionsLoaded,
    authPhase,
    authError,
    currentTenant,
    memberships,
    isSuperAdmin,
    branchAccessLost,
    currentTenantId,
    tempToken,
    isAuthenticated,
    hydrateFromStorage,
    hydrateTenantFromStorage,
    probeMovedWithoutPermissions,
    setSession,
    setSessionFromTokens,
    applySessionRotation,
    setPermissionCodes,
    clearPermissions,
    clearSession,
    login,
    otpChallenge,
    otpError,
    otpRestartRequired,
    otpRetryAt,
    loginBusy,
    cancelLogin,
    verifyLoginOtp,
    resendLoginOtp,
    selectTenant,
    switchTenant,
    fetchMe,
    fetchPermissions,
    userCan,
    logout,
  }
})
