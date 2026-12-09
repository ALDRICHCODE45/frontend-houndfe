import type { AppBadgeTone, StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import type { Product, ProductType as ProductTypeAlias } from '../interfaces/product.types'
import { readStock, type StockReading } from './stockReading'

/** Product status → StatusBadge tone: archived-like states are neutral, never red. */
export const productStatusConfig = {
  active: { tone: 'success' as StatusBadgeTone, label: 'Activo' },
  inactive: { tone: 'neutral' as StatusBadgeTone, label: 'Inactivo' },
  out_of_stock: { tone: 'danger' as StatusBadgeTone, label: 'Sin stock' },
} as const

/** Label and icon of the product type; the type is a category, not a status, so it has no tone. */
export function getProductTypeBadge(type: ProductTypeAlias): {
  label: string
  icon: string
} {
  return type === 'SERVICE'
    ? { label: 'Servicio', icon: 'i-lucide-clock' }
    : { label: 'Producto', icon: 'i-lucide-package' }
}

export const getStockTone = (stock: number, minQuantity = 10): AppBadgeTone => {
  if (stock === 0) return 'error'
  if (stock <= minQuantity) return 'warning'
  return 'success'
}

/** "1 unidad", "24 unidades": the noun agrees in number. */
const unitsLabel = (count: number): string => `${count} ${count === 1 ? 'unidad' : 'unidades'}`

/** Handoff 73 §5: a bulk product reads its display text («12.400 kg»), never its gram integer. */
const stockLabel = (product: Product): string =>
  product.displayUnit && product.quantityDisplay
    ? `${product.quantityDisplay} ${product.displayUnit}`
    : unitsLabel(product.quantity)
const variantTotalLabel = (product: Product, total: number): string =>
  product.displayUnit && product.variantStockTotalDisplay
    ? `${product.variantStockTotalDisplay} ${product.displayUnit}`
    : String(total)

export interface ProductStockDisplay {
  label: string
  tone: AppBadgeTone
}

/**
 * Single source of truth for a product's stock TONE (the business rule:
 * out-of-stock / low-stock / healthy). Shared by the table and the mobile
 * cards so the stock-level semantics never drift between layouts.
 */
/** PRODUCTOS-15: a service, or a product without stock control, carries no inventory. */
const carriesNoStock = (product: Product): boolean => product.type === 'SERVICE' || !product.useStock

export const getProductStockTone = (product: Product): AppBadgeTone => {
  if (carriesNoStock(product)) return 'info'
  if (product.hasVariants) {
    return product.variantStockTotal != null ? getStockTone(product.variantStockTotal) : 'info'
  }

  return getStockTone(product.quantity, product.minQuantity)
}

/**
 * Stock display (verbose label + shared tone) used by BOTH the table and the
 * mobile cards. Centralizes the label so the two layouts never drift; the
 * stock-level rule always comes from getProductStockTone.
 */
export const getProductStockDisplay = (product: Product): ProductStockDisplay => {
  if (carriesNoStock(product)) return { label: '—', tone: 'info' }
  if (product.hasVariants && product.variantStockTotal != null) {
    const variantWord = product.variantCount === 1 ? 'variante' : 'variantes'
    return {
      label: `${variantTotalLabel(product, product.variantStockTotal)} · ${product.variantCount} ${variantWord}`,
      tone: getProductStockTone(product),
    }
  }

  if (product.hasVariants) {
    return { label: 'En variantes', tone: getProductStockTone(product) }
  }

  return {
    label: stockLabel(product),
    tone: getProductStockTone(product),
  }
}

/**
 * Short stock label for a mobile card footer: the unit total only, with no
 * variant count, so "$249.00 · 24 unidades" stays on one line.
 */
export const getProductStockCompactLabel = (product: Product): string => {
  if (carriesNoStock(product)) return '—'
  if (product.hasVariants) {
    if (product.variantStockTotal == null) return 'En variantes'
    return product.displayUnit ? variantTotalLabel(product, product.variantStockTotal) : unitsLabel(product.variantStockTotal)
  }
  return stockLabel(product)
}

/**
 * Restock backorders: the available/reserved split to show next to a product's stock, or null when
 * nothing is reserved (or the backend does not send the fields) and the current UI stays as it is.
 * A product with variants reports the variant total as available, like the list does today.
 */
export const getProductReservedStock = (
  product: Product,
): { available: number; reserved: number } | null => {
  const reserved = product.reservedForBackorders
  if (typeof reserved !== 'number' || reserved <= 0) return null
  const available =
    product.availableToSell ??
    (product.hasVariants ? (product.variantStockTotal ?? product.quantity) : product.quantity)
  return { available, reserved }
}

/**
 * Handoff 70 §6: «810 · 20 apartados» for a product, or null when nothing is reserved (backorders or
 * deferred sales). The available figure is the one the list already shows.
 */
export const getProductStockReading = (product: Product): StockReading | null => {
  const available =
    product.availableToSell ??
    (product.hasVariants ? (product.variantStockTotal ?? product.quantity) : product.quantity)
  // Handoff 73 §5: the available text of a bulk product follows the figure it reads.
  const availableText =
    product.availableToSellDisplay ?? (product.hasVariants ? product.variantStockTotalDisplay : product.quantityDisplay)
  return readStock(available, { ...product, availableToSellDisplay: availableText ?? null })
}

/** Only low or empty stock earns a badge; healthy stock reads as plain text. */
/** Card stock note: «Queda 1 unidad» / «Quedan 3 unidades» when low (PRODUCTOS-17), else the compact label. */
export const getProductStockNote = (product: Product): string => {
  const label = getProductStockCompactLabel(product)
  if (getProductStockTone(product) !== 'warning') return label
  const count = product.hasVariants ? product.variantStockTotal ?? 0 : product.quantity
  return `${count === 1 ? 'Queda' : 'Quedan'} ${label}`
}

export const stockNeedsAttention = (product: Product): boolean => {
  const tone = getProductStockTone(product)
  return tone === 'warning' || tone === 'error'
}
