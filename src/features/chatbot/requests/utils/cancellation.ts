/**
 * CANCELLATION approvals in «Solicitudes» (handoff 74 §4, §11, L2): the resolve form rules and bodies,
 * the action gate of the subtype, and the read helpers of its decision.
 *
 * - Approve: `reason` is an optional internal note; `deductions` goes only when the list differs from
 *   the expected one (omitted = expected applied as is), each changed or added item with its reason.
 *   A removed expected deduction goes in `removedDeductions[] {kind, reason}` (L3), with its own reason
 *   asked in the editor (the internal note stays optional).
 * - Reject: internal `reason` (1–1000) and `customerReason` (1–300 after trimming) are required.
 */
import type {
  CancelBlockReason,
  CancellationDecision,
  CancellationResolutionParts,
  ChatbotRequestAction,
  ChatbotRequestCommandResponse,
  ChatbotRequestDeniedAction,
  ChatbotRequestDetail,
  ExpectedRefundDeduction,
  RefundDestinationSummary,
  ResolveRequestBody,
} from '../interfaces/chatbot-request.types'
import {
  DEDUCTION_INVALID_MESSAGE,
  deductionLabel,
  minusMoney,
  percentText,
  toCancellationDeductions,
  type DeductionKind,
  type DeductionsEditResult,
} from '@/core/shared/refunds/deductions'
import { storeCreditCreditedText } from '@/core/shared/payments/storeCredit'
import type { FieldErrors } from './command-forms'
import type { ChatbotRequestError } from './requestErrors'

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

// ─── Resolution (doc 74 «Diferencias (T2)» #6) ────────────────────────────────

export interface CancellationResolutionLine {
  key: string
  label: string
  /** «−$20.00» when the line carries an amount; «5 %» for a PERCENT without one; else `null`. */
  amount: string | null
  /** The MANUAL note and the reason of the change, joined. */
  detail: string | null
}

export interface CancellationResolutionView {
  approved: boolean
  /** The internal note (approve) or reason (reject). */
  note: string | null
  /** Reject: what the bot sent to the customer. */
  customerReason: string | null
  /** Approve: the deductions it applied when edited; `null` = the branch's expected ones. */
  deductions: CancellationResolutionLine[] | null
  removed: CancellationResolutionLine[]
}

const KINDS = new Set(['SHIPPING', 'PERCENT', 'MANUAL'])
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)
const asItems = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && KINDS.has((item as { kind?: unknown }).kind as string))
    : []

/**
 * `resolution` of a resolved CANCELLATION: `{action, reason?, customerReason?, deductions?,
 * removedDeductions?}` (plus resolvedBy/resolvedAt, shown by the decision line). `null` while open
 * or for another action.
 */
