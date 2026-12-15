/**
 * ODD move-user-customer T4 (doc 80 §4; S5, S6, S11; boards 03, 05, 07, 08): the rules of «Mover
 * cliente» — which mode applies, the request, what is still missing, every blocker and refusal in
 * words. Copy is neutral Mexican Spanish with «tú»; a code is never shown. Nothing here sends.
 */
import { formatCentsMXN } from '@/features/POS/sales/utils/currency.utils'
import { branchShortName, type ReasonState } from '@/features/POS/sales/utils/saleMove.utils'
import { CustomerMoveBlockedError, CustomerMoveRequestError } from '../api/customer-move.api'
import type {
  CustomerMoveBlocker,
  CustomerMoveEligibility,
  CustomerMoveMode,
  CustomerMoveOnDuplicate,
  CustomerMovePreview,
  CustomerMoveRequest,
  CustomerMoveTarget,
} from '../interfaces/customer-move.types'

/** Doc 80 §3.2 (same rule for customers): a preview token lives 10 minutes. */
export const CUSTOMER_MOVE_PREVIEW_TTL_MS = 10 * 60_000

/** The mode for this destination: money first (S5), then «already linked there» (S11), else MOVE. */
export function effectiveMoveMode(eligibility: Pick<CustomerMoveEligibility, 'mode'>, target: CustomerMoveTarget | null): CustomerMoveMode {
  if (eligibility.mode === 'COPY_AND_LINK') return 'COPY_AND_LINK'
  if (target?.mode === 'USE_LINKED' || target?.linkedCustomerId) return 'USE_LINKED'
  if (target?.mode === 'COPY_AND_LINK') return 'COPY_AND_LINK'
  return eligibility.mode === 'USE_LINKED' && !target ? 'USE_LINKED' : 'MOVE'
}

/**
 * §4.3 body. MOVE: without possible duplicates CREATE_NEW (board 05: the section does not show);
 * with them, only what the person chose. USE_LINKED: never `onDuplicate` (the server answers 400).
 */
export function buildCustomerMoveRequest(
  preview: Pick<CustomerMovePreview, 'token' | 'targetMatches'>,
  mode: CustomerMoveMode,
  duplicate: CustomerMoveOnDuplicate | null,
  reason: string,
  targetTenantId: string,
): CustomerMoveRequest {
  const body: CustomerMoveRequest = { token: preview.token, targetTenantId, reason: reason.trim() }
  if (mode !== 'MOVE') return body
  if (preview.targetMatches.length === 0) return { ...body, onDuplicate: { action: 'CREATE_NEW' } }
  return duplicate ? { ...body, onDuplicate: duplicate } : body
}

/** What the Idempotency-Key follows: the body without the token. Same decisions → same key. */
export function customerMoveFingerprint(body: CustomerMoveRequest): string {
  const { token: _token, ...rest } = body
  return JSON.stringify(rest)
}

