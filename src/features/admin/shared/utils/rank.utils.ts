import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'

/**
 * Account rank and grant guards (handoff 51 §4e). The server is authoritative:
 * these helpers only let the screens hide what will surely fail, and every
 * answer is `true` / unknown when the frontend cannot tell.
 */
export interface ActorPermissions {
  isSuperAdmin: boolean
  /** `null` while the permission codes are not known (nothing is inferred then). */
  codes: ReadonlySet<string> | null
}

/** Role editor: a permission the current user does not hold. */
export const GRANT_FORBIDDEN = 'No puedes otorgar permisos que tú no tienes'

/** Copy for an account the current user cannot change (same or more permissions). */
export const RANK_LOCKED =
  'Esta persona tiene los mismos o más permisos que tú. Solo alguien con más permisos puede cambiar su cuenta.'

/**
 * Role editor (handoff 51 §4e, L9): removing permissions from a role, renaming it or
 * deleting it is refused unless the actor strictly outranks every other holder.
 */
export const ROLE_HOLDERS_RANK =
  'Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.'

/** Same code format as the session (`action:Subject`). */
export function permissionCode(permission: { action: string; subject: string }): string {
  return `${permission.action}:${permission.subject}`
}

export function readActorPermissions(store: {
  isSuperAdmin?: boolean
  permissionCodes?: readonly string[]
  permissionsLoaded?: boolean
}): ActorPermissions {
  const codes = store.permissionCodes
  const known = Array.isArray(codes) && store.permissionsLoaded !== false
  return { isSuperAdmin: store.isSuperAdmin === true, codes: known ? new Set(codes) : null }
}

/** Escalation guard: the actor must hold every permission it hands out. */
export function canGrantAll(codes: readonly string[], actor: ActorPermissions): boolean {
  if (actor.isSuperAdmin || !actor.codes) return true
  const held = actor.codes
  return codes.every((code) => held.has(code))
}

/**
 * Strict rank: the target's permissions must be a strict subset of the actor's.
 * `null` when it cannot be inferred (unknown target or actor permissions).
 */
export function canManageAccount(
  targetCodes: readonly string[] | null,
  actor: ActorPermissions,
): boolean | null {
  if (actor.isSuperAdmin) return true
  if (!actor.codes || !targetCodes) return null
  const target = new Set(targetCodes)
  return canGrantAll([...target], actor) && actor.codes.size > target.size
}

const ADMIN_RANK_CODES: Record<string, string> = {
  INSUFFICIENT_RANK:
    'No puedes cambiar a alguien con los mismos o más permisos que tú, ni dar permisos que no tienes.',
  ACCOUNT_MANAGED_ELSEWHERE:
    'Esta persona también trabaja en otra sucursal; solo un administrador general puede cambiar su cuenta.',
  USE_PASSWORD_CHANGE: 'Cambia tu contraseña desde Mi perfil → Cambiar contraseña.',
  SELF_EMAIL_CHANGE_FORBIDDEN:
    'No puedes cambiar tu propio correo. Pídeselo a un administrador general.',
  CANNOT_DEACTIVATE_SELF: 'No puedes desactivar tu propia cuenta.',
  ACCOUNT_UNASSIGNED:
    'Esta cuenta no pertenece a ninguna sucursal; pide a un administrador general que la asigne.',
}

/** Spanish copy for a bare handoff 51 §4e code; `null` for any other code. */
export function adminRankCopy(code: string): string | null {
  return ADMIN_RANK_CODES[code] ?? null
}

/** Spanish copy for the handoff 51 §4e codes; `null` for any other error. */
export function adminRankMessage(err: unknown): string | null {
  const envelope = readApiErrorEnvelope(err)
  return ADMIN_RANK_CODES[envelope.message ?? ''] ?? ADMIN_RANK_CODES[envelope.code ?? ''] ?? null
}

