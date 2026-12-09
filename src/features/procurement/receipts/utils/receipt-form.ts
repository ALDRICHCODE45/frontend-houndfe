import type { OrderPickerProduct } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import type { PurchaseOrder, TaxBasis } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { isValidOrderAmount } from '@/features/procurement/purchase-orders/utils/order-quantities'
import { bulkScaleOf, kgTextToBaseUnits, parseBulkQuantity, quantityText, scaledQuantityText, type BulkScale } from '@/features/POS/products/utils/bulk'
import type { CostPolicy, CreateReceiptInput, PaymentInputStatus, ReceiptLineInput, ReceivingSettings } from '../interfaces/goods-receipt.types'

export const RECEIPT_FORM_ID = 'goods-receipt-form'
export interface LotBuffer { key: string; lotNumber: string; expirationDate: string; manufactureDate: string; quantity: string }
// `lotsMode` comes from useLotsAndExpirations: 'unknown' when the server did not say, and then the person may opt in.
export interface ReceiptLineBuffer {
  key: string
  orderLineId: string | null
  productId: string | null
  variantId: string | null
  name: string
  variantName: string | null
  unit: string | null
  hasVariants: boolean | null
  lotsMode: 'required' | 'none' | 'unknown'
  captureLots: boolean
  // Handoff 73 §10.1: a bulk product is received in kg / l (typed with up to 3 decimals, sent as kg). Its ordered,
  // received and pending quantities below are then in base units (grams); null or absent = whole units, as always.
  bulk?: BulkScale | null
  // Only lines of the order have them; null for products outside the order. `receivedQuantity` is what active
  // receipts already brought for the line (the tolerance counts it, L2.5).
  orderedQuantity: number | null
  receivedQuantity: number | null
  pendingQuantity: number | null
  quantity: string
  amount: string
  taxBasis: TaxBasis | ''
  costPolicy: CostPolicy | ''
  overReceiptNote: string
  lots: LotBuffer[]
}
export interface ReceiptBuffer {
  orderId: string | null
  supplierId: string | null
  supplierInvoiceNumber: string
  // datetime-local value (local wall time), sent as an ISO instant; empty lets the server stamp the time (§3.1).
  receivedAt: string
  note: string
  costPolicy: CostPolicy | ''
  paymentStatus: PaymentInputStatus | ''
  dueDate: string
  lines: ReceiptLineBuffer[]
  // Order lines that cannot be received yet (decimal pending quantity of a product not sold in bulk,
  // RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED).
  skipped: Array<{ name: string; pending: string }>
}
/** Whether a product of the order is sold in bulk (read before the form opens); null = whole units. */
export type BulkLookup = (productId: string) => BulkScale | null
const noBulk: BulkLookup = () => null
export type OverReceiptSettings = Pick<ReceivingSettings, 'overReceiptPolicy' | 'overReceiptTolerancePercent'>
export interface ReceiptIssue { path: string; message: string }

const INTEGER = /^[1-9][0-9]{0,8}$/
/** A positive integer typed as plain digits, or null. */
export function integerQuantity(value: string): number | null {
  return INTEGER.test(value) ? Number(value) : null
}
// Server quantities are canonical decimal strings ("5", "5.000"): integral ones are receivable.
function wholeOf(value: string | null | undefined): number | null {
  if (!value || !/^\d+(\.0+)?$/.test(value)) return null
  return Number(value.split('.')[0])
}
type QuantityLine = Pick<ReceiptLineBuffer, 'quantity'> & { bulk?: BulkScale | null }
/**
 * The quantity of a line as a whole number: pieces, or base units (grams) on a bulk line, where the text is kg with
 * up to 3 decimals. Null while it is not a valid amount above 0.
 */