/** A fresh Idempotency-Key (≤ 200 characters). */
export function newCustomerMoveKey(): string {
  const random = globalThis.crypto?.randomUUID?.()
  return `customer-move-${random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`}`
}

export interface CustomerMovePendingItem {
  key: string
  label: string
  /** `reason` or `duplicate`: where «Resolver» goes. */
  anchor: 'reason' | 'duplicate'
}

/** What is still missing before «Mover» (S11: nothing is preselected for the person). */
export function customerMovePending(
  preview: Pick<CustomerMovePreview, 'targetMatches'>,
  mode: CustomerMoveMode,
  duplicate: CustomerMoveOnDuplicate | null,
  reason: ReasonState,
  targetName: string | null,
): CustomerMovePendingItem[] {
  const items: CustomerMovePendingItem[] = []
  if (mode === 'MOVE' && preview.targetMatches.length > 0 && !duplicate)
    items.push({ key: 'duplicate', label: `¿Ya existe en ${branchShortName(targetName)}?`, anchor: 'duplicate' })
  if (!reason.valid)
    items.push({ key: 'reason', label: reason.length === 0 ? 'Falta el motivo' : 'El motivo debe tener de 3 a 500 caracteres', anchor: 'reason' })
  return items
}

/** «Debe $450.00 aquí», «Tiene $80.00 de saldo a favor aquí» or both; never «$0.00». */
export function moneyStaysText(money: { openDebtCents: number; storeCreditCents: number }): string {
  const debt = money.openDebtCents > 0 ? formatCentsMXN(money.openDebtCents) : null
  const credit = money.storeCreditCents > 0 ? formatCentsMXN(money.storeCreditCents) : null
  if (debt && credit) return `Debe ${debt} y tiene ${credit} de saldo a favor aquí`
  if (debt) return `Debe ${debt} aquí`
  if (credit) return `Tiene ${credit} de saldo a favor aquí`
  return 'Tiene dinero pendiente aquí'
}

export interface CustomerMoveContext {
  originName: string | null
  targetName: string | null
  customerName: string | null
}

const branch = (name: string | null | undefined) => (name ?? '').trim() || 'la otra sucursal'

/** One customer blocker (§4.1) in words, with what to do. */
export function customerBlockerText(blocker: CustomerMoveBlocker, ctx: Pick<CustomerMoveContext, 'originName'>): string {
  const origin = ctx.originName?.trim() || 'esta sucursal'
  switch (blocker.code) {
    case 'NO_PERMISSION':
      return `Te falta el permiso «Mover clientes a otra sucursal» en ${origin}. Pídelo a quien administra los permisos.`
    case 'ARCHIVED':
      return 'Está archivado. Restáuralo antes de moverlo.'
    case 'ALREADY_MOVED':
      return `Ya se movió a ${branch(blocker.movedTo?.name)}. Trabaja con su ficha de allá.`
    case 'CUSTOMER_HAS_OPEN_DEBT':
      return `${blocker.cents && blocker.cents > 0 ? `Debe ${formatCentsMXN(blocker.cents)}` : 'Tiene deuda'} en ${origin}. El dinero no cambia de sucursal.`
    case 'CUSTOMER_HAS_STORE_CREDIT':
      return `${blocker.cents && blocker.cents > 0 ? `Tiene ${formatCentsMXN(blocker.cents)}` : 'Tiene'} de saldo a favor en ${origin}. El dinero no cambia de sucursal.`
    default:
      return blocker.message ?? 'Hay algo que impide moverlo ahora. Revisa de nuevo en un momento.'
  }
}

/** Why a destination cannot take the move, in one sentence with the branch name. */
export function targetBlockerText(blockers: readonly CustomerMoveBlocker[], targetName: string | null): string {
  const name = branch(targetName)
  const first = blockers[0]
  switch (first?.code) {
    case 'NOT_A_MEMBER':
      return `No eres miembro de ${name}.`
    case 'NO_PERMISSION':
      return `Te falta el permiso «Mover clientes a otra sucursal» en ${name}.`
    case 'TARGET_INACTIVE':
      return `${name} está desactivada.`
    case 'SAME_BRANCH':
      return 'Es la sucursal en la que estás.'
    // Phase 3 (98cff68d): the quotations would go to an archived record.
    case 'LINKED_CUSTOMER_ARCHIVED':
      return `Su ficha vinculada en ${name} está archivada: restáurala allá y vuelve a revisar.`
    default:
      return first?.message ?? `No se puede mover a ${name} ahora.`
  }
}

/** When the preview stops being valid: `expiresAt` when sane, else 10 minutes from its arrival. */
export function movePreviewDeadline(expiresAt: string | null, receivedAt: number): number {
  const parsed = expiresAt ? Date.parse(expiresAt) : Number.NaN
  const left = parsed - receivedAt
  if (!Number.isFinite(parsed) || left <= 0 || left > CUSTOMER_MOVE_PREVIEW_TTL_MS + 60_000) return receivedAt + CUSTOMER_MOVE_PREVIEW_TTL_MS
  return parsed
}

// ── Refusals of the move ─────────────────────────────────────────────────────────────────────────

export type CustomerMoveFailureAction = 'recheck' | 'retry' | 'focus' | 'confirm' | 'none'

export interface CustomerMoveFailure {
  code: string
  title: string
  text: string
  action: CustomerMoveFailureAction
  focus: 'reason' | 'duplicate' | null
  /** The server said no: the next attempt goes out with a new Idempotency-Key. */
  refused: boolean
  /** The move cannot happen from this panel any more. */
  blocksMove: boolean
}

const NOTHING = 'No se movió nada.'
const KEPT = 'Tu motivo sigue aquí.'

function failure(partial: Partial<CustomerMoveFailure> & Pick<CustomerMoveFailure, 'code' | 'title' | 'text' | 'action'>): CustomerMoveFailure {
  return { focus: null, refused: true, blocksMove: false, ...partial }
}

const CHANGED_WORDS: Record<string, string> = {
  money: 'su deuda o su saldo',
  debt: 'su deuda',
  storeCredit: 'su saldo a favor',
  quotations: 'sus cotizaciones',
  copies: 'lo que se copia',
  targetMatches: 'los clientes parecidos de la otra sucursal',
  matches: 'los clientes parecidos de la otra sucursal',
  links: 'sus vínculos',
  blockers: 'lo que impedía moverlo',
  customer: 'sus datos',
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`
}

