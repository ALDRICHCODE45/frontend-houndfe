import {
  http,
  type ExplicitLogoutConfig,
  type VerifiedLoginPermissionsConfig,
} from '@/core/shared/api/http'
import type {
  AuthLoginRequest,
  AuthMeResponse,
  AuthTokens,
  LoginResponse,
  LoginOtpChallenge,
  VerifyLoginOtpRequest,
  SelectTenantRequest,
  SelectTenantResponse,
  SwitchTenantRequest,
  SwitchTenantResponse,
  UserPermissionsResponse,
} from '../interfaces/auth.types'

/** A hung logout must not keep the user on a session that is already fenced. */
const LOGOUT_TIMEOUT_MS = 10_000

export const authApi = {
  async login(payload: AuthLoginRequest) {
    const { data } = await http.post<LoginOtpChallenge | LoginResponse>('/auth/login', payload)
    return data
  },

  async verifyLoginOtp(payload: VerifyLoginOtpRequest) {
    const { data } = await http.post<LoginResponse>('/auth/login/otp/verify', payload)
    return data
  },

  async resendLoginOtp(payload: { challengeId: string }) {
    const { data } = await http.post<LoginOtpChallenge>('/auth/login/otp/resend', payload)
    return data
  },

  async selectTenant(payload: SelectTenantRequest) {
    const { data } = await http.post<SelectTenantResponse>('/auth/select-tenant', payload)
    return data
  },

  /**
   * S7 (doc 80 §3.4, backend decision 2026-12-15): a moved person's refresh token, exchanged for
   * tokens of the branch they were moved to. Only valid when the plain refresh would answer
   * MEMBERSHIP_MOVED; 403 TENANT_ACCESS_DENIED otherwise. Same shape as switch-tenant.
   */
  async refreshToTenant(refreshToken: string, targetTenantId: string) {
    const { data } = await http.post<SwitchTenantResponse>('/auth/refresh', { refreshToken, targetTenantId })
    return data
  },

  async switchTenant(payload: SwitchTenantRequest) {
    const { data } = await http.post<SwitchTenantResponse>('/auth/switch-tenant', payload)
    return data
  },

  async me() {
    const { data } = await http.get<AuthMeResponse>('/auth/me')
    return data
  },

  async mePermissions(...args: [] | [verifiedToken: string]) {
    // Explicit bootstrap calls never fall back to persisted credentials, even
    // when a malformed runtime value bypasses the required-token tuple type.
    if (args.length > 0) {
      const [verifiedToken] = args
      if (typeof verifiedToken !== 'string' || !/^\S+$/.test(verifiedToken)) {
        throw new Error('Verified token missing')
      }
      const config: VerifiedLoginPermissionsConfig = {
        verifiedLoginPermissions: true,
        headers: { Authorization: `Bearer ${verifiedToken}` },
      }
      const { data } = await http.get<UserPermissionsResponse>('/auth/me/permissions', config)
      return data
    }
    const { data } = await http.get<UserPermissionsResponse>('/auth/me/permissions')
    return data
  },

  async refresh(refreshToken: string) {
    const { data } = await http.post<AuthTokens>('/auth/refresh', { refreshToken })
    return data
  },

  /** Sends exactly `accessToken`: the session is already fenced, so storage is not consulted. */
  async logout(accessToken: string) {
    const config: ExplicitLogoutConfig = {
      explicitLogoutCredentials: true,
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: LOGOUT_TIMEOUT_MS,
    }
    const { data } = await http.post<{ message: string }>('/auth/logout', undefined, config)
    return data
  },
}
