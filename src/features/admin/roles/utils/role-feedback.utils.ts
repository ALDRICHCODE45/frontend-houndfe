import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { normalizeApiError } from '@/core/shared/utils/error.utils'

export interface RoleSaveError {
  /** Shown under «Nombre». */
  name: string | null
  /** Shown above the form. */
  form: string | null
}

const SAVE_FALLBACK = 'No se pudo guardar el rol. Revisa tu conexión e intenta de nuevo.'

/** A failed create/rename never closes the panel silently (ADMIN-SISTEMA-04). */
export function roleSaveError(err: unknown): RoleSaveError {
  if (readApiErrorEnvelope(err).status === 409) {
    return { name: 'Ya existe un rol con ese nombre en esta sucursal.', form: null }
  }
  return { name: null, form: normalizeApiError(err, SAVE_FALLBACK).message }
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
