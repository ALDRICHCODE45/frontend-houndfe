/**
 * ODD move-user-customer T3 (S2–S4, S6, S11; doc 80 §3; boards 01, 03, 04): the rules and the words
 * of «Mover a otra sucursal». Neutral Mexican Spanish with «tú»; a server code is never shown.
 * Nothing here sends anything.
 */
import { getPermissionLabel } from '@/features/admin/roles/i18n/permissions'
import { StaffMoveBlockedError, StaffMoveRequestError } from '../api/staffMove.api'
import type {
  StaffMoveBlocker,
  StaffMoveChangedPart,
  StaffMovePreview,
  StaffMoveRequest,
  StaffMoveWarning,
  StaffWorkGroup,
  StaffWorkKind,
  StaffWorkResolution,
} from '../interfaces/staff-move.types'

/** The permission, named exactly as the roles screen labels move:User. */
export const STAFF_MOVE_PERMISSION = getPermissionLabel('User', 'move')

export const STAFF_REASON_MIN = 3
export const STAFF_REASON_MAX = 500
/** Doc 80 §3.2: the preview token lives 10 minutes. */
export const STAFF_PREVIEW_TTL_MS = 10 * 60_000

export interface StaffReasonState {
  length: number
  valid: boolean
  counter: string
}

export function staffReasonState(value: string): StaffReasonState {
  const length = value.trim().length
  return { length, valid: length >= STAFF_REASON_MIN && length <= STAFF_REASON_MAX, counter: `${length} / ${STAFF_REASON_MAX}` }
}

/** «Sucursal Norte» → «Norte». */
export function shortBranch(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return 'la otra sucursal'
  return trimmed.replace(/^sucursal\s+/i, '') || trimmed
}

