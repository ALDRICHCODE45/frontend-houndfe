import type { SaleDetailPayment } from '../interfaces/sale.types'

export interface PaymentChargeBreakdown {
  /** What the payment paid of the sale (received minus change). */
  chargedCents: number
  /** What the customer handed over. */
  tenderedCents: number
  changeCents: number
}

/**
 * VENTAS-14: a counter cash payment may carry what the customer handed over ($500.00) instead of
 * what it paid ($321.20). The change comes from the payment (`changeCents`) or, for the single cash
 * payment of the charge, from the sale (`changeDueCents`). Other payments read as before.
 */
export function paymentChargeBreakdown(
  payment: Pick<SaleDetailPayment, 'method' | 'amountCents' | 'tenderedCents' | 'changeCents'>,
  payments: readonly Pick<SaleDetailPayment, 'method'>[],
  saleChangeDueCents = 0,
): PaymentChargeBreakdown {
  const tenderedCents = Math.max(payment.tenderedCents ?? 0, payment.amountCents)
  let changeCents = payment.changeCents > 0 ? payment.changeCents : 0
  const isOnlyCash =
    payment.method === 'CASH' && payments.filter((row) => row.method === 'CASH').length === 1
  if (changeCents === 0 && isOnlyCash && saleChangeDueCents > 0 && payment.amountCents === tenderedCents) {
    changeCents = Math.min(saleChangeDueCents, tenderedCents)
  }
  return { chargedCents: tenderedCents - changeCents, tenderedCents, changeCents }
}
