/**
 * The refund side of the POS cancel (handoff 74 §3, §3.2, §5.5, §11, Log L2/L3; T5): the preview
 * reader, the wire rebuild of the new optional cancel fields, the destination form rules, the
 * Spanish copy of the block reasons and of the refund errors, and the labels of the summary.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { clabeDigits, validateClabe } from '@/core/shared/payments/clabe'
import { DEDUCTION_INVALID_MESSAGE } from '@/core/shared/refunds/deductions'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import type { RefundDestinationInput } from '../interfaces/pending-refund.types'
import type {
  SaleCancelDeductionInput,
  SaleCancelExpectedDeduction,
  SaleCancelPreview,
  SaleCancelRefundChoice,
  SaleRefundDestination,
} from '../interfaces/sale.types'

// ─── Preview ──────────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isCents = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isPercent = (value: unknown): value is number => typeof value === 'number' && value > 0 && value <= 100

/**
 * Reads `GET /sales/:id/cancel-preview` (§3.2). Throws when the contract fields are missing (the
 * dialog then falls back to today's); unknown expected kinds or bad cents are dropped, never repaired.
 */
export function parseSaleCancelPreview(value: unknown): SaleCancelPreview {
  if (!isRecord(value) || typeof value.cancellable !== 'boolean' || !isCents(value.paidCents)) {
    throw new Error('Unexpected cancel-preview payload')
  }
  const list = Array.isArray(value.expectedDeductions) ? value.expectedDeductions : []
  const expectedDeductions = list.flatMap((item): SaleCancelExpectedDeduction[] => {
    if (!isRecord(item) || (item.kind !== 'SHIPPING' && item.kind !== 'PERCENT') || !isCents(item.amountCents)) return []
    return [{ kind: item.kind, amountCents: item.amountCents, percent: isPercent(item.percent) ? item.percent : null }]
  })
  const deducted = expectedDeductions.reduce((sum, item) => sum + item.amountCents, 0)
  const policy = isRecord(value.policy) && ['NONE', 'SHIPPING', 'PERCENT'].includes(value.policy.type as string)
    ? { type: value.policy.type as 'NONE' | 'SHIPPING' | 'PERCENT', percent: isPercent(value.policy.percent) ? value.policy.percent : null }
    : null
  return {
    cancellable: value.cancellable,
    cancelBlockReason: typeof value.cancelBlockReason === 'string' ? value.cancelBlockReason : null,
    paidCents: value.paidCents,
    expectedDeductions,
    expectedNetCents: isCents(value.expectedNetCents) ? value.expectedNetCents : Math.max(0, value.paidCents - deducted),
    policy,
  }
}

/** §3.2 `cancelBlockReason` in Spanish (an unknown value reads as a generic block). */
export function cancelBlockReasonText(reason: string | null | undefined): string {
  switch (reason) {
    case 'CANCELED':
      return 'La venta ya está cancelada.'
    case 'NOT_CONFIRMED':
      return 'La venta no está confirmada; no se puede cancelar.'
    case 'SHIPPED':
      return 'El pedido ya se envió; no se puede cancelar.'
    case 'DELIVERED':
      return 'El pedido ya se entregó; no se puede cancelar.'
    case 'SHIPMENT_ACTIVE':
      return 'La venta tiene una guía de paquetería activa. Cancélala en el bloque «Pedido» y después cancela la venta.'
    default:
      return 'Esta venta no se puede cancelar ahora.'
  }
}

// ─── Wire ─────────────────────────────────────────────────────────────────────

/**
 * One deduction item of `POST /sales/:id/cancel`, rebuilt so only contract keys reach the wire.
 * Doc 74 «Diferencias (T2)» #2: SHIPPING and PERCENT amounts are always computed by the server (a
 * sent `amountCents` is ignored), so none is sent; MANUAL carries its amount (≥ 1) and an optional
 * note (≤ 200). `reason` only when given (a changed or added item). Unknown kinds are dropped.
 */
function toCancelDeduction(item: SaleCancelDeductionInput): SaleCancelDeductionInput | null {
  const reason = item.reason?.trim()
  const withReason = reason ? { reason } : {}
  if (item.kind === 'SHIPPING') return { kind: 'SHIPPING', ...withReason }
  if (item.kind === 'PERCENT') return { kind: 'PERCENT', percent: item.percent, ...withReason }
  if (item.kind === 'MANUAL') {
    const note = item.note?.trim()
    return { kind: 'MANUAL', amountCents: item.amountCents, ...(note ? { note } : {}), ...withReason }
  }
  return null
}

/**
 * The optional refund fields of `POST /sales/:id/cancel`, rebuilt so only contract keys reach the
 * wire: `deductions[]` (see {@link toCancelDeduction}), `removedDeductions[]` (kind, trimmed reason;
 * only when not empty) and `refundDestination` (18 CLABE digits and the trimmed holder, or a bare
 * STORE_CREDIT; absent = paid at the counter).
 */