/** One refusal of `POST /customers/:id/move` in words, with its own recovery (boards 03 and 08). */
export function customerMoveFailureOf(error: unknown, ctx: CustomerMoveContext): CustomerMoveFailure {
  const target = branch(ctx.targetName)
  const originShort = branchShortName(ctx.originName)
  const targetShort = branchShortName(ctx.targetName)

  if (error instanceof CustomerMoveBlockedError) {
    const reasons = error.blockers.map((blocker) => customerBlockerText(blocker, ctx))
    return failure({
      code: 'MOVE_BLOCKED',
      title: `Ya no se puede mover a ${target}`,
      text: `${reasons.length > 0 ? reasons.join(' ') : 'Algo cambió y ya no se puede mover.'} ${NOTHING} Revisa de nuevo para ver qué puedes hacer.`,
      action: 'recheck',
    })
  }

  const request = error instanceof CustomerMoveRequestError ? error : new CustomerMoveRequestError(null, null)
  switch (request.code) {
    case 'CONFLICT': {
      const parts = [...new Set(request.changed.map((part) => CHANGED_WORDS[part]).filter((word): word is string => !!word))]
      return failure({
        code: 'CONFLICT',
        title: 'Algo cambió mientras revisabas: revisa de nuevo',
        text: `${parts.length > 0 ? `Cambió ${joinWords(parts)}.` : 'Algo de lo que viste ya no es igual.'} ${NOTHING} ${KEPT}`,
        action: 'recheck',
      })
    }
    case 'MOVE_TOKEN_EXPIRED':
      return failure({
        code: request.code,
        title: 'Esta vista previa ya venció',
        text: `Pasaron más de 10 minutos. Revisa de nuevo para ver su deuda, su saldo y sus cotizaciones de ahora. ${NOTHING} ${KEPT}`,
        action: 'recheck',
      })
    case 'MOVE_TOKEN_INVALID':
      return failure({ code: request.code, title: 'Esta vista previa ya no sirve para mover', text: `Revisa de nuevo antes de mover. ${NOTHING} ${KEPT}`, action: 'recheck' })
    case 'RESOLUTION_INVALID':
      return failure({
        code: request.code,
        title: `El cliente de ${targetShort} que elegiste ya no se puede usar`,
        text: `Puede que lo hayan archivado o vinculado con otro. Revisa de nuevo y vuelve a elegir. ${NOTHING}`,
        action: 'recheck',
      })
    case 'CONCURRENT_UPDATE_CONFLICT':
      return failure({
        code: request.code,
        title: 'Otra operación usaba este cliente',
        text: `No cambió nada en ${originShort} ni en ${targetShort}. Intenta de nuevo: se envía lo mismo y nunca se mueve dos veces.`,
        action: 'retry',
        refused: false,
      })
    case 'INVALID_ARGUMENT':
      return failure({ code: request.code, title: 'Revisa el motivo', text: `El motivo debe tener entre 3 y 500 caracteres. ${NOTHING}`, action: 'focus', focus: 'reason' })
    case 'ALREADY_MOVED':
    case 'CUSTOMER_MOVED':
      return failure({
        code: request.code,
        title: 'Este cliente ya se movió',
        text: 'Alguien lo movió mientras revisabas (o desde otra pestaña). Cierra este panel para ver cómo quedó.',
        action: 'none',
        blocksMove: true,
      })
    case 'CUSTOMER_COPY_INVALID':
      return failure({
        code: request.code,
        title: `Los datos de ${ctx.customerName ?? 'este cliente'} no se pueden copiar a ${target}`,
        text: `Algún dato no pasa las reglas del alta de ${targetShort}. ${NOTHING} Corrige sus datos en esta ficha y vuelve a intentar.`,
        action: 'none',
        blocksMove: true,
      })
    case 'ARCHIVED':
      return failure({ code: request.code, title: 'Este cliente se archivó mientras revisabas', text: `${NOTHING} Restáuralo antes de moverlo.`, action: 'none', blocksMove: true })
  }
  if (request.code?.startsWith('IDEMPOTENCY_')) {
    return failure({ code: request.code, title: 'No se pudo mover el cliente', text: `Algo falló al enviar. ${NOTHING} Intenta de nuevo; se envía como un intento nuevo.`, action: 'retry' })
  }
  if (request.status === 404) {
    return failure({ code: request.code ?? 'NOT_FOUND', title: 'Este cliente ya no está en esta sucursal', text: `${NOTHING} Cierra este panel y vuelve a abrir la ficha.`, action: 'none', blocksMove: true })
  }
  if (request.status === 403) {
    const notMember = request.code === 'NOT_A_MEMBER'
    return failure({
      code: request.code ?? 'FORBIDDEN',
      title: notMember ? `Ya no eres miembro de ${target}` : 'No tienes permiso para mover este cliente',
      text: notMember
        ? `${NOTHING} Elige otra sucursal o pide que te agreguen a ${targetShort}.`
        : `Mover pide el permiso «Mover clientes a otra sucursal» en ${originShort} y en ${targetShort}. ${NOTHING}`,
      action: 'none',
      blocksMove: true,
    })
  }
  return failure({ code: request.code ?? 'UNKNOWN', title: 'No se pudo mover el cliente', text: `${NOTHING} Intenta de nuevo en un momento.`, action: 'retry' })
}

