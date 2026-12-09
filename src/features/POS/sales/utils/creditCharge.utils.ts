/**
 * customer-credit T1 (handoff 72 §5–§6, §10): the credit outcomes of `POST /sales/drafts/:id/charge`.
 *
 * - `422 CREDIT_DISABLED / CREDIT_LIMIT_EXCEEDED / CREDIT_OVERDUE`: nothing was charged. With
 *   `pinOverrideAllowed` a manager may authorize (the charge is re-sent with `creditApproval`);
 *   without it the branch does not allow the sale. `CREDIT_DISABLED` never offers a PIN.
 * - `201` with `creditWarning` (WARN policy) or `dueDateWarning` (a due day past the credit term).
 * - `409 CONCURRENT_UPDATE_CONFLICT`: nothing saved; retry with a NEW Idempotency-Key.
 * Copy follows the handoff's suggested texts.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CreditWarning, DueDateWarning } from '../interfaces/sale.types'

export type CreditRefusalCode = 'CREDIT_DISABLED' | 'CREDIT_LIMIT_EXCEEDED' | 'CREDIT_OVERDUE'
export type CreditReason = 'OVER_LIMIT' | 'OVERDUE'

export interface CreditRefusal {
  code: CreditRefusalCode
  reasons: CreditReason[]
  limitCents: number | null
  openDebtCents: number
  requestedCents: number
  overdueDebtCents: number
  availableCents: number | null
  pinOverrideAllowed: boolean
}

const CODES: readonly CreditRefusalCode[] = ['CREDIT_DISABLED', 'CREDIT_LIMIT_EXCEEDED', 'CREDIT_OVERDUE']

function responseOf(error: unknown): { status: number; data: Record<string, unknown> } | null {
  const response = (error as { response?: { status?: unknown; data?: unknown } } | null)?.response
  if (!response || typeof response.status !== 'number' || !response.data || typeof response.data !== 'object') return null
  return { status: response.status, data: response.data as Record<string, unknown> }
}

const cents = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

export function readCreditChargeError(error: unknown): CreditRefusal | null {
  const response = responseOf(error)
  if (!response || response.status !== 422) return null
  const code = response.data.error
  if (typeof code !== 'string' || !(CODES as readonly string[]).includes(code)) return null
  const data = response.data
  const listed = Array.isArray(data.reasons)
    ? data.reasons.filter((reason): reason is CreditReason => reason === 'OVER_LIMIT' || reason === 'OVERDUE')
    : []
  const fallback: CreditReason[] = code === 'CREDIT_OVERDUE' ? ['OVERDUE'] : code === 'CREDIT_LIMIT_EXCEEDED' ? ['OVER_LIMIT'] : []
  return {
    code: code as CreditRefusalCode,
    reasons: listed.length > 0 ? listed : fallback,
    limitCents: cents(data.limitCents),
    openDebtCents: cents(data.openDebtCents) ?? 0,
    requestedCents: cents(data.requestedCents) ?? 0,
    overdueDebtCents: cents(data.overdueDebtCents) ?? 0,
    availableCents: cents(data.availableCents),
    // Handoff 72 §5 step 1: a customer without credit is never authorized with a PIN.
    pinOverrideAllowed: code !== 'CREDIT_DISABLED' && data.pinOverrideAllowed === true,
  }
}

function overLimitPart(refusal: CreditRefusal): string {
  return `disponible ${formatCentsMXN(refusal.availableCents ?? 0)}, esta venta ${formatCentsMXN(refusal.requestedCents)}`
}

function reasonSentence(refusal: CreditRefusal): string {
  const overLimit = refusal.reasons.includes('OVER_LIMIT')
  const overdue = refusal.reasons.includes('OVERDUE')
  const overdueAmount = formatCentsMXN(refusal.overdueDebtCents)
  if (overLimit && overdue) {
    return `El cliente supera su límite de crédito (${overLimitPart(refusal)}) y tiene deuda vencida (${overdueAmount}).`
  }
  if (overdue) return `El cliente tiene deuda vencida (${overdueAmount}).`
  return `El cliente supera su límite de crédito (${overLimitPart(refusal)}).`
}

/**
 * The manager dialog summary (handoff 72 §5.2). Live audit L3: one sentence of figures; the dialog's
 * title and button already say it is authorized with a manager PIN.
 */
export function creditApprovalSummary(refusal: CreditRefusal): string {
  const overLimit = refusal.reasons.includes('OVER_LIMIT')
  const overdue = refusal.reasons.includes('OVERDUE')
  if (overLimit && !overdue) return `El cliente supera su límite de crédito: ${overLimitPart(refusal)}.`
  if (overdue && !overLimit) return `El cliente tiene deuda vencida: ${formatCentsMXN(refusal.overdueDebtCents)}.`
  return reasonSentence(refusal)
}

/** A refusal without PIN (handoff 72 §5.3): say why and what the cashier can do. */
export function creditRefusalMessage(refusal: CreditRefusal): string {
  if (refusal.code === 'CREDIT_DISABLED') {
    return 'Este cliente no tiene crédito: solo puede llevarse la venta pagada completa.'
  }
  if (refusal.reasons.includes('OVERDUE')) {
    return `${reasonSentence(refusal)} La sucursal no permite dejarle más deuda: cobra completo.`
  }
  return `${reasonSentence(refusal)} La sucursal no permite la venta: cobra más para dejar menos deuda, o cobra completo.`
}

/** Shown after a manager authorized it. */
export const CREDIT_APPROVED_MESSAGE = 'Venta a crédito autorizada. Se guardó quién la autorizó.'

/** Handoff 72 §5.1: «Venta registrada. El cliente superó su límite de crédito ($30.00): debe $35.00». */
export function creditWarningMessage(warning: CreditWarning): string {
  const reasons = warning.reasons?.length ? warning.reasons : [warning.reason]
  const overLimit = reasons.includes('OVER_LIMIT') && warning.limitCents !== null
  const overdue = reasons.includes('OVERDUE')
  const owes = formatCentsMXN(warning.openDebtCents + warning.requestedCents)
  const overdueText = `deuda vencida (${formatCentsMXN(warning.overdueDebtCents)})`
  if (overLimit) {
    const base = `Venta registrada. El cliente superó su límite de crédito (${formatCentsMXN(warning.limitCents ?? 0)}): debe ${owes}`
    return overdue ? `${base}. Además tiene ${overdueText}` : base
  }
  return `Venta registrada. El cliente tiene ${overdueText}`
}

/** Handoff 72 §6: «La fecha elegida pasa el plazo de crédito del cliente (10 días)». */
export function dueDateWarningMessage(warning: DueDateWarning): string {
  return `La fecha elegida pasa el plazo de crédito del cliente (${warning.creditDays} ${warning.creditDays === 1 ? 'día' : 'días'})`
}

export function isConcurrentUpdateConflict(error: unknown): boolean {
  const response = responseOf(error)
  return response?.status === 409 && response.data.error === 'CONCURRENT_UPDATE_CONFLICT'
}

/** Handoff 72 §10: nothing was saved; the next attempt goes with a new Idempotency-Key. */
export const CONCURRENT_UPDATE_CONFLICT_MESSAGE =
  'Otra operación cambió a este cliente al mismo tiempo. No se cobró nada: vuelve a confirmar el cobro.'
