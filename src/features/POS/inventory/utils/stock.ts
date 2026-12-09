import { readStock, type StockFacts, type StockReading } from '@/features/POS/products/utils/stockReading'
import type { AdjustmentDialogTarget, KardexFilterOption, StockSnapshot } from '../interfaces/inventory.types'

export interface BucketRow {
  kind: 'untracked' | 'lot' | 'variant'
  /** Handoff 70 §6: «5 · 2 apartados» for a variant with reserved units; null otherwise. */
  reading?: StockReading | null
  // The product id is never needed: the untracked bucket is the product itself.
  id?: string
  label: string
  quantity: number
  /** Handoff 73 §5: «7.000 kg» on a bulk product (shown instead of the gram integer). */
  display?: string
  version: number
  expired: boolean
  expiration: string | null
}

/** Handoff 73 §5: the display text of a bulk bucket, or nothing for a normal product. */
function displayOf(stock: StockSnapshot, text: string | undefined): { display?: string } {
  const unit = stock.product.displayUnit
  return stock.product.soldInBulk && unit && text ? { display: `${text} ${unit}` } : {}
}

/** «12.400 kg» for a bulk product total, or null to keep the integer. */
export function productTotalDisplay(stock: StockSnapshot): string | null {
  return displayOf(stock, stock.product.quantityDisplay).display ?? null
}
export function productSellableDisplay(stock: StockSnapshot): string | null {
  return displayOf(stock, stock.product.sellableDisplay).display ?? null
}

function bulkOf(stock: StockSnapshot, text: string | undefined): Pick<AdjustmentDialogTarget, 'bulk'> {
  const unit = stock.product.displayUnit
  if (!stock.product.soldInBulk || !unit) return {}
  return { bulk: { baseUnit: unit === 'l' ? 'ml' : 'g', displayUnit: unit, ...(text ? { quantityDisplay: text } : {}) } }
}

// Calendar date to short Spanish text. The parts are used as they are, so no
// time zone can move the day.
export function formatExpirationDate(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return '—'
  const [, year, month, day] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (date.getUTCDate() !== Number(day)) return '—'
  const text = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
  return text.replace(/\./g, '').replace(/ de /g, ' ')
}

/** What the buckets of a product are: its presentations, its lots, or (neither) the product itself. */
export function bucketKind(stock: StockSnapshot): 'variant' | 'lot' | 'product' {
  if (stock.variants.length) return 'variant'
  return stock.lots.length ? 'lot' : 'product'
}

/** «Sin lote» only means something next to lots; a plain product's one bucket is the product itself (PRODUCTOS-10). */
export function untrackedLabel(stock: StockSnapshot) {
  return bucketKind(stock) === 'product' ? stock.product.name : 'Sin lote'
}

/** Handoff 73 §5: the scale, unit and texts a bulk reading needs (nothing for a normal product). */
function bulkFacts(
  stock: StockSnapshot,
  texts: { available?: string; onHand?: string; reserved?: string },
): StockFacts {
  const { soldInBulk, quantityScale, displayUnit } = stock.product
  if (!soldInBulk || !displayUnit || !quantityScale || quantityScale <= 1) return {}
  return {
    quantityScale,
    displayUnit,
    availableToSellDisplay: texts.available ?? null,
    stockOnHandDisplay: texts.onHand ?? null,
    reservedTotalDisplay: texts.reserved ?? null,
  }
}

// Added only when something is reserved, so rows without it keep their exact shape.
function readingOf(quantity: number, facts: StockFacts, bulk: StockFacts = {}): { reading?: StockReading } {
  const reading = readStock(quantity, { stockOnHand: facts.stockOnHand, reserved: facts.reserved ?? null, ...bulk })
  return reading ? { reading } : {}
}

/** Handoff 70 §6 + 73 §5: the product reading of the panel header (kg texts on a bulk product). */
export function productStockReading(stock: StockSnapshot): StockReading | null {
  const product = stock.product
  return readingOf(product.quantity, product, bulkFacts(stock, {
    available: product.quantityDisplay, onHand: product.stockOnHandDisplay, reserved: product.reservedTotalDisplay,
  })).reading ?? null
}