/** The answer was lost and the customer still reads here: never «No se movió», only check again. */
export function notSeenYetFailure(ctx: CustomerMoveContext): CustomerMoveFailure {
  return failure({
    code: 'NOT_SEEN_YET',
    title: 'Todavía no se ve movido',
    text: `Se perdió la respuesta al mover y el cliente todavía se ve en ${branchShortName(ctx.originName)}. Vuelve a comprobar en un momento; no se vuelve a enviar nada.`,
    action: 'confirm',
    refused: false,
  })
}

/** Neither the move nor the customer could be read. */
export function unknownMoveFailure(): CustomerMoveFailure {
  return failure({
    code: 'UNKNOWN_OUTCOME',
    title: 'No sabemos si el cliente se movió',
    text: 'Se perdió la conexión al mover y no pudimos revisar el cliente. Revisa tu conexión y presiona «Comprobar si se movió»; no se vuelve a enviar nada.',
    action: 'confirm',
    refused: false,
  })
}

/** No answer, a 5xx or an unreadable 201: read the customer before saying anything. */
export function needsCustomerCheck(error: unknown): boolean {
  if (error instanceof CustomerMoveBlockedError) return false
  if (!(error instanceof CustomerMoveRequestError)) return true
  return error.status === null || error.status >= 500 || error.status === 201
}

/** Board 08 state 11: the toast after a move. */
export function moveDoneCopy(input: { customerName: string; targetName: string | null; moved: number; kept: number }): { title: string; description: string } {
  const short = branchShortName(input.targetName)
  const movedText = input.moved === 1 ? `1 cotización pasó a ${short}` : `${input.moved} cotizaciones pasaron a ${short}`
  const keptText = input.kept === 1 ? '1 se quedó aquí' : `${input.kept} se quedaron aquí`
  let description = 'Aquí queda archivado y sus ventas siguen aquí.'
  if (input.moved > 0 && input.kept > 0) description = `${movedText}; ${keptText}.`
  else if (input.moved > 0) description = `${movedText}.`
  else if (input.kept > 0) description = `${input.kept === 1 ? '1 cotización se quedó aquí' : `${input.kept} cotizaciones se quedaron aquí`}.`
  return { title: `${input.customerName} quedó en ${branch(input.targetName)}`, description }
}
