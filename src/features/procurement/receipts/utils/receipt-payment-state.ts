import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { GoodsReceiptSummary } from '../interfaces/goods-receipt.types'
import { formatDay } from './receipt-presentation'

// The one place that turns a receipt's status and payment into words (report 7.1, handoff 69 §3.2/§3.3).
// Rules, kept together so a backend change touches only this file:
// - ACTIVE: «Pagada» or «Por pagar · vence …», as before.
// - REVERSED + VOID: the reversal cancelled the debt (amountCents stays as history) → «Revertida · sin adeudo».
// - REVERSED + OWED: data from before the VOID migration; presented the same, never as a pending debt.
// - REVERSED + PAID + refundDue: the supplier owes the money back → «Revertida · pagada (reclamar reembolso)».
// - REVERSED + PAID without refundDue (an older answer): «Revertida · pagada».
export type ReceiptPaymentKind = 'paid' | 'owed' | 'void' | 'refund' | 'reversed-paid'
export interface ReceiptPaymentState {
  kind: ReceiptPaymentKind
  // The badge text; on a reversed receipt it also says «Revertida», so no second status badge is needed.
  label: string
  tone: 'success' | 'warning' | 'neutral'
  // The «Pago» row of the detail.
  detail: string
  // Only an active OWED receipt is supplier debt.
  owes: boolean
  reversed: boolean
}
type Input = Pick<GoodsReceiptSummary, 'status' | 'payment'> & { refundDue?: boolean }

export function receiptPaymentState(receipt: Input): ReceiptPaymentState {
  const { payment } = receipt
  const amount = formatCentsMXN(payment.amountCents)
  if (receipt.status === 'REVERSED') {
    if (payment.status === 'PAID') {
      return receipt.refundDue === true
        ? { kind: 'refund', label: 'Revertida · pagada (reclamar reembolso)', tone: 'warning', detail: `Pagada ${amount} · reclama el reembolso al proveedor`, owes: false, reversed: true }
        : { kind: 'reversed-paid', label: 'Revertida · pagada', tone: 'neutral', detail: `Pagada ${amount}`, owes: false, reversed: true }
    }
    return { kind: 'void', label: 'Revertida · sin adeudo', tone: 'neutral', detail: 'Sin adeudo (revertida)', owes: false, reversed: true }
  }
  if (payment.status === 'PAID') return { kind: 'paid', label: 'Pagada', tone: 'success', detail: `Pagada ${amount}`, owes: false, reversed: false }
  // A VOID payment on an active receipt is not expected; it still never reads as debt.
  if (payment.status === 'VOID') return { kind: 'void', label: 'Sin adeudo', tone: 'neutral', detail: 'Sin adeudo', owes: false, reversed: false }
  const due = payment.dueDate ? ` · vence ${formatDay(payment.dueDate)}` : ''
  return { kind: 'owed', label: `Por pagar${due}`, tone: 'warning', detail: `Adeudo ${amount}${due}`, owes: true, reversed: false }
}

/** The payment filter of the receipts list (§7: VOID is filterable). */
export const paymentFilterItems = [
  { label: 'Todos', value: 'ALL' }, { label: 'Pagadas', value: 'PAID' }, { label: 'Por pagar', value: 'OWED' }, { label: 'Sin adeudo (revertida)', value: 'VOID' },
]

/**
 * The Total of the receipts totals row (report N8): the active receipts added up, and the reversed ones named, since a
 * reversal is no longer a purchase («2 revertidas, no suman», as Órdenes says «canceladas, no suman»).
 */
export function receiptsTotalText(rows: readonly Pick<GoodsReceiptSummary, 'status' | 'totals'>[]): string {
  const active = rows.filter(row => row.status !== 'REVERSED')
  const reversed = rows.length - active.length
  const lines = active.length ? [formatCentsMXN(active.reduce((sum, row) => sum + row.totals.totalCents, 0))] : []
  if (reversed) lines.push(reversed === 1 ? '1 revertida, no suma' : `${reversed} revertidas, no suman`)
  return lines.join('\n') || formatCentsMXN(0)
}
