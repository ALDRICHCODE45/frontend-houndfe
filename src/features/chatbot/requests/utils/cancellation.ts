/**
 * CANCELLATION approvals in «Solicitudes» (handoff 74 §4, §11, L2): the resolve form rules and bodies,
 * the action gate of the subtype, and the read helpers of its decision.
 *
 * - Approve: `reason` is an optional internal note; `deductions` goes only when the list differs from
 *   the expected one (omitted = expected applied as is), each changed or added item with its reason.
 *   Removing a deduction carries no item, so the internal note is asked then (owner: «con motivo»).
 * - Reject: internal `reason` (1–1000) and `customerReason` (1–300 after trimming) are required.
 */
import type {
  CancelBlockReason,
  CancellationDecision,
  ChatbotRequestAction,
  ChatbotRequestDeniedAction,
  ChatbotRequestDetail,
  ExpectedRefundDeduction,
  RefundDeductionInput,
  RefundDestinationSummary,
  ResolveRequestBody,
} from '../interfaces/chatbot-request.types'
import type { DeductionsEditResult } from '../components/cancellation/deductions'
import type { FieldErrors } from './command-forms'

export const CANCELLATION_NOTE_MAX = 1000
export const CANCELLATION_CUSTOMER_REASON_MAX = 300

const tooLong = (max: number) => `Máximo ${max} caracteres.`
const characters = (value: string) => Array.from(value).length

// ─── Decision reads ───────────────────────────────────────────────────────────

export function cancellationDecisionOf(detail: Pick<ChatbotRequestDetail, 'decision'>): CancellationDecision | null {
  return detail.decision?.subtype === 'CANCELLATION' ? detail.decision : null
}

const validCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** The policy's suggestion: L2 `expectedDeductions`, or the pre-L2 `deductions` of the copied §4.1. */
export function expectedDeductionsOf(decision: CancellationDecision | null): ExpectedRefundDeduction[] {
  const preview = decision?.refundPreview
  const list = preview?.expectedDeductions ?? preview?.deductions
  if (!Array.isArray(list)) return []
  return list.filter(
    (item): item is ExpectedRefundDeduction =>
      !!item && (item.kind === 'SHIPPING' || item.kind === 'PERCENT') && validCents(item.amountCents),
  )
}

/** The refund's gross: the preview's, else what the sale has paid. */
export function refundGrossOf(decision: CancellationDecision | null): number {
  const gross = decision?.refundPreview?.grossCents
  if (validCents(gross)) return gross
  return validCents(decision?.salePaidCents) ? decision!.salePaidCents : 0
}

/**
 * «Transferencia · •••• 7891 · BBVA MEXICO · Juan Pérez López» (masked: the full CLABE never comes in
 * the request), «Saldo a favor», or «Sin destino».
 */
export function refundDestinationLabel(destination: RefundDestinationSummary | null | undefined): string {
  if (!destination || typeof destination !== 'object') return 'Sin destino'
  if (destination.type === 'STORE_CREDIT') return 'Saldo a favor'
  if (destination.type === 'BANK_TRANSFER') {
    const parts = [
      destination.clabeLast4 ? `•••• ${destination.clabeLast4}` : null,
      destination.bankName?.trim() || null,
      destination.holderName?.trim() || null,
    ].filter((part): part is string => !!part)
    return ['Transferencia', ...parts].join(' · ')
  }
  return 'Sin destino'
}

export const CANCEL_REASON_LABELS: Record<string, string> = {
  CUSTOMER_REQUEST: 'Lo pidió el cliente',
}

export function cancellationReasonLabel(reason: unknown): string {
  return (typeof reason === 'string' && CANCEL_REASON_LABELS[reason]) || 'Sin motivo registrado'
}

/** §4.3 suggested copy for `cancellable: false`; a not-confirmed or already canceled sale reads its own. */
export function cancelBlockedText(reason: CancelBlockReason | null | undefined): string {
  switch (reason) {
    case 'CANCELED':
      return 'La venta ya está cancelada. Recházala y explícale al cliente.'
    case 'NOT_CONFIRMED':
      return 'La venta no está confirmada: no se puede cancelar desde aquí. Recházala y explícale al cliente.'
    default:
      return 'El pedido ya se envió o se entregó: no se puede cancelar. Recházala y explícale al cliente.'
  }
}

// ─── Action gate ──────────────────────────────────────────────────────────────

/**
 * §4.2 / §11: staff never cancel nor merge a CANCELLATION (`CANCEL_NOT_ALLOWED`, no `MERGE`), so those
 * are never shown, even if a server lists them. Resolving also needs `approve:SaleCancellation`
 * (`canResolve`): without it «Resolver» is a disabled button with the permission reason. Any other
 * subtype passes through untouched.
 */
