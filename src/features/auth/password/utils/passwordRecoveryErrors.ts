/** Spanish copy for the D23 recovery screens (handoff 51 §2–§3). */
export const FORGOT_PASSWORD_CONFIRMATION =
  'Si el correo está registrado, te enviaremos un enlace para restablecer la contraseña.'
export const RESET_LINK_INVALID = 'El enlace no es válido o ya venció. Solicita uno nuevo.'
export const PASSWORD_RESET_NOTICE = 'Tu contraseña se cambió. Inicia sesión.'
export const PASSWORD_RESET_NOTICE_QUERY = 'password-reset'

export type PasswordRecoveryFailure =
  | { kind: 'rate-limited'; message: string }
  | { kind: 'token-invalid'; message: string }
  | { kind: 'invalid-input'; message: string }
  | { kind: 'unknown'; message: string }

interface HttpFailure {
  response?: {
    status?: number
    data?: { code?: unknown; message?: unknown; retryAfter?: unknown }
    headers?: Record<string, unknown>
  }
}

function retryAfterSeconds(failure: HttpFailure): number | null {
  const response = failure.response
  const raw = response?.data?.retryAfter ?? response?.headers?.['retry-after']
  const seconds = Number(raw)
  return raw !== undefined && raw !== null && Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : null
}

function rateLimitedMessage(seconds: number | null): string {
  if (seconds === null) return 'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
  if (seconds < 60) {
    return `Demasiados intentos. Espera ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'} y vuelve a intentarlo.`
  }
  const minutes = Math.ceil(seconds / 60)
  return `Demasiados intentos. Espera ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} y vuelve a intentarlo.`
}

/**
 * Maps a failed recovery request to what the screen says. It reads only the status and the
 * error code, never the request, so nothing typed (email, password, token) is echoed.
 */
export function describePasswordRecoveryError(
  error: unknown,
  flow: 'forgot' | 'reset',
): PasswordRecoveryFailure {
  const failure = (error ?? {}) as HttpFailure
  const status = failure.response?.status
  const data = failure.response?.data
  // The backend puts the code in `code` (message holds Spanish copy); accept both shapes.
  const code = data?.code ?? data?.message

  if (status === 429) return { kind: 'rate-limited', message: rateLimitedMessage(retryAfterSeconds(failure)) }
  if (flow === 'reset' && status === 400 && code === 'PASSWORD_RESET_TOKEN_INVALID') {
    return { kind: 'token-invalid', message: RESET_LINK_INVALID }
  }
  if (status === 400) {
    return flow === 'forgot'
      ? { kind: 'invalid-input', message: 'Escribe un correo válido, por ejemplo tu@correo.com' }
      : { kind: 'invalid-input', message: 'Revisa la nueva contraseña: debe tener al menos 8 caracteres.' }
  }
  return flow === 'forgot'
    ? { kind: 'unknown', message: 'No se pudo enviar la solicitud. Revisa tu conexión e intenta de nuevo.' }
    : { kind: 'unknown', message: 'No se pudo cambiar la contraseña. Revisa tu conexión e intenta de nuevo.' }
}
