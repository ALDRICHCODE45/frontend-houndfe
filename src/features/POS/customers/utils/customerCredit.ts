/**
 * Texts of the customer credit block (handoff 72 §4, customer-credit T1), shared by the customer
 * list, the customer page and the POS. Copy follows the handoff's suggested texts:
 * «Crédito disponible: $50.00 de $100.00 (vence a 15 días)», «Sin límite de crédito», «Sin crédito»
 * and «Deuda vencida: $30.00» (shown in red by the callers). Text always accompanies color.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CustomerCreditBlock } from '../interfaces/customer.types'

export const NO_CREDIT_TEXT = 'Sin crédito'
export const NO_LIMIT_TEXT = 'Sin límite de crédito'

export const daysLabel = (days: number) => `${days} ${days === 1 ? 'día' : 'días'}`

export function creditAvailableText(credit: CustomerCreditBlock): string {
  if (!credit.enabled) return NO_CREDIT_TEXT
  if (credit.limitCents === null) return NO_LIMIT_TEXT
  const available = formatCentsMXN(credit.availableCents ?? 0)
  return `Crédito disponible: ${available} de ${formatCentsMXN(credit.limitCents)} (vence a ${daysLabel(credit.days)})`
}

export function creditOverdueText(credit: CustomerCreditBlock): string | null {
  return credit.overdueDebtCents > 0 ? `Deuda vencida: ${formatCentsMXN(credit.overdueDebtCents)}` : null
}

/** `source` describes the LIMIT only (handoff 72 §12.5): said only when there is a limit to explain. */
export function creditSourceText(credit: CustomerCreditBlock): string | null {
  if (!credit.enabled || credit.limitCents === null) return null
  return credit.source === 'BRANCH' ? '(de la sucursal)' : null
}

/** Live audit L2: over the limit, by how much («Pasó su límite por $89.00»). */
export function creditOverLimitText(credit: CustomerCreditBlock): string | null {
  if (!credit.enabled || credit.limitCents === null) return null
  const over = credit.openDebtCents - credit.limitCents
  return over > 0 ? `Pasó su límite por ${formatCentsMXN(over)}` : null
}

/** «Crédito disponible» column of the customer list; «—» when the block is absent (no access). */
export function creditListingText(credit: CustomerCreditBlock | undefined): string {
  if (!credit) return '—'
  if (!credit.enabled) return NO_CREDIT_TEXT
  if (credit.limitCents === null) return 'Sin límite'
  return formatCentsMXN(credit.availableCents ?? 0)
}

export interface CustomerCreditSummary {
  available: string
  source: string | null
  overdue: string | null
  /** Live audit L2: the debt over the limit, or `null`. */
  overLimit: string | null
  /** A limit that is fully used (nothing more can be owed without the branch policy). */
  exhausted: boolean
}

export function describeCustomerCredit(credit: CustomerCreditBlock): CustomerCreditSummary {
  return {
    available: creditAvailableText(credit),
    source: creditSourceText(credit),
    overdue: creditOverdueText(credit),
    overLimit: creditOverLimitText(credit),
    exhausted: credit.enabled && credit.limitCents !== null && (credit.availableCents ?? 0) <= 0,
  }
}
