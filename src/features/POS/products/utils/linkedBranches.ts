/**
 * linked-products T3 (S5, handoff 75 §3.2–§3.3, §5.1): the words of «En N sucursales», the
 * stock of the product in another branch and «Varía por sucursal».
 *
 * The stock reads the server's `*Display` texts plus `displayUnit` (handoff 73: a bulk quantity is
 * never divided here). `differingFields` never carries images or stock; they are ignored anyway.
 */
import type { LinkedBranchProduct, LinkedBranchStock } from '../interfaces/product-links.types'
import { joinBranchNames } from './linkedCreate'

/** `linkedBranchCount` counts the OTHER branches; the badge adds this one. Null = not linked. */
export function linkedBranchesLabel(linkedBranchCount: number | null | undefined): string | null {
  if (typeof linkedBranchCount !== 'number' || linkedBranchCount <= 0) return null
  return `En ${linkedBranchCount + 1} sucursales`
}

/** «12 en stock · 10 disponibles», «12.400 kg en stock · …», «Sin stock», «—» when unknown. */
export function linkedStockText(stock: LinkedBranchStock | null): string {
  if (!stock) return '—'
  if (stock.stockOnHand === 0 && stock.availableToSell === 0) return 'Sin stock'
  const unit = stock.displayUnit ? ` ${stock.displayUnit}` : ''
  return `${stock.stockOnHandDisplay}${unit} en stock · ${stock.availableToSellDisplay}${unit} disponibles`
}

/** Keys that never mark «Varía por sucursal» (handoff 75 §3.3: images and stock are not compared). */
const NEVER_MARKED = /^(images|quantity|lots|initialStock|stockOnHand|availableToSell)$/

function markable(key: string): boolean {
  if (NEVER_MARKED.test(key)) return false
  const variantField = /^variant:[^:]+:(.+)$/.exec(key)?.[1]
  return !variantField || !NEVER_MARKED.test(variantField)
}

/** Branches (with access) whose differing keys include any of `keys`. */
export function branchesDifferingIn(branches: readonly LinkedBranchProduct[], keys: readonly string[]): LinkedBranchProduct[] {
  const wanted = keys.filter(markable)
  if (wanted.length === 0) return []
  return branches.filter((branch) => branch.access !== 'NONE' && branch.differingFields.some((key) => wanted.includes(key)))
}

const PRODUCT_FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  description: 'Descripción',
  location: 'Ubicación',
  type: 'Tipo',
  sku: 'SKU',
  barcode: 'Código de barras',
  unit: 'Unidad',
  satKey: 'Clave SAT',
  categoryId: 'Categoría',
  brandId: 'Marca',
  sellInPos: 'Vender en punto de venta',
  includeInOnlineCatalog: 'Catálogo en línea',
  hidePriceInOnlineCatalog: 'Precio oculto en el catálogo',
  supportedCatalogPriceListIds: 'Listas del catálogo',
  onlineStockPresentation: 'Stock en el catálogo',
  onlineStockPresentationCustomQty: 'Stock en el catálogo',
  requiresPrescription: 'Receta médica',
  chargeProductTaxes: 'Cobrar impuestos',
  ivaRate: 'IVA',
  iepsRate: 'IEPS',
  purchaseCost: 'Costo',
  useStock: 'Controlar inventario',
  useLotsAndExpirations: 'Lotes y vencimientos',
  minQuantity: 'Existencias mínimas',
  priceCents: 'Precio de venta',
  serviceDetail: 'Detalles del servicio',
}

const VARIANT_FIELD_LABELS: Record<string, string> = {
  name: 'nombre',
  sku: 'SKU',
  barcode: 'código de barras',
  priceCents: 'precio',
  purchaseCost: 'costo',
  minQuantity: 'existencias mínimas',
}

export interface LinkedFieldContext {
  /** Name of a global price list by id (null when unknown). */
  priceListName?: (globalPriceListId: string) => string | null
  /** Name of a variant here by its link key (null when unknown). */
  variantName?: (variantLinkKey: string) => string | null
  /** Name of a variant here by its id (`addVariant:<variantId>`; null when unknown). */
  variantNameById?: (variantId: string) => string | null
  /** Names of a category / brand here by id (values in words). */
  categoryName?: (id: string) => string | null
  brandName?: (id: string) => string | null
}

const OPERATION_LABELS: Record<string, string> = {
  images: 'Imágenes',
  archiveProduct: 'Archivar el producto',
  restoreProduct: 'Restaurar el producto',
}

/** A §5.1 key in words: «Precio de venta», «Precio en Mayoreo», «Chico / Azul: precio». */
export function linkedFieldLabel(key: string, context: LinkedFieldContext = {}): string {
  const listName = (id: string) => context.priceListName?.(id) ?? 'otra lista'
  if (key.startsWith('priceList:')) return `Precio en ${listName(key.slice('priceList:'.length))}`
  if (OPERATION_LABELS[key]) return OPERATION_LABELS[key]
  if (key.startsWith('addVariant:')) {
    const name = context.variantNameById?.(key.slice('addVariant:'.length))
    return name ? `Agregar la variante ${name}` : 'Agregar una variante'
  }
  if (key.startsWith('removeVariant:')) {
    const name = context.variantName?.(key.slice('removeVariant:'.length))
    return name ? `Eliminar la variante ${name}` : 'Eliminar una variante'
  }
  const variant = /^variant:([^:]+):(.+)$/.exec(key)
  if (variant) {
    const [, linkKey, field] = variant as unknown as [string, string, string]
    const name = context.variantName?.(linkKey) ?? 'Una variante'
    const fieldLabel = field.startsWith('price:') ? `precio en ${listName(field.slice('price:'.length))}` : VARIANT_FIELD_LABELS[field] ?? field
    return `${name}: ${fieldLabel}`
  }
  return PRODUCT_FIELD_LABELS[key] ?? key
}

/** «Precio de venta y SKU»: the differing keys of one branch, deduplicated, in words. */
export function differingSummary(keys: readonly string[], context: LinkedFieldContext = {}): string {
  const labels = [...new Set(keys.filter(markable).map((key) => linkedFieldLabel(key, context)))]
  return joinBranchNames(labels)
}
