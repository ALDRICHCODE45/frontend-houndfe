/**
 * storeCredit.ts — the customer's «Saldo a favor» (handoff 74 §7, §8, §11; bot-cancellations-refunds T6).
 *
 * Pure and framework-free, shared by the customer page (balance, adjustments, payouts) and the POS
 * charge (the fixed `store_credit` tender):
 * - `storeCreditBalanceCents` comes on the customer (detail, listing rows, draft and sale customer)
 *   with no extra permission; absent or malformed reads 0 (§7). It never expires: there is no date.
 * - A store-credit tender never gives change: at most `min(saldo, lo que falta)` where «lo que falta»
 *   is the total minus the other NON-cash tenders (cash may still go over and give change) (§8.4).
 * - The server's store-credit refusals (§11 + «Diferencias (T4)»: `STORE_CREDIT_INSUFFICIENT`,
 *   `STORE_CREDIT_EXCEEDS_TOTAL`, `STORE_CREDIT_CUSTOMER_REQUIRED`, `PAYMENT_METHOD_NOT_SUPPORTED`) are
 *   read here once so the charge, «Registrar pago» and «Cobrar todo» say the same thing.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'

export const STORE_CREDIT_LABEL = 'Saldo a favor'

/** §7: a non-negative safe integer of cents, else 0 (absent means 0, never «unknown»). */
export function parseStoreCreditBalance(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

/** The balance of a customer reading (draft, sale or customer page); 0 without customer. */
export function storeCreditBalanceOf(customer: { storeCreditBalanceCents?: unknown } | null | undefined): number {
  return parseStoreCreditBalance(customer?.storeCreditBalanceCents)
}

/** «El saldo a favor disponible es $30.00.» — the wording of §11 for every over-balance case. */
export function storeCreditAvailableMessage(availableCents: number): string {
  return `El saldo a favor disponible es ${formatCentsMXN(availableCents)}.`
}

/** §8.4: the most a store-credit tender may take: the balance and what the non-cash rest leaves. */
export function storeCreditMaxCents(input: {
  balanceCents: number
  totalCents: number
  otherNonCashCents: number
}): number {
  const left = Math.max(0, input.totalCents - Math.max(0, input.otherNonCashCents))
  return Math.max(0, Math.min(parseStoreCreditBalance(input.balanceCents), left))
}

/** The field message of a store-credit amount, `null` when it fits. */
export function storeCreditAmountError(
  amountCents: number | null | undefined,
  limits: { balanceCents: number; maxCents: number },
): string | null {
  const amount = typeof amountCents === 'number' && Number.isFinite(amountCents) ? amountCents : 0
  if (amount > limits.balanceCents) return storeCreditAvailableMessage(limits.balanceCents)
  if (amount > limits.maxCents) return `El saldo a favor no da cambio: usa hasta ${formatCentsMXN(limits.maxCents)}.`
  return null
}

/** A tender as the three payment sheets hold it (charge, «Registrar pago», «Cobrar todo»). */
export interface StoreCreditTenderLike {
  method: string
  amountCents: number | null | undefined
}

/**
 * The cap message of every `store_credit` tender of a sheet (null for the other methods): at most the
 * balance and what the other NON-cash tenders leave of `targetCents` (the total or the debt).
 */
export function storeCreditTenderErrors(
  tenders: readonly StoreCreditTenderLike[],
  limits: { balanceCents: number; targetCents: number },
): (string | null)[] {
  const cents = (value: number | null | undefined) => (typeof value === 'number' && value > 0 ? value : 0)
  return tenders.map((tender, index) => {
    if (tender.method !== STORE_CREDIT_METHOD) return null
    const otherNonCashCents = tenders.reduce(
      (sum, other, current) => (current === index || other.method === 'cash' ? sum : sum + cents(other.amountCents)),
      0,
    )
    const maxCents = storeCreditMaxCents({ balanceCents: limits.balanceCents, totalCents: limits.targetCents, otherNonCashCents })
    return storeCreditAmountError(tender.amountCents, { balanceCents: parseStoreCreditBalance(limits.balanceCents), maxCents })
  })
}

/** The most a NEW store-credit tender may take next to `tenders` (the suggestion of §8.4). */
export function storeCreditSuggestionCents(
  tenders: readonly StoreCreditTenderLike[],
  limits: { balanceCents: number; targetCents: number },
): number {
  const cents = (value: number | null | undefined) => (typeof value === 'number' && value > 0 ? value : 0)
  const paid = tenders.reduce((sum, tender) => sum + cents(tender.amountCents), 0)
  const otherNonCashCents = tenders.reduce((sum, tender) => (tender.method === 'cash' ? sum : sum + cents(tender.amountCents)), 0)
  const pending = Math.max(0, limits.targetCents - paid)
  return Math.min(pending, storeCreditMaxCents({ balanceCents: limits.balanceCents, totalCents: limits.targetCents, otherNonCashCents }))
}

export const STORE_CREDIT_METHOD = 'store_credit'

/**
 * Doc 74 «Diferencias (T4)» 4–5, doc 30 §5.3: a `store_credit` tender with a `paymentMethodId` is
 * refused (422 PAYMENT_METHOD_NOT_SUPPORTED); the wire builders pass every tender through this.
 */
export function withoutStoreCreditCatalogId<T extends { method: string; paymentMethodId?: string }>(tender: T): T {
  if (tender.method !== STORE_CREDIT_METHOD || tender.paymentMethodId === undefined) return tender
  const { paymentMethodId: _dropped, ...rest } = tender
  void _dropped
  return rest as T
}

/** «Se abonaron $898.00 al saldo a favor de Ana López» (doc 74 «Diferencias (T4)» 6–7). */
export function storeCreditCreditedText(amountCents: number, customerName: string | null | undefined): string {
  const who = customerName?.trim() ? `de ${customerName.trim()}` : 'del cliente'
  return `Se abonaron ${formatCentsMXN(amountCents)} al saldo a favor ${who}`
}

export type StoreCreditError =
  | { code: 'STORE_CREDIT_INSUFFICIENT'; availableCents?: number }
  | { code: 'STORE_CREDIT_EXCEEDS_TOTAL'; totalCents?: number }
  | { code: 'STORE_CREDIT_CUSTOMER_REQUIRED' }
  | { code: 'PAYMENT_METHOD_NOT_SUPPORTED' }

function detailCents(data: Record<string, unknown>, key: string): number | undefined {
  const details = data.details && typeof data.details === 'object' ? (data.details as Record<string, unknown>) : {}
  // Handoff 74 L3: details always come under `details`; the top level is a fallback.
  const raw = details[key] ?? data[key]
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined
}

/** The store-credit refusal of a charge, abono, collection, adjustment or payout; `null` otherwise. */
export function readStoreCreditError(error: unknown): StoreCreditError | null {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  if (!data || typeof data !== 'object') return null
  const body = data as Record<string, unknown>
  if (body.error === 'STORE_CREDIT_CUSTOMER_REQUIRED') return { code: 'STORE_CREDIT_CUSTOMER_REQUIRED' }
  if (body.error === 'PAYMENT_METHOD_NOT_SUPPORTED') return { code: 'PAYMENT_METHOD_NOT_SUPPORTED' }
  if (body.error === 'STORE_CREDIT_EXCEEDS_TOTAL') {
    const totalCents = detailCents(body, 'totalCents')
    return totalCents === undefined ? { code: 'STORE_CREDIT_EXCEEDS_TOTAL' } : { code: 'STORE_CREDIT_EXCEEDS_TOTAL', totalCents }
  }
  if (body.error !== 'STORE_CREDIT_INSUFFICIENT') return null
  const availableCents = detailCents(body, 'availableCents')
  return availableCents === undefined
    ? { code: 'STORE_CREDIT_INSUFFICIENT' }
    : { code: 'STORE_CREDIT_INSUFFICIENT', availableCents }
}

export function storeCreditErrorMessage(error: StoreCreditError): string {
  switch (error.code) {
    case 'STORE_CREDIT_CUSTOMER_REQUIRED':
      return 'Para cobrar con saldo a favor, asigna un cliente a la venta.'
    case 'PAYMENT_METHOD_NOT_SUPPORTED':
      return 'Ese método de pago no se acepta aquí. Quítalo e intenta de nuevo.'
    case 'STORE_CREDIT_EXCEEDS_TOTAL':
      return error.totalCents === undefined
        ? 'El saldo a favor no puede pasar del total a cobrar.'
        : `El saldo a favor no puede pasar del total a cobrar (${formatCentsMXN(error.totalCents)}).`
    default:
      return error.availableCents === undefined
        ? 'El saldo a favor ya no alcanza. Revisa el monto e intenta de nuevo.'
        : storeCreditAvailableMessage(error.availableCents)
  }
}