export function cancellationResolutionOf(decision: CancellationDecision | null): CancellationResolutionView | null {
  const resolution = decision?.resolution as (Record<string, unknown> & CancellationResolutionParts) | null | undefined
  if (!resolution || (resolution.action !== 'APPROVE_CANCELLATION' && resolution.action !== 'REJECT_CANCELLATION')) return null
  const approved = resolution.action === 'APPROVE_CANCELLATION'
  const deductions = approved && Array.isArray(resolution.deductions)
    ? asItems(resolution.deductions).map((item, index): CancellationResolutionLine => {
        const kind = item.kind as DeductionKind
        const percent = typeof item.percent === 'number' ? item.percent : null
        const cents = typeof item.amountCents === 'number' && Number.isSafeInteger(item.amountCents) && item.amountCents >= 0 ? item.amountCents : null
        const detail = [text(item.note), text(item.reason)].filter((part): part is string => !!part).join(' · ')
        return {
          key: `d-${index}`,
          label: deductionLabel({ kind, percent }),
          amount: cents !== null ? minusMoney(cents) : kind === 'PERCENT' && percent !== null ? percentText(percent) : null,
          detail: detail || null,
        }
      })
    : null
  const removed = approved
    ? asItems(resolution.removedDeductions).map((item, index): CancellationResolutionLine => ({
        key: `r-${index}`,
        label: deductionLabel({ kind: item.kind as DeductionKind, percent: null }),
        amount: null,
        detail: text(item.reason),
      }))
    : []
  return {
    approved,
    note: text(resolution.reason),
    customerReason: approved ? null : text(resolution.customerReason),
    deductions,
    removed,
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
  if (edited && edited.changed && !edited.valid) errors.deductions = 'Revisa las deducciones.'
  return errors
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
  if (edited?.changed) Object.assign(body, toCancellationDeductions(edited))
  return body
}

// ─── Resolve answers ──────────────────────────────────────────────────────────

/** The net of the preview: L2 `expectedNetCents`, else pre-L2 `netCents`, else gross − expected. */
export function expectedNetOf(decision: CancellationDecision | null): number {
  const preview = decision?.refundPreview
  if (validCents(preview?.expectedNetCents)) return preview!.expectedNetCents!
  if (validCents(preview?.netCents)) return preview!.netCents!
  const deducted = expectedDeductionsOf(decision).reduce((sum, item) => sum + item.amountCents, 0)
  return Math.max(0, refundGrossOf(decision) - deducted)
}

/**
 * Doc 74 «Diferencias (T4)» 6–7: approving a CANCELLATION whose destination is STORE_CREDIT credits the
 * approved net at once (the refund is SETTLED). The success line «Se abonaron $X al saldo a favor de
 * <cliente>», X = the edited net when the deductions were changed (and may be), else the expected one.
 * `null` for a rejection, another destination or a $0.00 net.
 */
export function approvedStoreCreditText(
  decision: CancellationDecision | null,
  draft: CancellationDraft,
  context: CancellationContext,
  customerName: string | null | undefined,
): string | null {
  if (draft.option !== 'APPROVE' || decision?.refundPreview?.destination?.type !== 'STORE_CREDIT') return null
  const edited = context.canEditDeductions && draft.deductions?.changed ? draft.deductions : null
  const net = edited ? edited.netCents : expectedNetOf(decision)
  return net > 0 ? storeCreditCreditedText(net, customerName) : null
}

/** Resolved detail: the approval sent the money to store credit at once. */
export function creditedOnApproval(decision: CancellationDecision | null): boolean {
  return cancellationResolutionOf(decision)?.approved === true && decision?.refundPreview?.destination?.type === 'STORE_CREDIT'
}

export const SALE_ALREADY_CANCELED_NOTICE = 'La venta ya se canceló por otro lado; la solicitud se cerró.'
const REQUEST_CLOSED_NOTICE = 'La solicitud ya se cerró; no se aplicó tu decisión.'

/**
 * Doc 74 «Diferencias (T2)» #14: approving or rejecting a CANCELLATION whose sale was cancelled
 * elsewhere answers `200` with the request `CANCELLED` (`SALE_CANCELED`), not a `409`: nothing was
 * approved or rejected. The neutral notice to show instead of the success toast; `null` for a real
 * resolution.
 */
export function cancellationClosedNotice(response: ChatbotRequestCommandResponse): string | null {
  if (response.request.status !== 'CANCELLED') return null
  const reason = response.request.cancelReason
  return !reason || reason === 'SALE_CANCELED' ? SALE_ALREADY_CANCELED_NOTICE : REQUEST_CLOSED_NOTICE
}

// ─── Resolve errors ───────────────────────────────────────────────────────────

/** Body properties of an approval that are not the deductions (the form checks them locally). */
const NOT_DEDUCTION_FIELDS = new Set(['reason', 'customerReason', 'expectedVersion', 'action'])

/**
 * Doc 74 «Diferencias (T2)» #6: an approval answers the inbox envelope `{statusCode, code, message,
 * current}`, and an invalid deduction (backend `REFUND_DEDUCTION_INVALID`) comes as `400
 * VALIDATION_ERROR`. On an approval that is the deductions list: its message goes under the editor
 * (no notice), unless the 400 points at another property. `{}` for anything else.
 */
export function cancellationFieldErrors(error: ChatbotRequestError, option: CancellationOption | null): FieldErrors {
  if (option !== 'APPROVE' || error.status !== 400) return {}
  if (error.code !== 'VALIDATION_ERROR' && error.code !== 'REFUND_DEDUCTION_INVALID') return {}
  const fields = Object.keys(error.fieldErrors)
  if (fields.length > 0 && fields.every((field) => NOT_DEDUCTION_FIELDS.has(field))) return {}
  return { deductions: DEDUCTION_INVALID_MESSAGE }
}
