import { http } from '@/core/shared/api/http'

export interface ResetPasswordRequest {
  token: string
  newPassword: string
}

/**
 * D23 public password recovery (handoff 51 §2–§3). Neither call needs a session, and
 * neither response carries anything the screen should show: the forgot answer is always
 * the same neutral `202`, and a successful reset is `204`.
 */
export const passwordRecoveryApi = {
  async requestReset(email: string): Promise<void> {
    await http.post('/auth/password/forgot', { email })
  },

  async reset(payload: ResetPasswordRequest): Promise<void> {
    await http.post('/auth/password/reset', payload)
  },
}