export function lineQuantity(line: QuantityLine, text: string = line.quantity): number | null {
  if (!line.bulk) return integerQuantity(text)
  const parsed = parseBulkQuantity(text, { unit: line.bulk.unit })
  return parsed.ok ? parsed.base : null
}
/** «1.250 kg» for base units of a bulk line (the shared helper), the plain integer otherwise. */
export function lineAmountText(line: Pick<ReceiptLineBuffer, 'bulk'>, value: number): string {
  return line.bulk ? quantityText({ value, scale: line.bulk.scale, unit: line.bulk.unit }) : String(value)
}
/** What goes in the quantity field for an amount: «1.250» (kg) on a bulk line, «6» otherwise. */
export function lineInputText(line: Pick<ReceiptLineBuffer, 'bulk'>, value: number): string {
  return line.bulk ? scaledQuantityText(value, line.bulk.scale, null) : String(value)
}
/** The canonical decimal of a valid quantity («1.250», «6»), as the wire and the subtotal estimate take it; else null. */
export function lineDecimalText(line: QuantityLine, text: string = line.quantity): string | null {
  if (!line.bulk) return integerQuantity(text) === null ? null : String(Number(text))
  const parsed = parseBulkQuantity(text, { unit: line.bulk.unit })
  return parsed.ok ? parsed.text : null
}
/** The quantity of a body: kg (1.25) on a bulk line — never grams — and the integer on every other line. */
const wireQuantity = (line: QuantityLine, text: string) => Number(lineDecimalText(line, text) ?? text)
const pad = (value: number) => String(value).padStart(2, '0')
export function localDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
export const emptyLot = (quantity = ''): LotBuffer => ({ key: crypto.randomUUID(), lotNumber: '', expirationDate: '', manufactureDate: '', quantity })
const lotsModeOf = (flag: boolean | undefined): ReceiptLineBuffer['lotsMode'] => flag === true ? 'required' : flag === false ? 'none' : 'unknown'

/**
 * One order line as a receipt line, or null when it cannot be received yet (no product, or a decimal quantity of a
 * product not sold in bulk: RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED). A bulk line (§10.1: the order keeps kg) counts in
 * grams. The quantity starts at what is pending; a fully received line starts empty.
 */
export function orderLineOf(order: PurchaseOrder, lineId: string, bulkOf: BulkLookup = noBulk): ReceiptLineBuffer | null {
  const line = order.lines.find(item => item.lineId === lineId)
  if (!line?.productId) return null
  // §9.13: the line says it (read live from the product); the lookup is only for an older answer without it.
  const bulk = typeof line.soldInBulk === 'boolean' ? bulkScaleOf(line) : bulkOf(line.productId)
  const read = (value: string | null | undefined) => bulk ? kgTextToBaseUnits(value ?? '') : wholeOf(value)
  const pending = read(line.pendingQuantity ?? '0')
  const ordered = read(line.orderedQuantity)
  if (pending === null || ordered === null) return null
  const display = order.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
  const cost = line.informedUnitCost
  return {
    key: crypto.randomUUID(), orderLineId: line.lineId, productId: line.productId, variantId: line.variantId,
    name: display?.productName ?? '', variantName: display?.variantName ?? null, unit: display?.unit ?? null, hasVariants: null,
    // L2.1: the order line says whether the product takes lots.
    lotsMode: lotsModeOf(line.useLotsAndExpirations), captureLots: false, bulk,
    orderedQuantity: ordered, receivedQuantity: read(line.receivedQuantity ?? '0') ?? 0, pendingQuantity: pending,
    quantity: pending > 0 ? (bulk ? scaledQuantityText(pending, bulk.scale, null) : String(pending)) : '',
    amount: cost?.amount ?? '', taxBasis: cost?.taxBasis ?? '', costPolicy: '', overReceiptNote: '', lots: [],
  }
}

/** Handoff 69 §8: a receipt of an order starts from its pending lines, with the order's cost; a direct purchase starts empty. */
export function createReceiptBuffer(order: PurchaseOrder | null, now: Date | null = null, bulkOf: BulkLookup = noBulk): ReceiptBuffer {
  const lines: ReceiptLineBuffer[] = []
  const skipped: ReceiptBuffer['skipped'] = []
  for (const line of order?.lines ?? []) {
    const pending = line.pendingQuantity ?? null
    if (!line.productId || !pending || /^0+(\.0+)?$/.test(pending)) continue
    const receivable = orderLineOf(order!, line.lineId, bulkOf)
    if (receivable) lines.push(receivable)
    else skipped.push({ name: order!.lineDisplaySnapshots.find(item => item.lineId === line.lineId)?.productName || 'Sin nombre', pending })
  }
  return {
    orderId: order?.id ?? null, supplierId: order?.supplierId ?? null, supplierInvoiceNumber: '', receivedAt: now ? localDateTime(now) : '', note: '',
    costPolicy: '', paymentStatus: '', dueDate: '', lines, skipped,
  }
}

