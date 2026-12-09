import { formatDecimalMoneyExact } from '@/core/shared/utils/currency.utils'
import type { OrderTotal, PurchaseOrder, TaxBasis } from '../interfaces/purchase-order.types'
import { sumByBasis } from './order-money'
import { unitLabel } from './order-quantities'

export const taxBasisLabels: Record<TaxBasis, string> = { EXCLUDES_TAX: 'sin imp.', INCLUDES_TAX: 'con imp.' }

/** A unit cost as captured (2 to 4 decimals), so quantity × cost adds up on screen: "$28.3333", "$70.50". */
export function unitCostText(amount: string | null | undefined, currency?: string | null): string {
  return amount ? formatDecimalMoneyExact(amount, currency ?? undefined) : '—'
}

const isZero = (value: string | null | undefined) => !value || /^0+(\.0+)?$/.test(value)
/** Handoff 69 §2: «Recibido 4 · Pendiente 6 · Cerrado 2» from the server decimals, as they come; null before receiving exists. */
export function receivingProgress(line: Pick<PurchaseOrder['lines'][number], 'receivedQuantity' | 'pendingQuantity' | 'closedQuantity'>): string | null {
  if (line.receivedQuantity == null && line.pendingQuantity == null) return null
  return [`Recibido ${line.receivedQuantity ?? '0'}`, `Pendiente ${line.pendingQuantity ?? '0'}`, isZero(line.closedQuantity) ? '' : `Cerrado ${line.closedQuantity}`].filter(Boolean).join(' · ')
}

// Readable view of the frozen line snapshots; raw wire strings, no recalculation. COMPRAS-03: a cancelled draft
// keeps its server subtotals; a line the server left without one (incomplete when saved) stays without one here too.
export function describeLines(order: PurchaseOrder) {
  return order.lines.map(line => {
    const display = order.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
    const cost = line.informedUnitCost
    return {
      lineId: line.lineId,
      product: display?.productName || 'Sin producto',
      variant: display?.variantName || null,
      quantity: line.orderedQuantity ?? '—',
      unit: unitLabel(display?.unit ?? cost?.unit) ?? '',
      cost,
      subtotal: order.lineSubtotals.find(item => item.lineId === line.lineId)?.subtotal ?? null,
      progress: receivingProgress(line),
    }
  })
}
/** The order total: one exact sum of the line subtotals per tax basis, and how many lines have none. */
export function orderTotalsOf(order: PurchaseOrder): { totals: OrderTotal[]; missing: number } {
  return sumByBasis(describeLines(order).map(line => line.subtotal ? { amount: line.subtotal.amount, taxBasis: line.subtotal.taxBasis } : null))
}
export function locationLabel(order: PurchaseOrder): string {
  const { tenantName, detail } = order.locationSnapshot
  return detail ? `${tenantName} · ${detail}` : tenantName
}
