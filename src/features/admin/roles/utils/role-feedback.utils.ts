import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { normalizeApiError } from '@/core/shared/utils/error.utils'

export interface RoleSaveError {
  /** Shown under «Nombre». */
  name: string | null
  /** Shown above the form. */
  form: string | null
}

const SAVE_FALLBACK = 'No se pudo guardar el rol. Revisa tu conexión e intenta de nuevo.'

/** Handoff 51 §4e: the role carries, or would get, a permission the current user lacks. */
export const ROLE_RANK_REFUSED =
  'No puedes otorgar permisos que tú no tienes ni cambiar un rol que tiene permisos que tú no tienes.'
/** Handoff 51 §4e: global roles and other sucursales' roles answer 404. */
export const ROLE_NOT_IN_BRANCH = 'Este rol no es de tu sucursal o ya no existe. Vuelve a cargar la lista.'

/** Spanish copy for a refused role edit, permissions save or delete. */
export function roleActionError(err: unknown, fallback: string): string {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.message === 'INSUFFICIENT_RANK' || envelope.code === 'INSUFFICIENT_RANK') {
    return ROLE_RANK_REFUSED
  }
  if (envelope.status === 404) return ROLE_NOT_IN_BRANCH
  return normalizeApiError(err, fallback).message
}

/** A failed create/rename never closes the panel silently (ADMIN-SISTEMA-04). */
export function roleSaveError(err: unknown): RoleSaveError {
  if (readApiErrorEnvelope(err).status === 409) {
    return { name: 'Ya existe un rol con ese nombre en esta sucursal.', form: null }
  }
  return { name: null, form: roleActionError(err, SAVE_FALLBACK) }
}

/** The delete confirmation says who loses access (ROLES-11). */
export function roleDeleteDescription(role: { name: string; userCount: number }): string {
  const tail = 'Esta acción no se puede deshacer.'
  if (role.userCount <= 0) return `Ningún usuario tiene el rol «${role.name}». ${tail}`
  const who =
    role.userCount === 1
      ? `1 usuario tiene el rol «${role.name}» y se quedará`
      : `${role.userCount} usuarios tienen el rol «${role.name}» y se quedarán`
  return `${who} sin sus permisos en esta sucursal. ${tail}`
}
