import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { normalizeApiError } from '@/core/shared/utils/error.utils'

/** Spanish copy for a failed create/edit of a user (ADMIN-SISTEMA-01/05). */
export function userSaveError(err: unknown, fallback: string): string {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status === 409) {
    if (envelope.message === 'USER_UPDATE_CONFLICT') {
      return 'Alguien más cambió este usuario mientras lo editabas. Ciérralo y vuelve a abrirlo.'
    }
    if (envelope.message !== 'EMAIL_ALREADY_EXISTS' && /TenantMembership/.test(envelope.message ?? '')) {
      return 'Ese correo ya tiene ese rol en esta sucursal.'
    }
  }
  return normalizeApiError(err, fallback).message
}

// A clock difference between the browser and the server must not flag a new account.
const CLOCK_SKEW_MS = 10 * 60 * 1000

/**
 * The backend answers «Crear usuario» with the EXISTING account when the email
 * is taken, after adding the chosen role to it (ADMIN-SISTEMA-01, backend fix
 * pending: it should answer 409). Detect that answer so the admin is told.
 */
export function existingAccountNotice(
  submitted: { name: string; email: string },
  answer: unknown,
  requestStartedAt: number,
): string | null {
  if (answer === null || typeof answer !== 'object') return null
  const { name, createdAt } = answer as { name?: unknown; createdAt?: unknown }
  if (typeof name !== 'string') return null
  const createdMs = typeof createdAt === 'string' ? Date.parse(createdAt) : Number.NaN
  const otherName = name.trim() !== submitted.name.trim()
  const olderAccount = Number.isFinite(createdMs) && createdMs < requestStartedAt - CLOCK_SKEW_MS
  if (!otherName && !olderAccount) return null
  return `Ese correo ya era de «${name}». No se creó un usuario nuevo: se le agregó el rol elegido y su contraseña no cambió. Si fue un error, quítale el rol en «Editar».`
}
