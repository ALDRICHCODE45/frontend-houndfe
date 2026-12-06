/** Spanish messages of «Cambiar contraseña» (handoff 51 §1). Never echoes a secret. */
import { retryAfterText } from './approvalPin'

/** Same rule as the backend and «Crear usuario»: at least 8 characters. */
export const MIN_PASSWORD_LENGTH = 8

export interface ChangePasswordErrorView {
  field: 'currentPassword' | 'newPassword' | null
  message: string
}

export function changePasswordErrorMessage(error: unknown): ChangePasswordErrorView {
  const response = (error as { response?: { status?: unknown; data?: Record<string, unknown> } } | null)?.response
  const status = response?.status
  const data = response?.data ?? {}
  if (status === 400 && data.code === 'CURRENT_PASSWORD_INVALID') {
    return { field: 'currentPassword', message: 'La contraseña actual no es correcta.' }
  }
  if (status === 400) {
    return { field: 'newPassword', message: `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` }
  }
  if (status === 429) {
    const wait = retryAfterText(typeof data.retryAfter === 'number' ? data.retryAfter : null)
    return { field: null, message: `Demasiados intentos. Intenta de nuevo en ${wait}.` }
  }
  if (status === 404) {
    return { field: null, message: 'Cambiar la contraseña todavía no está disponible. Inténtalo más tarde.' }
  }
  return { field: null, message: 'No se pudo cambiar la contraseña. Revisa tu conexión e intenta de nuevo.' }
}
