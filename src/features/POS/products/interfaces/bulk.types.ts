/**
 * Bulk («granel») contract types — handoff 73 §1–§5.
 *
 * Every quantity of a bulk product travels as an integer in base unit (grams / millilitres) with
 * `quantityScale: 1000`; the screen never divides it: it reads the `*Display` text next to it
 * (`"12.400"`) with `displayUnit` (`"kg"` / `"l"`). Non-bulk products keep `quantityScale: 1`,
 * `displayUnit: null` and the plain integer text.
 */

/** `"kg"` / `"l"` on a bulk product; `null` on every other product. */
export type BulkDisplayUnit = 'kg' | 'l'

/** §5: the bulk reading fields of a product (added only; absent on older responses). */
export interface ProductBulkFields {
  soldInBulk?: boolean
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  quantityDisplay?: string
  minQuantityDisplay?: string
  stockOnHandDisplay?: string
  availableToSellDisplay?: string
  reservedTotalDisplay?: string
  variantStockTotalDisplay?: string
}

/** §4.2: one «armada» presentation of a bulk product. */
export interface ProductPresentation {
  id: string
  productId: string
  variantId: string | null
  name: string
  /** Base unit (grams / millilitres). Never divided client-side: read `baseQuantityDisplay`. */
  baseQuantity: number
  baseQuantityDisplay: string
  displayUnit: BulkDisplayUnit | null
  fixedPriceCents: number | null
  priceCents: number
  priceSource: 'FIXED' | 'COMPUTED'
  sku: string | null
  barcode: string | null
  position: number
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

/** §4: `?archived=` of GET /products/:id/presentations (server default `exclude`). */
export type PresentationArchivedFilter = 'exclude' | 'include' | 'only'

/** §4.1: POST body. The screen asks kg with decimals and sends `baseQuantityKg` (S3, §11). */
export interface CreatePresentationBody {
  name: string
  baseQuantityKg: string
  fixedPriceCents: number | null
  sku: string | null
  barcode: string | null
  variantId?: string | null
  position?: number
}

/** §4.1: PATCH body — every field optional, plus `archived` (`false` restores). No `variantId`. */
export interface UpdatePresentationBody {
  name?: string
  baseQuantityKg?: string
  fixedPriceCents?: number | null
  sku?: string | null
  barcode?: string | null
  position?: number
  archived?: boolean
}

/** §3: POST /products/:id/bulk. */
export interface ConvertBulkBody {
  soldInBulk: boolean
  expectedVersion?: number
}

/** §3.4: one kind of open document that blocks the conversion. */
export type BulkBlockerKind =
  | 'DRAFT_SALES'
  | 'OPEN_QUOTATIONS'
  | 'ACTIVE_BACKORDERS'
  | 'DEFERRED_SALE_HOLDS'
  | 'SALE_STOCK_SHORTAGES'
  | 'TRANSFERS_IN_PROGRESS'
  | 'PENDING_PURCHASE_ORDERS'
  | 'ACTIVE_PRESENTATIONS'

export interface BulkBlocker {
  kind: BulkBlockerKind | string
  count: number
}

/** §3.3: one quantity that is not a whole kg / l (back to units) or does not fit (to bulk). */
export interface BulkConversionDetail {
  kind: string
  id: string
  quantity: number
  quantityDisplay: string
}

/** §4.3: the product, variant or presentation that already has a barcode. */
export interface BarcodeOwner {
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  presentationId?: string
}
