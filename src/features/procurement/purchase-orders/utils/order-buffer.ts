import type { CatalogCost, OrderPickerProduct } from '../api/purchase-order-products.api'
import type { OrderInput, PurchaseOrder, TaxBasis } from '../interfaces/purchase-order.types'
import { isValidOrderAmount, validateOrderQuantity } from './order-quantities'

export interface LineBuffer {
  lineId: string; productId: string | null; variantId: string | null
  name: string; variantName: string | null; unit: string | null; hasVariants: boolean | null
  quantity: string; amount: string; taxBasis: TaxBasis | ''; hasCost: boolean
  // Last saved quantity of this lineId; null for lines not yet persisted.
  persistedQuantity: string | null
  // The catalog's current cost of the picked product/variant (D30), shown as a reference; never sent.
  catalogCost?: CatalogCost | null
}
export interface OrderBuffer { supplierId: string | null; note: string; locationDetail: string; lines: LineBuffer[] }
// A cost is still the proposal while it is empty or equal to the current cost last proposed (D30).
function isProposedCost(line: LineBuffer): boolean {
  const proposed = line.catalogCost
  return !line.amount || (Boolean(proposed) && proposed!.amount === line.amount && proposed!.taxBasis === line.taxBasis)
}
// Changing the product of a line keeps what the person typed (COMPRAS-14): the quantity while it fits the new
// unit, and a typed cost. A cost that was only the old product's proposal is dropped, so the new one proposes its own.
export function replaceLineProduct(product: OrderPickerProduct | null, previous?: LineBuffer): LineBuffer {
  const unit = product?.unit ?? null
  const keepQuantity = Boolean(previous?.quantity) && validateOrderQuantity(previous!.quantity, unit) !== 'invalid'
  const keepCost = Boolean(previous?.amount) && !isProposedCost(previous!)
  return { lineId: crypto.randomUUID(), productId: product?.id ?? null, variantId: null, name: product?.name ?? '', variantName: null,
    unit, hasVariants: product?.hasVariants ?? null, quantity: keepQuantity ? previous!.quantity : '',
    amount: keepCost ? previous!.amount : '', taxBasis: keepCost ? previous!.taxBasis : '',
    hasCost: keepCost ? previous!.hasCost : false, persistedQuantity: null, catalogCost: null }
}
// D30 / COMPRAS-22: the server's current cost fills a cost that is empty or still the proposal; a typed cost
// is never overwritten, but the current cost stays visible as the reference.
export function applyCurrentCost(line: LineBuffer, cost: CatalogCost | null): LineBuffer {
  if (!cost) return line
  return isProposedCost(line) ? { ...line, amount: cost.amount, taxBasis: cost.taxBasis, catalogCost: cost } : { ...line, catalogCost: cost }
}
export function createOrderBuffer(order: PurchaseOrder | null): OrderBuffer {
  return { supplierId: order?.supplierId ?? null, note: order?.note ?? '', locationDetail: order?.location.detail ?? '',
    lines: order?.lines.map(line => {
      const snapshot = order.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
      return { lineId: line.lineId, productId: line.productId, variantId: line.variantId, name: snapshot?.productName ?? '', variantName: snapshot?.variantName ?? null,
        unit: snapshot?.unit ?? null, hasVariants: null, quantity: line.orderedQuantity ?? '', amount: line.informedUnitCost?.amount ?? '',
        taxBasis: line.informedUnitCost?.taxBasis ?? '', hasCost: line.informedUnitCost !== null,
        persistedQuantity: line.orderedQuantity }
    }) ?? [] }
}
export function serializeOrderBuffer(buffer: OrderBuffer): OrderInput {
  return { supplierId: buffer.supplierId, note: buffer.note || null, location: { detail: buffer.locationDetail || null },
    lines: buffer.lines.map(line => ({ lineId: line.lineId, productId: line.productId, variantId: line.variantId, orderedQuantity: line.quantity || null,
      informedUnitCost: line.hasCost || line.amount !== '' || line.taxBasis !== '' ? { amount: line.amount || null, currency: 'MXN', unit: line.unit, taxBasis: line.taxBasis || null } : null })) }
}
export function bufferErrors(buffer: OrderBuffer): Array<{ path: string; message: string }> {
  const errors: Array<{ path: string; message: string }> = []
  if ([...buffer.note].length > 2000) errors.push({ path: '/note', message: 'La nota admite hasta 2000 caracteres.' })
  if ([...buffer.locationDetail].length > 500) errors.push({ path: '/location/detail', message: 'El detalle admite hasta 500 caracteres.' })
  if (buffer.lines.length > 200) errors.push({ path: '/lines', message: 'Puedes guardar hasta 200 renglones.' })
  buffer.lines.forEach((line, index) => {
    // An unchanged saved quantity keeps only the canonical syntax check: if the
    // catalog unit changed since, the server preserves it with a diagnostic.
    const unchanged = line.persistedQuantity !== null && line.quantity === line.persistedQuantity
    if (line.quantity && validateOrderQuantity(line.quantity, unchanged ? null : line.unit) === 'invalid') errors.push({ path: `/lines/${index}/orderedQuantity`, message: 'Escribe una cantidad positiva con el formato de esta unidad; usa punto para los decimales.' })
    if (line.amount && !isValidOrderAmount(line.amount)) errors.push({ path: `/lines/${index}/informedUnitCost/amount`, message: 'Escribe el importe sin comas; usa punto para los decimales (hasta cuatro).' })
  })
  return errors
}