/** A product picked outside the order (or any line of a direct purchase). */
export function outsideLine(product: OrderPickerProduct | null): ReceiptLineBuffer {
  return {
    key: crypto.randomUUID(), orderLineId: null, productId: product?.id ?? null, variantId: null, name: product?.name ?? '', variantName: null,
    unit: product?.unit ?? null, hasVariants: product?.hasVariants ?? null, lotsMode: lotsModeOf(product?.useLotsAndExpirations), captureLots: false,
    bulk: product ? bulkScaleOf(product) : null,
    orderedQuantity: null, receivedQuantity: null, pendingQuantity: null, quantity: '', amount: '', taxBasis: '', costPolicy: '', overReceiptNote: '', lots: [],
  }
}

/** Variants have no lots yet (§3.1); a product without lots never sends them. */
export function lotsEnabled(line: ReceiptLineBuffer): boolean {
  if (line.variantId) return false
  return line.lotsMode === 'required' || (line.lotsMode === 'unknown' && line.captureLots)
}

export type OverReceipt =
  | { kind: 'none' | 'blocked' | 'note' | 'unknown'; excess: number }
  | { kind: 'tolerance' | 'exceeded'; excess: number; allowed: number }
/**
 * §3.4: receiving more than the pending quantity of an order line. BLOCK is refused; ALLOW_WITH_NOTE asks for the
 * note; ALLOW_WITH_TOLERANCE allows the line's total received across active receipts up to ordered × (1 + % / 100)
 * (L2.5), and `allowed` is how much this receipt may still bring. Without the settings the note is offered, not required.
 */
export function overReceiptOf(line: ReceiptLineBuffer, settings: OverReceiptSettings | null): OverReceipt {
  const quantity = lineQuantity(line)
  if (line.orderLineId === null || line.pendingQuantity === null || quantity === null || quantity <= line.pendingQuantity) return { kind: 'none', excess: 0 }
  const excess = quantity - line.pendingQuantity
  if (!settings) return { kind: 'unknown', excess }
  if (settings.overReceiptPolicy === 'BLOCK') return { kind: 'blocked', excess }
  if (settings.overReceiptPolicy === 'ALLOW_WITH_NOTE') return { kind: 'note', excess }
  // Integer math in hundredths: total × 100 ≤ ordered × (100 + %).
  const percent = settings.overReceiptTolerancePercent ?? 0
  const ceiling = Math.floor(((line.orderedQuantity ?? 0) * (100 + percent)) / 100)
  const allowed = Math.max(0, ceiling - (line.receivedQuantity ?? 0))
  return { kind: quantity <= allowed ? 'tolerance' : 'exceeded', excess, allowed }
}

