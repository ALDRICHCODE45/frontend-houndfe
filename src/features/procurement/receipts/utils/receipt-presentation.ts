import type { HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import type { CostPolicy, GoodsReceiptSummary, OverReceiptPolicy, PaymentStatus, ReceiptStatus } from '../interfaces/goods-receipt.types'

// Raw payment words. Screens that show a stored receipt go through receiptPaymentState (receipt-payment-state.ts),
// which also weighs the receipt status (a reversed receipt is never a pending debt).
export const paymentLabels: Record<PaymentStatus, string> = { PAID: 'Pagada', OWED: 'Por pagar', VOID: 'Sin adeudo' }
export const paymentTones = { PAID: 'success', OWED: 'warning', VOID: 'neutral' } as const satisfies Record<PaymentStatus, string>
export const receiptStatusLabels: Record<ReceiptStatus, string> = { ACTIVE: 'Activa', REVERSED: 'Revertida' }
export const receiptStatusTones = { ACTIVE: 'success', REVERSED: 'neutral' } as const satisfies Record<ReceiptStatus, string>

export const costPolicyLabels: Record<CostPolicy, string> = {
  LAST_COST: 'Último costo',
  WEIGHTED_AVERAGE: 'Costo promedio',
  KEEP: 'Conservar el costo actual',
}
// Handoff 69 §4, in words a buyer reads.
export const costPolicyHelp: Record<CostPolicy, string> = {
  LAST_COST: 'El costo del producto pasa a ser el costo de esta compra.',
  WEIGHTED_AVERAGE: 'Promedia el costo actual con el de esta compra según las existencias.',
  KEEP: 'El costo del producto no cambia.',
}
export const overReceiptLabels: Record<OverReceiptPolicy, string> = {
  BLOCK: 'No permitir',
  ALLOW_WITH_NOTE: 'Permitir con una nota',
  ALLOW_WITH_TOLERANCE: 'Permitir hasta una tolerancia',
}
export const overReceiptHelp: Record<OverReceiptPolicy, string> = {
  BLOCK: 'Nunca se recibe más de lo pendiente en la orden.',
  ALLOW_WITH_NOTE: 'Se puede recibir de más si se explica en una nota.',
  ALLOW_WITH_TOLERANCE: 'Se puede recibir de más hasta el porcentaje que indiques.',
}

/** Selector items. `inherit` names the empty choice («usar la de la sucursal / de la recepción»). */
export function costPolicyItems(inherit: string, inheritValue: string): HfComboboxItem[] {
  return [{ label: inherit, value: inheritValue }, ...(Object.keys(costPolicyLabels) as CostPolicy[]).map(value => ({ label: costPolicyLabels[value], value }))]
}
export const paymentItems: HfComboboxItem[] = [{ label: 'Pagada', value: 'PAID' }, { label: 'Por pagar', value: 'OWED' }]

/** A date-only value ("2026-12-24") as «24 dic 2026», without shifting it through a time zone. */
export function formatDay(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return '—'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year!, month! - 1, day!))).replace('.', '')
}
/** «Por pagar · vence 24 dic 2026», for a receipt known to be active (the success panel). */
export function paymentText(payment: GoodsReceiptSummary['payment']): string {
  return payment.status === 'OWED' && payment.dueDate ? `${paymentLabels.OWED} · vence ${formatDay(payment.dueDate)}` : paymentLabels[payment.status]
}
export const receiptSupplierName = (receipt: Pick<GoodsReceiptSummary, 'supplierDisplaySnapshot'>) => receipt.supplierDisplaySnapshot || 'Proveedor'
/** The order a receipt belongs to, or «Compra directa» (orderId null). */
export const receiptOrigin = (receipt: Pick<GoodsReceiptSummary, 'orderId'>) => receipt.orderId ? 'Orden de compra' : 'Compra directa'