/** «a», «a y b», «a, b y c». */
export function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`
}

export interface StaffMoveContext {
  personName: string | null
  originName: string | null
  targetName: string | null
}

const person = (ctx: StaffMoveContext) => ctx.personName?.trim() || 'esta persona'
const firstName = (ctx: StaffMoveContext) => person(ctx).split(/\s+/)[0]!

// ── Blockers ─────────────────────────────────────────────────────────────────────────────────────

export interface BlockerCopy {
  title: string
  text: string
  next: string
  /** OPEN_TILL: where to go («Ir a la caja»). */
  link: { label: string; to: string } | null
}

/** Board 03 «De la persona»: title, why and what to do. */
export function personBlockerCopy(blocker: StaffMoveBlocker, ctx: StaffMoveContext): BlockerCopy {
  const origin = shortBranch(ctx.originName)
  const copy = (title: string, text: string, next: string, link: BlockerCopy['link'] = null): BlockerCopy => ({ title, text, next, link })
  switch (blocker.code) {
    case 'OPEN_TILL':
      return copy(
        'Tiene una caja abierta',
        blocker.message ?? `Tiene una caja abierta, contándose o esperando revisión en ${origin}.`,
        'Haz el corte (o termina su revisión) y vuelve a revisar.',
        { label: 'Ir a Caja', to: '/pos/caja' },
      )
    case 'CASH_IN_HANDS':
      return copy(
        'Tiene efectivo de reparto en mano',
        blocker.message ?? 'Cobró entregas y no ha entregado el efectivo, o la entrega está pendiente.',
        'Que entregue el efectivo y se registre la entrega; luego vuelve a revisar.',
        { label: 'Ver entregas de efectivo', to: '/pos/caja/recepciones' },
      )
    case 'INSUFFICIENT_RANK':
      return copy('Tiene permisos que tú no tienes', 'No puedes cambiar a alguien con más permisos que tú.', `Pídeselo a alguien con esos permisos en ${origin}.`)
    case 'ACCOUNT_MANAGED_ELSEWHERE': {
      const names = blocker.branchNames.length > 0 ? blocker.branchNames : ['otra sucursal']
      return copy(
        `También trabaja en ${joinWords(names)}`,
        `Ahí no tienes el permiso «${STAFF_MOVE_PERMISSION}», así que no puedes cambiar su cuenta.`,
        `Pídeselo a alguien con ese permiso en ${joinWords(names.map(shortBranch))}, o a un administrador general.`,
      )
    }
    case 'SELF':
      return copy('No puedes moverte a ti', 'Te quedarías sin permisos a mitad del movimiento.', `Pídeselo a otra persona con «${STAFF_MOVE_PERMISSION}» en las dos sucursales.`)
    case 'SUPER_ADMIN':
      return copy('Es una cuenta general', 'Las cuentas de administrador general entran a todas las sucursales y no se mueven.', 'No hace falta moverla.')
    case 'NOT_IN_BRANCH':
      return copy(`Ya no está en ${origin}`, 'Alguien la quitó o la movió mientras tenías la lista abierta.', 'Actualiza la lista de Usuarios.')
    case 'NO_PERMISSION':
      return copy(`Te falta «${STAFF_MOVE_PERMISSION}» en ${origin}`, 'Te quitaron el permiso mientras tenías esto abierto.', 'Pide el permiso a quien administra los roles.')
    default:
      return copy('No se puede mover ahora', blocker.message ?? `Hay algo en ${origin} que impide moverla.`, 'Vuelve a revisar en un momento.')
  }
}

/** Board 03 «De un destino»: one sentence on its card. */
export function targetBlockerReason(blockers: readonly StaffMoveBlocker[], targetName: string | null): string {
  const name = targetName?.trim() || 'esa sucursal'
  const short = shortBranch(targetName)
  const first = blockers[0]
  switch (first?.code) {
    case 'NO_PERMISSION':
      return `Te falta el permiso «${STAFF_MOVE_PERMISSION}» en ${short}.`
    case 'NOT_A_MEMBER':
      return `No eres miembro de ${short}.`
    case 'TARGET_INACTIVE':
      return `${name} está desactivada.`
    case 'SAME_BRANCH':
      return 'Es la sucursal en la que ya está.'
    case 'INSUFFICIENT_RANK':
      return `Tiene permisos en ${short} que tú no tienes: no puedes cambiarlo allá.`
    default:
      return first?.message ?? `No se puede mover a ${short} ahora.`
  }
}

// ── Choices: roles and open work ───────────────────────────────────────────────────────────────

export interface StaffMoveChoices {
  /** Roles in the destination, picked by hand (S3). */
  roleIds: string[]
  /** One decision per open-work item, keyed `${kind}:${id}`. A required item has none until chosen. */
  work: Record<string, StaffWorkResolution>
}

export const emptyStaffChoices = (): StaffMoveChoices => ({ roleIds: [], work: {} })
export const workKey = (kind: StaffWorkKind, id: string) => `${kind}:${id}`

function validFor(group: StaffWorkGroup, required: boolean, resolution: StaffWorkResolution | undefined): boolean {
  if (!resolution) return false
  if (resolution.action === 'KEEP') return !required
  return group.candidates.some((candidate) => candidate.userId === resolution.toUserId)
}

/**
 * After every preview: decisions that still make sense are kept (board 04 «lo demás se conserva»);
 * a new item starts «Dejar como está» (KEEP, §3.3) unless it is required; a reassignment to someone
 * no longer offered is dropped; a role that is no longer grantable is dropped. Nothing is preselected.
 */
export function reconcileStaffChoices(preview: StaffMovePreview, previous: StaffMoveChoices): StaffMoveChoices {
  const work: Record<string, StaffWorkResolution> = {}
  for (const group of preview.openWork) {
    for (const item of group.items) {
      const key = workKey(group.kind, item.id)
      const before = previous.work[key]
      if (before && validFor(group, item.required, before)) work[key] = before
      else if (!item.required) work[key] = { action: 'KEEP' }
    }
  }
  const grantable = new Set(preview.targetRoles.filter((role) => role.grantable).map((role) => role.id))
  return { roleIds: previous.roleIds.filter((id) => grantable.has(id)), work }
}

/** The group selector: the shared decision, «MIXED» («Varias personas»), or null (not decided yet). */
export function groupChoice(group: StaffWorkGroup, choices: StaffMoveChoices): StaffWorkResolution | 'MIXED' | null {
  if (group.items.length === 0) return { action: 'KEEP' }
  const decisions = group.items.map((item) => choices.work[workKey(group.kind, item.id)])
  if (decisions.every((decision) => !decision)) return null
  const first = decisions[0]
  const same = decisions.every(
    (decision) => decision && first && decision.action === first.action && (decision.action === 'KEEP' || (first.action === 'REASSIGN' && decision.toUserId === first.toUserId)),
  )
  return same && first ? first : 'MIXED'
}

/** The group selector writes the same decision on every item (board 04); KEEP never lands on a required item. */
export function setGroupChoice(choices: StaffMoveChoices, group: StaffWorkGroup, resolution: StaffWorkResolution): StaffMoveChoices {
  const work = { ...choices.work }
  for (const item of group.items) {
    const key = workKey(group.kind, item.id)
    if (validFor(group, item.required, resolution)) work[key] = resolution
    else if (resolution.action === 'KEEP' && item.required) delete work[key]
  }
  return { ...choices, work }
}

export function setItemChoice(choices: StaffMoveChoices, kind: StaffWorkKind, id: string, resolution: StaffWorkResolution): StaffMoveChoices {
  return { ...choices, work: { ...choices.work, [workKey(kind, id)]: resolution } }
}

export function workGroupStatus(group: StaffWorkGroup, choices: StaffMoveChoices, _keepOrigin: boolean): { reassigned: number; kept: number } {
  let reassigned = 0
  let kept = 0
  for (const item of group.items) {
    const decision = choices.work[workKey(group.kind, item.id)]
    if (decision?.action === 'REASSIGN') reassigned++
    else if (decision?.action === 'KEEP') kept++
  }
  return { reassigned, kept }
}

// ── Pending, request, fingerprint ──────────────────────────────────────────────────────────────

export interface StaffMovePendingItem {
  label: string
  anchor: string
}

export function staffMovePending(
  preview: StaffMovePreview,
  choices: StaffMoveChoices,
  reason: StaffReasonState,
  ctx: StaffMoveContext,
): StaffMovePendingItem[] {
  const pending: StaffMovePendingItem[] = []
  if (choices.roleIds.length === 0) pending.push({ label: `Falta elegir al menos un rol en ${shortBranch(ctx.targetName)}`, anchor: 'roles' })
  for (const group of preview.openWork) {
    const missing = group.items.find((item) => !choices.work[workKey(group.kind, item.id)])
    if (missing) pending.push({ label: `Falta elegir quién se queda con «${missing.title}»`, anchor: `work-${group.kind}` })
  }
  if (!reason.valid) pending.push({ label: reason.length === 0 ? 'Falta escribir el motivo' : 'El motivo debe tener de 3 a 500 caracteres', anchor: 'reason' })
  return pending
}

/** The body of `POST /users/:id/move`: one resolution per listed item, only grantable roles (§3.3). */
export function buildStaffMoveRequest(preview: StaffMovePreview, choices: StaffMoveChoices, reason: string, targetTenantId: string): StaffMoveRequest {
  const grantable = new Set(preview.targetRoles.filter((role) => role.grantable).map((role) => role.id))
  const resolutions: StaffMoveRequest['resolutions'] = []
  for (const group of preview.openWork) {
    for (const item of group.items) {
      const decision = choices.work[workKey(group.kind, item.id)]
      if (!decision) continue
      resolutions.push(
        decision.action === 'REASSIGN'
          ? { kind: group.kind, id: item.id, action: 'REASSIGN', toUserId: decision.toUserId }
          : { kind: group.kind, id: item.id, action: 'KEEP' },
      )
    }
  }
  return {
    token: preview.token,
    targetTenantId,
    keepOrigin: preview.keepOrigin,
    targetRoleIds: choices.roleIds.filter((id) => grantable.has(id)),
    reason: reason.trim(),
    resolutions,
  }
}

/** What the Idempotency-Key follows: the body without the token. Same decisions → same key. */
export function staffMoveFingerprint(body: StaffMoveRequest): string {
  const { token: _token, ...rest } = body
  return JSON.stringify(rest)
}

export function newStaffMoveKey(): string {
  const random = globalThis.crypto?.randomUUID?.()
  return `staff-move-${random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`}`
}

