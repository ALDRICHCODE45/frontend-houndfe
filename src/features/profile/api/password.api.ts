/**
 * Change your own password (D23, backend handoff 51 §1).
 *
 * `POST /auth/password/change` with exactly `{ currentPassword, newPassword }` answers fresh
 * `{ accessToken, refreshToken }` for the SAME session (same sucursal); every refresh token issued
 * before stops working, so the caller must store the new pair. A wrong current password is a 400
 * (`CURRENT_PASSWORD_INVALID`), never a 401. Nothing here logs or caches either secret or token.
 */
import { http } from '@/core/shared/api/http'

export interface ChangePasswordBody {
  currentPassword: string
  newPassword: string
}

export interface ChangePasswordTokens {
  accessToken: string
  refreshToken: string
}

export const passwordApi = {
  async changePassword(body: ChangePasswordBody): Promise<ChangePasswordTokens> {
    const { data } = await http.post<unknown>('/auth/password/change', {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    })
    const row = (data ?? {}) as Record<string, unknown>
    if (typeof row.accessToken !== 'string' || typeof row.refreshToken !== 'string') {
      throw new Error('CHANGE_PASSWORD_RESPONSE_INVALID')
    }
    return { accessToken: row.accessToken, refreshToken: row.refreshToken }
  },
}
