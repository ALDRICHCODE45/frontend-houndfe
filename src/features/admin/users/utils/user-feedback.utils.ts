import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { normalizeApiError } from '@/core/shared/utils/error.utils'
import { adminRankMessage } from '../../shared/utils/rank.utils'

/** Field copy next to «Correo electrónico» for a 409 on «Crear usuario» (handoff 51 §4). */
export const CREATE_EMAIL_TAKEN = 'Ya existe un usuario con ese correo'

// Handoff 51 §4/§4b codes; the §4e rank and self-account codes live in shared/rank.utils.
const ADMIN_USER_CODES: Record<string, string> = {
  INVALID_TENANT_ROLE_SET:
    'El rol elegido no es de esta sucursal. Vuelve a abrir la lista de roles y elige otro.',
}

/** Spanish copy for a failed create/edit/activation/password change of a user (ADMIN-SISTEMA-01/03/05). */
export function userSaveError(err: unknown, fallback: string): string {
  const envelope = readApiErrorEnvelope(err)
  const known =
    adminRankMessage(err) ??
    ADMIN_USER_CODES[envelope.message ?? ''] ??
    ADMIN_USER_CODES[envelope.code ?? '']
  if (known) return known
  if (envelope.status === 400 && /at least 8 characters/i.test(envelope.message ?? '')) {
    return 'La contraseña debe tener al menos 8 caracteres.'
  }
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

/** «Crear usuario» answered 409 EMAIL_ALREADY_EXISTS: the error belongs on the email field. */
export function isEmailTaken(err: unknown): boolean {
  const envelope = readApiErrorEnvelope(err)
  return (
    envelope.status === 409 &&
    (envelope.message === 'EMAIL_ALREADY_EXISTS' || envelope.code === 'EMAIL_ALREADY_EXISTS')
  )
}
