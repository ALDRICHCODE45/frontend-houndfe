import { formatDecimalMoneyExact } from '@/core/shared/utils/currency.utils'
import type { OrderTotal, PurchaseOrder, TaxBasis } from '../interfaces/purchase-order.types'
import { multiplyDecimals, addDecimals, sumByBasis } from './order-money'
import { quantityWithUnit, unitLabel } from './order-quantities'

export { quantityWithUnit }

export const taxBasisLabels: Record<TaxBasis, string> = { EXCLUDES_TAX: 'sin imp.', INCLUDES_TAX: 'con imp.' }

/** A unit cost as captured (2 to 4 decimals), so quantity × cost adds up on screen: "$28.3333", "$70.50". */
export function unitCostText(amount: string | null | undefined, currency?: string | null): string {
  return amount ? formatDecimalMoneyExact(amount, currency ?? undefined) : '—'
}

const isZero = (value: string | null | undefined) => !value || /^0+(\.0+)?$/.test(value)
/** Handoff 69 §2: «Recibido 4 · Pendiente 6 · Cerrado 2» from the server decimals, as they come; null before receiving exists. */
export function receivingProgress(line: Pick<PurchaseOrder['lines'][number], 'receivedQuantity' | 'pendingQuantity' | 'closedQuantity'>): string | null {
  if (line.receivedQuantity == null && line.pendingQuantity == null) return null
  // N13: nothing arrived and nothing is pending: the whole line was closed.
  if (isZero(line.receivedQuantity) && isZero(line.pendingQuantity) && !isZero(line.closedQuantity)) return `Cerrado sin recibir ${line.closedQuantity}`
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
      // «48 unidades»: the quantity with its unit word, singular or plural (design system 17).
      quantityText: quantityWithUnit(line.orderedQuantity, display?.unit ?? cost?.unit),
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
const hasPending = (value: string | null | undefined) => Boolean(value) && !isZero(value)
export interface ShortfallLine { lineId: string; name: string; quantity: string; amount: OrderTotal | null }
/**
 * Report 7.5: what «Cerrar con faltante» cancels: every line still pending (or only `lineIds`, when the person
 * chose some), with its pending quantity and its approximate amount (pending × informed unit cost, exact decimals).
 * The totals follow the order total: one per tax basis, never mixed; `missing` counts lines without a cost.
 */
export function closeShortfallOf(order: PurchaseOrder, lineIds: readonly string[] | null): { lines: ShortfallLine[]; units: string; totals: OrderTotal[]; missing: number } {
  const chosen = lineIds ? new Set(lineIds) : null
  const pending = order.lines.filter(line => hasPending(line.pendingQuantity) && (!chosen || chosen.has(line.lineId)))
  const lines = pending.map((line): ShortfallLine => {
    const display = order.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
    const cost = line.informedUnitCost
    const quantity = line.pendingQuantity!
    return {
      lineId: line.lineId,
      name: [display?.productName || 'Sin producto', display?.variantName].filter(Boolean).join(' · '),
      quantity: quantityWithUnit(quantity, display?.unit ?? cost?.unit),
      amount: cost?.amount && cost.taxBasis ? { amount: multiplyDecimals(quantity, cost.amount), currency: 'MXN', taxBasis: cost.taxBasis } : null,
    }
  })
  const units = pending.length ? addDecimals(pending.map(line => line.pendingQuantity!)) : '0'
  return { lines, units, ...sumByBasis(lines.map(line => line.amount)) }
}
export function locationLabel(order: PurchaseOrder): string {
  const { tenantName, detail } = order.locationSnapshot
  return detail ? `${tenantName} · ${detail}` : tenantName
}
