import { readonly, shallowRef, type Ref } from 'vue'
import type { Router } from 'vue-router'
import {
  BRANCH_ACCESS_LOST_NOTICE,
  getLastSessionExpiredReason,
} from '@/features/auth/services/session-events'

export { BRANCH_ACCESS_LOST_NOTICE }

/**
 * What happens when the API reports that the session ended (AUTH-RRHH-16/-22).
 *
 * - A live session that expires lands on `/login?redirect=<the screen>` so the
 *   person returns to their work, and the login says why. The return path is
 *   only ever an internal app path, never `/login` itself.
 * - A voluntary logout lands on a plain `/login` (the logout handler navigates).
 *   Its 401 echoes (requests still in flight while, or after, the session ends)
 *   never claim an expiry and never add a return path.
 * - The public catalog has no session to lose: it stays where it is.
 * - The public password recovery screens (D23) neither: a stale stored session that fails
 *   to refresh there is cleared silently, without a notice or a navigation.
 * - SMOKE-02: a refresh with no permissions for the branch (the person was removed from it)
 *   keeps the session and opens the branch picker; with no other branch left it ends the
 *   session and the login says «Ya no tienes acceso a esta sucursal.».
 */

export const SESSION_EXPIRED_NOTICE = 'Tu sesión expiró, vuelve a entrar.'

const notice = shallowRef<string | null>(null)
let voluntaryLogouts = 0

/** The reason the login shows, or null. */
export function useSessionNotice(): Readonly<Ref<string | null>> {
  return readonly(notice)
}

export function clearSessionNotice(): void {
  notice.value = null
}

/**
 * Marks a logout the person asked for; returns the function that ends the mark.
 * While marked, session-expired events neither show the notice nor navigate
 * (the logout handler does its own navigation).
 */
export function markVoluntaryLogout(): () => void {
  voluntaryLogouts++
  notice.value = null
  let ended = false
  return () => {
    if (ended) return
    ended = true
    voluntaryLogouts--
  }
}

export interface SessionExpiryDeps {
  router: Router
  authStore: {
    accessToken: string | null
    clearSession: () => void
    /** SMOKE-02: set by the store when a refresh returned no permissions for the branch. */
    branchAccessLost?: boolean
    /** The branches still available (the lost one already removed by the store). */
    memberships?: readonly unknown[]
  }
}

const SELECT_TENANT_ROUTE = 'select-tenant'

function handleBranchAccessLost({ router, authStore }: SessionExpiryDeps): void {
  if (voluntaryLogouts > 0) return
  const currentRoute = router.currentRoute.value
  if ((authStore.memberships?.length ?? 0) > 0) {
    if (currentRoute.name === SELECT_TENANT_ROUTE || currentRoute.path === '/select-tenant') return
    void router.replace({ name: SELECT_TENANT_ROUTE, query: { acceso: 'perdido' } })
    return
  }
  authStore.clearSession()
  notice.value = BRANCH_ACCESS_LOST_NOTICE
  if (currentRoute.path !== '/login') void router.replace({ path: '/login' })
}

const PUBLIC_CATALOG_ROUTES = new Set(['public-catalog', 'public-catalog-product'])
/** Matches FORGOT_PASSWORD_ROUTE_NAME / RESET_PASSWORD_ROUTE_NAME and their paths. */
const PASSWORD_RECOVERY_ROUTES = new Set(['forgot-password', 'reset-password'])
const PASSWORD_RECOVERY_PATHS = new Set(['/forgot-password', '/reset-password'])

/** An in-app path to come back to: rooted, not protocol-relative, not the login. */
export function safeReturnPath(fullPath: string): string | null {
  if (!fullPath.startsWith('/') || fullPath.startsWith('//') || fullPath.includes('\\')) return null
  const path = fullPath.split(/[?#]/, 1)[0]!
  if (path === '/' || path === '/login' || path.startsWith('/login/')) return null
  return fullPath
}

export function handleSessionExpired({ router, authStore }: SessionExpiryDeps): void {
  if (
    getLastSessionExpiredReason() === 'branch-access-lost' &&
    authStore.branchAccessLost === true &&
    authStore.accessToken !== null
  ) {
    handleBranchAccessLost({ router, authStore })
    return
  }
  const currentRoute = router.currentRoute.value
  const isOnLogin = currentRoute.path === '/login'
  const isOnPublicCatalog =
    typeof currentRoute.name === 'string' && PUBLIC_CATALOG_ROUTES.has(currentRoute.name)
  // The first navigation (an email link opening /reset-password with a stale stored session)
  // fails its refresh inside the guard, while currentRoute is still the start location: the
  // router history already holds the address being opened, so it is checked too.
  const openingPath = router.options.history.location.split(/[?#]/, 1)[0]!
  const isOnPasswordRecovery =
    PASSWORD_RECOVERY_PATHS.has(currentRoute.path) ||
    (typeof currentRoute.name === 'string' && PASSWORD_RECOVERY_ROUTES.has(currentRoute.name)) ||
    (currentRoute.matched.length === 0 && PASSWORD_RECOVERY_PATHS.has(openingPath))
  const loggingOut = voluntaryLogouts > 0
  const hadSession = authStore.accessToken !== null

  authStore.clearSession()

  if (loggingOut || isOnPublicCatalog || isOnLogin || isOnPasswordRecovery) return
  if (!hadSession) {
    void router.replace({ path: '/login' })
    return
  }
  notice.value = SESSION_EXPIRED_NOTICE
  const redirect = safeReturnPath(currentRoute.fullPath)
  void router.replace(redirect ? { path: '/login', query: { redirect } } : { path: '/login' })
}