// The server sends lots in FEFO order (expiration, then id): keep it.
export function bucketRows(stock: StockSnapshot): BucketRow[] {
  if (!stock.product.useStock) return []
  if (stock.variants.length) {
    return stock.variants.map(variant => ({
      kind: 'variant', id: variant.id, label: variant.label, quantity: variant.quantity, version: variant.version,
      expired: false, expiration: null, ...readingOf(variant.quantity, variant, bulkFacts(stock, {
        available: variant.quantityDisplay, onHand: variant.stockOnHandDisplay, reserved: variant.reservedTotalDisplay,
      })), ...displayOf(stock, variant.quantityDisplay),
    }))
  }
  return [
    {
      kind: 'untracked', label: untrackedLabel(stock), quantity: stock.product.untracked.quantity,
      version: stock.product.untracked.version, expired: false, expiration: null,
      ...displayOf(stock, stock.product.untracked.quantityDisplay),
      // A plain product's one bucket is the product: its reading is the product's.
      ...(stock.lots.length === 0
        ? readingOf(stock.product.untracked.quantity, stock.product, bulkFacts(stock, {
            available: stock.product.untracked.quantityDisplay,
            onHand: stock.product.stockOnHandDisplay,
            reserved: stock.product.reservedTotalDisplay,
          }))
        : {}),
    },
    ...stock.lots.map((lot): BucketRow => ({
      kind: 'lot', id: lot.id, label: `Lote ${lot.lotNumber}`, quantity: lot.quantity, version: lot.version,
      expired: lot.expired, expiration: formatExpirationDate(lot.expirationDate), ...displayOf(stock, lot.quantityDisplay),
    })),
  ]
}

// Always read from the current snapshot, so a reload hands the open dialog the
// new quantity and version.
// Handoff 70 §6: a physical count is measured against the physical figure. The reserved units are
// known per variant and per product, never per lot: a product with lots only gets a warning.
const reservedUnits = (reserved: { total: number } | undefined) => (reserved && reserved.total > 0 ? reserved.total : 0)
const withReserved = (units: number) => (units > 0 ? { reserved: units } : {})
const withUnattributed = (units: number) => (units > 0 ? { unattributedReserved: units } : {})

export function adjustmentTargetFor(stock: StockSnapshot, row: BucketRow): AdjustmentDialogTarget | null {
  const base = { productId: stock.product.id, productName: stock.product.name }
  const productReserved = reservedUnits(stock.product.reserved)
  const plain = stock.lots.length === 0
  if (row.kind === 'untracked') {
    const { quantity, version } = stock.product.untracked
    return {
      ...base, bucketLabel: row.label, quantity, version, ...bulkOf(stock, stock.product.untracked.quantityDisplay),
      ...(plain ? withReserved(productReserved) : withUnattributed(productReserved)),
    }
  }
  if (row.kind === 'lot') {
    const lot = stock.lots.find(item => item.id === row.id)
    if (!lot) return null
    return {
      ...base, lotId: lot.id, bucketLabel: `Lote ${lot.lotNumber}`, quantity: lot.quantity, version: lot.version,
      ...bulkOf(stock, lot.quantityDisplay), ...withUnattributed(productReserved),
    }
  }
  const variant = stock.variants.find(item => item.id === row.id)
  if (!variant) return null
  return {
    ...base, variantId: variant.id, bucketLabel: variant.label, quantity: variant.quantity, version: variant.version,
    ...bulkOf(stock, variant.quantityDisplay), ...withReserved(reservedUnits(variant.reserved)),
  }
}

export function kardexFilters(stock: StockSnapshot): KardexFilterOption[] {
  if (stock.variants.length) return stock.variants.map(variant => ({ kind: 'variant', id: variant.id, label: variant.label }))
  return stock.lots.map(lot => ({ kind: 'lot', id: lot.id, label: `Lote ${lot.lotNumber}` }))
}