export function toCancelRefundBody(choice: SaleCancelRefundChoice): SaleCancelRefundChoice {
  const body: SaleCancelRefundChoice = {}
  if (choice.deductions) {
    body.deductions = choice.deductions
      .map(toCancelDeduction)
      .filter((item): item is SaleCancelDeductionInput => item !== null)
  }
  if (choice.removedDeductions?.length) {
    body.removedDeductions = choice.removedDeductions.map((item) => ({ kind: item.kind, reason: item.reason.trim() }))
  }
  const destination = choice.refundDestination
  if (destination?.type === 'BANK_TRANSFER') {
    body.refundDestination = {
      type: 'BANK_TRANSFER',
      clabe: clabeDigits(destination.clabe),
      holderName: destination.holderName.trim(),
    }
  } else if (destination?.type === 'STORE_CREDIT') {
    body.refundDestination = { type: 'STORE_CREDIT' }
  }
  return body
}

// ─── Destination form ─────────────────────────────────────────────────────────

/** «Pagar en mostrador» (no destination, the default), transfer or store credit. */
export type CancelDestinationType = 'COUNTER' | 'BANK_TRANSFER' | 'STORE_CREDIT'

export interface CancelDestinationDraft {
  type: CancelDestinationType
  clabe: string
  holderName: string
}

export const emptyCancelDestination = (): CancelDestinationDraft => ({ type: 'COUNTER', clabe: '', holderName: '' })

export const STORE_CREDIT_NEEDS_CUSTOMER = 'Saldo a favor necesita un cliente en la venta.'

export interface CancelDestinationErrors {
  type?: string
  clabe?: string
  holderName?: string
}

/** §5.5 rules, checked here like the backend: CLABE 18 digits + check digit, holder 2–120. */
export function validateCancelDestination(draft: CancelDestinationDraft, hasCustomer: boolean): CancelDestinationErrors {
  const errors: CancelDestinationErrors = {}
  if (draft.type === 'BANK_TRANSFER') {
    const clabe = validateClabe(draft.clabe)
    if (clabe) errors.clabe = clabe
    const holder = draft.holderName.trim()
    if (holder.length < 2 || holder.length > 120) errors.holderName = 'Escribe el nombre del titular (2 a 120 caracteres).'
  }
  if (draft.type === 'STORE_CREDIT' && !hasCustomer) errors.type = STORE_CREDIT_NEEDS_CUSTOMER
  return errors
}

export function toRefundDestinationInput(draft: CancelDestinationDraft): RefundDestinationInput | null {
  if (draft.type === 'BANK_TRANSFER') {
    return { type: 'BANK_TRANSFER', clabe: clabeDigits(draft.clabe), holderName: draft.holderName.trim() }
  }
  return draft.type === 'STORE_CREDIT' ? { type: 'STORE_CREDIT' } : null
}

// ─── Errors ───────────────────────────────────────────────────────────────────

/** Where the dialog shows a refund error in place. */
export type CancelRefundErrorField = 'deductions' | 'clabe' | 'destination'

export interface CancelRefundError {
  code: string
  field: CancelRefundErrorField
  message: string
}

const money = (cents: unknown) => (isCents(cents) ? formatCentsMXN(cents) : null)

const REFUND_ERRORS: Record<string, { field: CancelRefundErrorField; message: (details: Record<string, unknown>) => string }> = {
  REFUND_DEDUCTION_FORBIDDEN: {
    field: 'deductions',
    message: () => 'No tienes permiso para cambiar las deducciones. Vuelve a las esperadas e intenta de nuevo.',
  },
  REFUND_DEDUCTION_REASON_REQUIRED: {
    field: 'deductions',
    message: () => 'Escribe el motivo de cada deducción que cambies, agregues o quites.',
  },
  // Doc 74 «Diferencias (T2)» #3: MANUAL without an amount ≥ 1 or an invalid percent.
  REFUND_DEDUCTION_INVALID: {
    field: 'deductions',
    message: () => DEDUCTION_INVALID_MESSAGE,
  },
  DEDUCTIONS_EXCEED_GROSS: {
    field: 'deductions',
    message: (details) => {
      const gross = money(details.grossCents)
      return gross ? `Las deducciones no pueden pasar de lo pagado (${gross}).` : 'Las deducciones no pueden pasar de lo pagado.'
    },
  },
  CLABE_INVALID: { field: 'clabe', message: () => 'La CLABE no es válida; revisa los 18 dígitos.' },
  STORE_CREDIT_NOT_AVAILABLE: {
    field: 'destination',
    message: () => 'El saldo a favor todavía no está disponible. Elige «Mostrador» o «Transferencia».',
  },
  STORE_CREDIT_CUSTOMER_REQUIRED: {
    field: 'destination',
    message: () => 'Para abonar a saldo a favor, la venta necesita un cliente.',
  },
  STORE_CREDIT_INSUFFICIENT: {
    field: 'destination',
    message: (details) => {
      const available = money(details.availableCents)
      return available ? `El saldo a favor disponible es ${available}.` : 'El saldo a favor no alcanza.'
    },
  },
}

