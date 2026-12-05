import { formatDecimalMoneyExact } from '@/core/shared/utils/currency.utils'
import type { OrderTotal, PurchaseOrder, TaxBasis } from '../interfaces/purchase-order.types'
import { lineSubtotalOf, sumByBasis } from './order-money'
import { unitLabel } from './order-quantities'

type Subtotal = PurchaseOrder['lineSubtotals'][number]['subtotal']
export const taxBasisLabels: Record<TaxBasis, string> = { EXCLUDES_TAX: 'sin imp.', INCLUDES_TAX: 'con imp.' }

/** A unit cost as captured (2 to 4 decimals), so quantity × cost adds up on screen: "$28.3333", "$70.50". */
export function unitCostText(amount: string | null | undefined, currency?: string | null): string {
  return amount ? formatDecimalMoneyExact(amount, currency ?? undefined) : '—'
}

// The server answers `subtotal: null` for the lines of a draft it cancelled (COMPRAS-03, backend). Those
// lines are frozen with their quantity and cost, so the last known subtotal is still exact.
function cancelledFallback(order: PurchaseOrder, line: PurchaseOrder['lines'][number]): Subtotal {
  const cost = line.informedUnitCost
  if (order.status !== 'CANCELLED' || !cost?.taxBasis) return null
  const amount = lineSubtotalOf(line.orderedQuantity, cost.amount)
  return amount ? { amount, currency: cost.currency ?? 'MXN', taxBasis: cost.taxBasis } : null
}

// Readable view of the frozen line snapshots; raw wire strings, no recalculation beyond the fallback above.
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
      subtotal: order.lineSubtotals.find(item => item.lineId === line.lineId)?.subtotal ?? cancelledFallback(order, line),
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