/** A preview expires at `expiresAt` (clamped to a sane window) or 10 minutes after it arrived. */
export function staffPreviewDeadline(expiresAt: string | null, receivedAt: number): number {
  const parsed = expiresAt ? Date.parse(expiresAt) : Number.NaN
  const left = parsed - receivedAt
  if (!Number.isFinite(parsed) || left <= 0 || left > STAFF_PREVIEW_TTL_MS + 60_000) return receivedAt + STAFF_PREVIEW_TTL_MS
  return parsed
}

// ── Warnings ─────────────────────────────────────────────────────────────────────────────────────

/** Never blocks (§6). The server sentence when it sends one; ours otherwise. */
export function warningSentence(warning: StaffMoveWarning, ctx: StaffMoveContext): string {
  if (warning.message) return warning.message
  const origin = shortBranch(ctx.originName)
  if (warning.code === 'ORPHANED_WORK') return `Lo que se deje como está quedará a nombre de ${person(ctx)}, que ya no estará en ${origin}.`
  if (warning.code === 'LIVE_CHAT_WILL_END') return `Su chat en vivo en ${origin} se cerrará al moverlo.`
  return `Revisa esto antes de mover a ${firstName(ctx)}.`
}

// ── Refusals ─────────────────────────────────────────────────────────────────────────────────────