export function receiptErrors(buffer: ReceiptBuffer, settings: OverReceiptSettings | null): ReceiptIssue[] {
  const issues: ReceiptIssue[] = []
  const add = (path: string, message: string) => issues.push({ path, message })
  if (!buffer.supplierId) add('/supplierId', 'Elige el proveedor.')
  if (buffer.receivedAt && Number.isNaN(new Date(buffer.receivedAt).getTime())) add('/receivedAt', 'Escribe una fecha de recepción válida o déjala vacía.')
  if (!buffer.paymentStatus) add('/payment/status', 'Indica si la compra está pagada o por pagar.')
  if ([...buffer.note].length > 2000) add('/note', 'La nota admite hasta 2000 caracteres.')
  if (!buffer.lines.length) add('/lines', 'Agrega al menos un producto.')
  buffer.lines.forEach((line, index) => {
    const at = `/lines/${index}`
    if (!line.productId) add(`${at}/productId`, 'Elige el producto.')
    if (line.hasVariants === true && !line.variantId) add(`${at}/variantId`, 'Elige la variante.')
    const quantity = lineQuantity(line)
    if (quantity === null) {
      const parsed = line.bulk ? parseBulkQuantity(line.quantity, { unit: line.bulk.unit }) : null
      add(`${at}/quantity`, parsed && !parsed.ok ? parsed.error : 'Escribe una cantidad entera mayor que cero. Por ahora no se reciben decimales.')
    }
    const amount = (value: number) => lineAmountText(line, value)
    const over = overReceiptOf(line, settings)
    if (over.kind === 'blocked') add(`${at}/quantity`, `La sucursal no permite recibir más de lo pendiente (${amount(line.pendingQuantity ?? 0)}).`)
    if (over.kind === 'exceeded') add(`${at}/quantity`, `La tolerancia de la sucursal (${settings?.overReceiptTolerancePercent ?? 0} %) permite recibir hasta ${amount(over.allowed)} en este renglón.`)
    if (over.kind === 'note' && !line.overReceiptNote.trim()) add(`${at}/overReceiptNote`, `Recibes ${amount(over.excess)} más de lo pendiente: escribe una nota que lo explique.`)
    if (!line.amount) add(`${at}/unitCost/amount`, 'Indica el costo unitario.')
    else if (!isValidOrderAmount(line.amount)) add(`${at}/unitCost/amount`, 'Escribe el importe sin comas; usa punto para los decimales (hasta cuatro).')
    if (!line.taxBasis) add(`${at}/unitCost/taxBasis`, 'Indica si el costo incluye impuestos.')
    if (!lotsEnabled(line)) return
    if (!line.lots.length) { add(`${at}/lots`, 'Este producto maneja lotes y caducidades: agrega al menos un lote.'); return }
    const seen = new Set<string>()
    let sum = 0
    line.lots.forEach((lot, n) => {
      const lotAt = `${at}/lots/${n}`
      const number = lot.lotNumber.trim()
      if (!number) add(`${lotAt}/lotNumber`, 'Escribe el número de lote.')
      else if (seen.has(number.toLowerCase())) add(`${lotAt}/lotNumber`, 'Este número de lote ya está en el renglón.')
      seen.add(number.toLowerCase())
      if (!lot.expirationDate) add(`${lotAt}/expirationDate`, 'Indica la fecha de caducidad del lote.')
      if (lot.manufactureDate && lot.expirationDate && lot.manufactureDate > lot.expirationDate) add(`${lotAt}/manufactureDate`, 'La fabricación no puede ser posterior a la caducidad.')
      const lotQuantity = lineQuantity(line, lot.quantity)
      if (lotQuantity === null) add(`${lotAt}/quantity`, line.bulk ? `Escribe los ${line.bulk.unit} del lote, mayor que 0 y con hasta 3 decimales.` : 'Escribe una cantidad entera mayor que cero.')
      else sum += lotQuantity
    })
    if (quantity !== null && line.lots.every(lot => lineQuantity(line, lot.quantity) !== null) && sum !== quantity) add(`${at}/lots`, `Los lotes suman ${amount(sum)} y recibiste ${amount(quantity)}. Deben ser iguales.`)
  })
  return issues
}

/** The closed body of §3.1; call only when receiptErrors() is empty. */
export function serializeReceipt(buffer: ReceiptBuffer): CreateReceiptInput {
  const body: CreateReceiptInput = {
    orderId: buffer.orderId, supplierId: buffer.supplierId!, payment: { status: buffer.paymentStatus as PaymentInputStatus }, lines: [],
  }
  if (buffer.receivedAt) body.receivedAt = new Date(buffer.receivedAt).toISOString()
  const invoice = buffer.supplierInvoiceNumber.trim()
  if (invoice) body.supplierInvoiceNumber = invoice
  const note = buffer.note.trim()
  if (note) body.note = note
  if (buffer.costPolicy) body.costPolicy = buffer.costPolicy
  if (buffer.paymentStatus === 'OWED' && buffer.dueDate) body.payment.dueDate = buffer.dueDate
  body.lines = buffer.lines.map(line => {
    const out: ReceiptLineInput = {
      orderLineId: line.orderLineId, productId: line.productId!, variantId: line.variantId, quantity: wireQuantity(line, line.quantity),
      unitCost: { amount: line.amount, taxBasis: line.taxBasis as TaxBasis },
    }
    if (line.costPolicy) out.costPolicy = line.costPolicy
    const note = line.overReceiptNote.trim()
    // The note only explains an over-receipt; a leftover note on a line back within the pending quantity is dropped.
    if (note && line.pendingQuantity !== null && line.orderLineId !== null && (lineQuantity(line) ?? 0) > line.pendingQuantity) out.overReceiptNote = note
    if (lotsEnabled(line)) out.lots = line.lots.map(lot => ({
      lotNumber: lot.lotNumber.trim(), expirationDate: lot.expirationDate,
      ...(lot.manufactureDate ? { manufactureDate: lot.manufactureDate } : {}), quantity: wireQuantity(line, lot.quantity),
    }))
    return out
  })
  return body
}