/**
 * The refund errors of §11 a cancel can answer, in Spanish with the field they belong to; `null`
 * for any other code. L3: the detail values come under `details`; the top level is a fallback.
 */
export function cancelRefundError(data: unknown): CancelRefundError | null {
  if (!isRecord(data)) return null
  const code = typeof data.error === 'string' ? data.error : typeof data.code === 'string' ? data.code : null
  const entry = code ? REFUND_ERRORS[code] : undefined
  if (!code || !entry) return null
  const details = { ...data, ...(isRecord(data.details) ? data.details : {}) }
  return { code, field: entry.field, message: entry.message(details) }
}

/**
 * Doc 74 «Diferencias (T3)» #4: `refundDestination` is validated before anything else; a missing or
 * bad holder (or an unknown member) is a validation 400 without an own code. Read from the
 * validation-pipe paths so it lands on the destination in Spanish; `null` for anything else.
 */
export function cancelDestinationValidationError(err: unknown): CancelRefundError | null {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status !== 400) return null
  const paths = Object.keys(envelope.fieldErrors).filter((path) => path.startsWith('refundDestination'))
  if (paths.length === 0) return null
  if (paths.some((path) => path.endsWith('clabe'))) {
    return { code: 'VALIDATION', field: 'clabe', message: 'La CLABE no es válida; revisa los 18 dígitos.' }
  }
  const holder = paths.some((path) => path.endsWith('holderName'))
  return {
    code: 'VALIDATION',
    field: 'destination',
    message: holder ? 'Escribe el nombre del titular (2 a 120 caracteres).' : 'Revisa el destino del reembolso e intenta de nuevo.',
  }
}

// ─── Summary ──────────────────────────────────────────────────────────────────

/** «Transferencia · •••• 7891 · BBVA MEXICO · Juan Pérez López», «Saldo a favor» or «Pagar en mostrador». */
export function cancelRefundDestinationText(destination: SaleRefundDestination | null | undefined): string {
  if (!destination) return 'Pagar en mostrador'
  if (destination.type === 'STORE_CREDIT') return 'Saldo a favor'
  const parts = [
    destination.clabeLast4 ? `•••• ${destination.clabeLast4}` : null,
    destination.bankName?.trim() || null,
    destination.holderName?.trim() || null,
  ].filter((part): part is string => !!part)
  return ['Transferencia', ...parts].join(' · ')
}

/** The refund in «Reembolsos» (`?reembolso=<id>` opens its detail). */
export function refundDetailLink(refundId: string): string {
  return `/pos/reembolsos?reembolso=${encodeURIComponent(refundId)}`
}

/**
 * Handoff 76 §9.7 «Detalle de venta»: the branch of another branch's store-credit part, `null` for this
 * branch's part, any other method, a missing key (older backend) or a malformed value.
 */
export function storeCreditSourceOf(
  payment: { method: string; storeCreditSource?: unknown },
): { tenantId: string; branchName: string } | null {
  if (payment.method.toUpperCase() !== 'STORE_CREDIT') return null
  const source = payment.storeCreditSource as { tenantId?: unknown; branchName?: unknown } | null | undefined
  if (!source || typeof source !== 'object') return null
  if (typeof source.tenantId !== 'string' || !source.tenantId || typeof source.branchName !== 'string') return null
  return { tenantId: source.tenantId, branchName: source.branchName }
}

/**
 * The source of a store-credit part that belongs to ANOTHER branch than `currentTenantId` (S6), `null`
 * for this branch's part, an unknown current branch, or anything `storeCreditSourceOf` rejects. The one
 * rule shared by the sale detail rows and the cancel summary.
 */
export function otherBranchStoreCreditSourceOf(
  payment: { method: string; storeCreditSource?: unknown },
  currentTenantId: string | null | undefined,
): { tenantId: string; branchName: string } | null {
  if (!currentTenantId) return null
  const source = storeCreditSourceOf(payment)
  return source !== null && source.tenantId !== currentTenantId ? source : null
}

/** «Saldo a favor · Sucursal Norte» for another branch's part (a branch gone reads «otra sucursal»). */
export function storeCreditSourceLabel(branchName: string): string {
  return `Saldo a favor · ${branchName.trim() || 'otra sucursal'}`
}

/**
 * Handoff 76 §9.7 (linked-customers L15-L4): whether a sale used another branch's store credit, as its
 * payment rows say (`storeCreditSource`). Without the key (older backend) it is unknown, so the cancel
 * keeps the plain wording and never claims another branch.
 */
export function usedOtherBranchStoreCredit(
  payments: ReadonlyArray<{ method: string; storeCreditSource?: unknown }> | null | undefined,
  currentTenantId: string | null | undefined,
): boolean {
  if (!currentTenantId || !payments) return false
  return payments.some((payment) => otherBranchStoreCreditSourceOf(payment, currentTenantId) !== null)
}