export type StaffMoveFailureAction = 'recheck' | 'focus' | 'retry' | 'confirm' | 'none'

export interface StaffMoveFailure {
  code: string
  title: string
  text: string
  action: StaffMoveFailureAction
  focus: string | null
  changed: StaffMoveChangedPart[]
  /** The server said no: the next attempt goes out with a new Idempotency-Key. */
  refused: boolean
  /** Nothing more can be done from this panel. */
  blocksMove: boolean
}

const NOTHING = 'No se movió nada'
const KEPT = 'Tu motivo y lo que elegiste se conservan.'

function failure(partial: Partial<StaffMoveFailure> & Pick<StaffMoveFailure, 'code' | 'text' | 'action'>): StaffMoveFailure {
  return { title: NOTHING, focus: null, changed: [], refused: true, blocksMove: false, ...partial }
}

/** No answer, a 5xx or an unreadable 201: read the trail before saying anything. */
export function needsStaffMoveCheck(error: unknown): boolean {
  if (!(error instanceof StaffMoveRequestError)) return !(error instanceof StaffMoveBlockedError)
  return error.status === null || error.status >= 500 || error.code === 'MOVE_RESULT_MALFORMED'
}

export function staffMoveFailureOf(error: unknown, ctx: StaffMoveContext, preview: StaffMovePreview | null): StaffMoveFailure {
  const target = shortBranch(ctx.targetName)
  if (error instanceof StaffMoveBlockedError) {
    const first = error.blockers[0]
    const copy = first ? personBlockerCopy(first, ctx) : null
    return failure({
      code: 'MOVE_BLOCKED',
      text: copy ? `${copy.title}. ${copy.next} ${KEPT}` : `Algo impide moverlo ahora. Revisa de nuevo. ${KEPT}`,
      action: 'recheck',
    })
  }
  const request = error instanceof StaffMoveRequestError ? error : new StaffMoveRequestError(null, null)
  const itemTitle = request.item
    ? preview?.openWork.find((group) => group.kind === request.item!.kind)?.items.find((item) => item.id === request.item!.id)?.title
    : undefined
  const itemFocus = request.item ? `work-${request.item.kind}` : 'work'
  switch (request.code) {
    case 'CONFLICT': {
      const words: Record<StaffMoveChangedPart, string> = {
        blockers: `las cajas o los pendientes de dinero de ${firstName(ctx)}`,
        openWork: 'el trabajo pendiente',
        targetRoles: `los roles de ${target}`,
      }
      const parts = request.changed.map((part) => words[part])
      return failure({
        code: 'CONFLICT',
        text: parts.length > 0
          ? `Cambió ${joinWords(parts)} mientras revisabas. Revisa de nuevo; ${KEPT.charAt(0).toLowerCase()}${KEPT.slice(1)}`
          : `Algo cambió mientras revisabas, o pasaron 10 minutos. Revisa de nuevo; ${KEPT.charAt(0).toLowerCase()}${KEPT.slice(1)}`,
        action: 'recheck',
        changed: request.changed,
      })
    }
    case 'CONCURRENT_UPDATE_CONFLICT':
      return failure({
        code: request.code,
        text: `Otro cambio a ${firstName(ctx)} se cruzó con este. Vuelve a intentar: se manda lo mismo y nunca se mueve dos veces.`,
        action: 'retry',
        refused: false,
      })
    case 'IDEMPOTENCY_KEY_REUSED':
    case 'IDEMPOTENCY_KEY_REQUIRED':
    case 'IDEMPOTENCY_KEY_TOO_LONG':
      return failure({ code: request.code, text: 'No pudimos confirmar este intento. Vuelve a mover para enviar lo que ves ahora.', action: 'retry' })
    case 'INVALID_ARGUMENT':
      return failure({ code: request.code, text: 'El motivo debe tener de 3 a 500 caracteres. Corrígelo y vuelve a mover.', action: 'focus', focus: 'reason' })
    case 'TARGET_ROLES_REQUIRED':
      return failure({ code: request.code, text: `Elige al menos un rol en ${target} y vuelve a mover.`, action: 'focus', focus: 'roles' })
    case 'ROLE_TENANT_MISMATCH':
      return failure({ code: request.code, text: `Uno de los roles ya no existe en ${target}. Revisa los roles y vuelve a mover.`, action: 'focus', focus: 'roles' })
    case 'ROLE_NOT_GRANTABLE': {
      const role = request.roleId ? preview?.targetRoles.find((item) => item.id === request.roleId)?.name : undefined
      return failure({
        code: request.code,
        text: `Ya no puedes dar ${role ? `«${role}»` : 'uno de esos roles'} en ${target}. Quítalo o pide el permiso, y vuelve a mover.`,
        action: 'focus',
        focus: 'roles',
      })
    }
    case 'INVALID_REASSIGNEE':
      return failure({
        code: request.code,
        text: `Quien elegiste para ${itemTitle ? `«${itemTitle}»` : 'un pendiente'} ya no puede recibirla. Elige a otra persona o «Dejar como está».`,
        action: 'focus',
        focus: itemFocus,
      })
    case 'ACTIVE_ROUTE_REQUIRES_REASSIGN':
      return failure({
        code: request.code,
        text: `${itemTitle ? `«${itemTitle}»` : 'Una ruta'} está en curso: elige quién se queda con ella antes de mover.`,
        action: 'focus',
        focus: itemFocus,
      })
    default:
      break
  }
  if (request.status === 403) {
    return failure({ code: request.code ?? 'FORBIDDEN', text: `Ya no tienes permiso para mover a ${firstName(ctx)} aquí o en ${target}. Revisa de nuevo.`, action: 'recheck' })
  }
  if (request.status === 404) {
    return failure({ code: 'NOT_FOUND', text: `${person(ctx)} ya no está en ${shortBranch(ctx.originName)}. Actualiza la lista de Usuarios.`, action: 'none', blocksMove: true })
  }
  return failure({ code: request.code ?? 'UNKNOWN', text: 'Intenta de nuevo en un momento.', action: 'retry' })
}
