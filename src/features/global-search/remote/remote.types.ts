/**
 * ODD global-search T3a/T3b — remote source contract.
 *
 * Shapes of `GET /search?q=&scopes=&limit=` from backend handoff 47
 * (odd/handoff/47-global-search.md, final contract, direction A). T3b plugs the
 * real adapter in behind {@link GlobalSearchRemoteSource}; T3c uses the recents
 * types at the end of this file.
 */

export type RemoteSearchScope = 'products' | 'customers' | 'sales' | 'orders' | 'quotations' | 'shipments'

/**
 * Why an item matched, only when the hit is not in its title. Known fields:
 * products `sku`/`barcode`; customers `pet`/`email`/`businessName`/`phone`;
 * orders `trackingNumber`.
 */
export interface RemoteSearchMatch {
  field: 'sku' | 'barcode' | 'pet' | 'email' | 'businessName' | 'phone' | 'trackingNumber' | (string & {})
  value: string
}

export interface RemoteProductMeta {
  productId: string
  /** Set on a variant row; null on a product row (also on a parent with variants). */
  variantId: string | null
  sellInPos: boolean
  /** null for services and products that don't track stock; the sum of variants on a parent row. */
  stock: number | null
  /** `sellInPos && (stock === null || stock > 0)`; always false on a parent row with variants. */
  addable: boolean
  /** PUBLICO price; the variant's on a variant row, the lowest variant price on a parent row. */
  priceCents: number | null
  sku: string | null
  barcode: string | null
  brand: string | null
  isService: boolean
  /** Parent row of a product with variants: open the variant picker. */
  hasVariants: boolean
  // Handoff 73 §5.2 (bulk read gaps). Absent on an older backend.
  /** `PRODUCT` (also a parent with variants), `VARIANT`, or `PRESENTATION` (a pack of a bulk product). */
  kind: 'PRODUCT' | 'VARIANT' | 'PRESENTATION'
  /** The product (the parent of a presentation) is sold by kg / l. */
  soldInBulk: boolean
  /** 1000 for a bulk product (`stock` is in g / ml), 1 otherwise. */
  quantityScale: number
  /** `kg` / `l` for a bulk product; null otherwise. */
  displayUnit: 'kg' | 'l' | null
  /** Text of `stock` («5.000» / «7»); null when `stock` is null. A presentation carries its parent's. */
  stockDisplay: string | null
  /** Set on a PRESENTATION row; null otherwise. */
  presentationId: string | null
  /** Set on a PRESENTATION row (its `priceCents` = the price per pack); null otherwise. */
  presentation: RemoteSearchPresentation | null
}

/** Handoff 73 §5.2: the pack a PRESENTATION search row stands for. */
export interface RemoteSearchPresentation {
  id: string
  name: string
  /** In base units (g / ml). */
  baseQuantity: number
  baseQuantityDisplay: string
  displayUnit: 'kg' | 'l' | null
  priceCents: number
  priceSource: string
}

export interface RemoteCustomerMeta {
  customerId: string
  /** Full E.164 with read:CustomerPhone, «55 **** 5678» without it. Shown as it comes. */
  phone: string | null
  petNames: string[]
  /** CONFIRMED sales only. */
  purchasesCount: number
  lastPurchaseAt: string | null
}

export interface RemoteSaleMeta {
  saleId: string
  folio: string
  status: string
  totalCents: number
  createdAt: string
  /** «Público en General» when the sale has no customer. */
  customerName: string
}

export interface RemoteOrderMeta extends RemoteSaleMeta {
  deliveryMethod: 'CARRIER' | 'OWN_ROUTE' | 'STORE_PICKUP'
  carrier: string | null
  trackingNumber: string | null
  shipmentStatus: string | null
}

export interface RemoteQuotationMeta {
  quotationId: string
  folio: string
  status: string
  totalCents: number
  createdAt: string
  expiresAt: string | null
  customerName: string | null
}

export interface RemoteShipmentMeta {
  saleId: string
  shipmentId: string
  carrier: string | null
  trackingNumber: string
  status: string
}

export interface RemoteMetaByScope {
  products: RemoteProductMeta
  customers: RemoteCustomerMeta
  sales: RemoteSaleMeta
  orders: RemoteOrderMeta
  quotations: RemoteQuotationMeta
  shipments: RemoteShipmentMeta
}

export interface RemoteSearchItem<S extends RemoteSearchScope = RemoteSearchScope> {
  /** Stable within its scope (a variant row carries the variant id). */
  id: string
  title: string
  subtitle?: string | null
  match?: RemoteSearchMatch | null
  meta: Partial<RemoteMetaByScope[S]>
}

export interface RemoteSearchGroup<S extends RemoteSearchScope = RemoteSearchScope> {
  scope: S
  /** Matches, capped at 100; `totalCapped` when there are more (the UI reads «99+»). */
  total: number
  totalCapped: boolean
  /** total > items.length */
  hasMore: boolean
  items: RemoteSearchItem<S>[]
}

export interface RemoteSearchResponse {
  /**
   * Every allowed, requested scope once (total 0 when empty), in the order
   * products, customers, sales, orders, quotations, shipments.
   */
  groups: RemoteSearchGroup[]
  /** One full item when the trimmed query matches exactly one record (scanner, folio, tracking). */
  exact: { scope: RemoteSearchScope; item: RemoteSearchItem } | null
}

export interface RemoteSearchOptions {
  signal?: AbortSignal
  /** Items per group, 1–10 (server default 3, the «Todo» view). */
  limit?: number
}

/** Pluggable remote source: the T3a stub, or the GET /search adapter (T3b, `httpRemoteSource`). */
export interface GlobalSearchRemoteSource {
  /** false = the palette shows the «Pronto» placeholder and never calls `searchRemote`. */
  readonly available: boolean
  searchRemote(q: string, scopes: RemoteSearchScope[], options?: RemoteSearchOptions): Promise<RemoteSearchResponse>
}

// ── Recents (T3c): GET / POST / DELETE /me/search-recents ────────────────────
export type SearchRecentKind = 'query' | 'product' | 'customer' | 'sale' | 'quotation' | 'page'

export interface SearchRecent {
  kind: SearchRecentKind
  /** Absent for `query` and for a `page` without a path. */
  refId?: string
  label: string
  at: string
}

export interface SearchRecentInput {
  kind: SearchRecentKind
  refId?: string | null
  label: string
}

/** Per-user server recents (T3c). Every failure is swallowed by the palette (fail soft). */
export interface GlobalSearchRecentsSource {
  list(signal?: AbortSignal): Promise<SearchRecent[]>
  add(input: SearchRecentInput): Promise<void>
  clear(): Promise<void>
}