export function gateRequestActions(
  detail: Pick<ChatbotRequestDetail, 'subtype' | 'allowedActions' | 'deniedActions'>,
  canResolve: boolean,
): { allowed: ChatbotRequestAction[]; denied: ChatbotRequestDeniedAction[] } {
  if (detail.subtype !== 'CANCELLATION') return { allowed: detail.allowedActions, denied: detail.deniedActions }
  const hidden = (action: ChatbotRequestAction) => action === 'CANCEL' || action === 'MERGE'
  let allowed = detail.allowedActions.filter((action) => !hidden(action))
  let denied = detail.deniedActions.filter(({ action }) => !hidden(action))
  if (!canResolve && allowed.includes('RESOLVE')) {
    allowed = allowed.filter((action) => action !== 'RESOLVE')
    denied = [...denied.filter(({ action }) => action !== 'RESOLVE'), { action: 'RESOLVE', code: 'INSUFFICIENT_PERMISSIONS' }]
  }
  return { allowed, denied }
}

// ─── Resolve form ─────────────────────────────────────────────────────────────

export type CancellationOption = 'APPROVE' | 'REJECT'

export interface CancellationDraft {
  option: CancellationOption
  /** Approve: optional internal note (`reason`). */
  note: string
  /** Reject: internal reason. */
  reason: string
  /** Reject: what the bot sends to the customer. */
  customerReason: string
  /** Approve: the editor's last result; `null` until it emitted. */
  deductions: DeductionsEditResult | null
}

export const emptyCancellationDraft = (option: CancellationOption = 'APPROVE'): CancellationDraft => ({
  option,
  note: '',
  reason: '',
  customerReason: '',
  deductions: null,
})

export interface CancellationContext {
  /** `update:RefundDeduction`: edited deductions are sent only with it. */
  canEditDeductions: boolean
}

/** Field errors keyed like the backend properties (`reason`, `customerReason`, `deductions`). */
export function validateCancellation(draft: CancellationDraft, context: CancellationContext): FieldErrors {
  const errors: FieldErrors = {}
  if (draft.option === 'REJECT') {
    const reason = draft.reason.trim()
    if (reason === '') errors.reason = 'Escribe el motivo interno.'
    else if (characters(reason) > CANCELLATION_NOTE_MAX) errors.reason = tooLong(CANCELLATION_NOTE_MAX)
    const customerReason = draft.customerReason.trim()
    if (customerReason === '') errors.customerReason = 'El mensaje para el cliente es obligatorio.'
    else if (characters(customerReason) > CANCELLATION_CUSTOMER_REASON_MAX) {
      errors.customerReason = tooLong(CANCELLATION_CUSTOMER_REASON_MAX)
    }
    return errors
  }
  const note = draft.note.trim()
  const edited = context.canEditDeductions ? draft.deductions : null
  if (characters(note) > CANCELLATION_NOTE_MAX) errors.reason = tooLong(CANCELLATION_NOTE_MAX)
  else if (edited && edited.removedCount > 0 && note === '') errors.reason = 'Escribe por qué quitas deducciones.'
  if (edited && edited.changed && !edited.valid) errors.deductions = 'Revisa las deducciones.'
  return errors
}

function deductionsBody(result: DeductionsEditResult): RefundDeductionInput[] {
  return result.deductions.map((item) => {
    const out: RefundDeductionInput = { kind: item.kind, amountCents: item.amountCents }
    if (item.kind === 'PERCENT' && typeof item.percent === 'number') out.percent = item.percent
    if (item.reason) out.reason = item.reason
    return out
  })
}

/** The flat body of the chosen action, or `null` for an invalid draft. */
export function buildCancellationBody(
  draft: CancellationDraft,
  expectedVersion: number,
  context: CancellationContext,
): ResolveRequestBody | null {
  if (Object.keys(validateCancellation(draft, context)).length > 0) return null
  if (draft.option === 'REJECT') {
    return {
      expectedVersion,
      action: 'REJECT_CANCELLATION',
      reason: draft.reason.trim(),
      customerReason: draft.customerReason.trim(),
    }
  }
  const body: Extract<ResolveRequestBody, { action: 'APPROVE_CANCELLATION' }> = {
    expectedVersion,
    action: 'APPROVE_CANCELLATION',
  }
  const note = draft.note.trim()
  if (note !== '') body.reason = note
  const edited = context.canEditDeductions ? draft.deductions : null
  if (edited?.changed) body.deductions = deductionsBody(edited)
  return body
}
