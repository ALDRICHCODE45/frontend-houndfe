import type { ReservedBreakdown } from '../utils/stockReading'
import type { ProductBulkFields, ProductPresentation } from './bulk.types'
import type { LinkedCopyTarget } from './product-links.types'
type ProductStatus = 'active' | 'inactive' | 'out_of_stock'

// WU4: the advanced catalog vocabulary is owned by the WU2 catalog-settings module.
import type { CatalogPublishMode, OnlineStockPresentationMode } from '@/features/system/catalog-settings/interfaces/catalog-settings.types'

export type ProductType = 'PRODUCT' | 'SERVICE'

export interface ServiceDetail {
  capacity: number | null
  notes: string | null
}

export interface CategoryOption {
  id: string
  name: string
}

export interface CreateCategoryPayload {
  name: string
}

export interface BrandOption {
  id: string
  name: string
}

export interface CreateBrandPayload {
  name: string
}

/** bulk-selling (handoff 73 §5): the bulk reading fields are optional and added only when sent. */
export interface Product extends ProductBulkFields {
  id: string
  name: string
  type: ProductType
  sku: string | null
  barcode: string | null
  categoryId: string | null
  categoryName: string
  brandId: string | null
  brandName: string
  priceCents: number
  quantity: number
  minQuantity: number
  useStock: boolean
  hasVariants: boolean
  useLotsAndExpirations: boolean
  sellInPos: boolean
  includeInOnlineCatalog: boolean
  // WU4 advanced catalog flat fields — optional so view-side default-state
  // literals and cached pre-WU4 rows stay valid; hydration/Zod backfill them.
  hidePriceInOnlineCatalog?: boolean
  supportedCatalogPriceListIds?: string[]
  supportsAllCatalogPriceLists?: boolean
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  requiresPrescription: boolean
  chargeProductTaxes: boolean
  variantStockTotal: number | null
  variantCount: number | null
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until the backend serves them. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** Handoff 70 §6: every reserved unit (backorders + deferred sales). Absent on older responses. */
  reserved?: ReservedBreakdown
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  /** PRODUCTOS-08 (handoff 58): when the product was archived (hidden from the list, POS and store); null when active. Absent from older payloads. */
  archivedAt?: string | null
  /** The id of the user who archived it. */
  archivedBy?: string | null
  status: ProductStatus
  /** Handoff 75 §3.2: how many OTHER branches share this product's link group (0 when unlinked). */
  linkedBranchCount: number
  createdAt: string
  updatedAt: string
}

/** PRODUCTOS-08 (handoff 58): `GET /products?archived=` — the server default is `exclude`. */
export type ProductArchivedFilter = 'exclude' | 'include' | 'only'

// ── Variant axes (handoff 68) ────────────────────────────────

/** One free-named axis of a product (Tamaño, Color, …); `position` is its order, from 0. */
export interface ProductAxis {
  id: string
  name: string
  position: number
}

/** A variant's value on one axis, identified by the axis name. */
export interface VariantOption {
  axis: string
  value: string
}

/** `POST /products/:id/axes`: the axis goes last; one value per existing variant (none while it has no variants). */
export interface AddProductAxisBody {
  name: string
  values?: { variantId: string; value: string }[]
}

/** `PATCH /products/:id/axes/:axisId`. */
export interface RenameProductAxisBody {
  name: string
}

/** `PUT /products/:id/axes/order`: every axis of the product, exactly once. */
export interface ReorderProductAxesBody {
  axisIds: string[]
}

export interface ProductDetail extends Product {
  /** Handoff 68: ordered by position; `[]` for a product without axes. Absent only on older cached values. */
  axes?: ProductAxis[]
  description: string | null
  location: string | null
  satKey: string | null
  /** PRODUCTOS-23 (handoff 50 §5): the SAT catalog description, null without a key or for a key not in the catalog. */
  satKeyDescription?: string | null
  unit: string
  ivaRate: string
  iepsRate: string
  purchaseCostMode: 'NET' | 'GROSS'
  purchaseNetCostCents: number
  purchaseGrossCostCents: number
  serviceDetail: ServiceDetail | null
  /** Handoff 73 §4.2: the active presentations of a bulk product, in position order. */
  presentations?: ProductPresentation[]
  /** Handoff 75 §3.3 (linked products): variant id → its `variantLinkKey`, only the linked ones. */
  variantLinkKeys?: Record<string, string>
}

interface VariantPriceMargin {
  amountCents: number
  amountDecimal: number
  percent: number
}

interface VariantTierPrice {
  id: string
  minQuantity: number
  priceCents: number
  priceDecimal?: number
  margin?: VariantPriceMargin
}

export interface VariantPrice {
  id: string
  variantId: string
  priceListId: string
  priceListName: string
  priceCents: number
  priceDecimal?: number
  margin?: VariantPriceMargin
  tierPrices: VariantTierPrice[]
}

/** Handoff 73 §5: a variant of a bulk product carries `quantityScale`, `displayUnit` and the texts. */
export interface ProductVariant extends ProductBulkFields {
  id: string
  productId: string
  name: string
  option: string | null
  value: string | null
  sku: string | null
  barcode: string | null
  priceCents: number
  quantity: number
  minQuantity: number
  purchaseNetCostCents: number | null
  purchaseNetCostDecimal: number | null
  variantPrices: VariantPrice[]
  /** Handoff 68: one value per axis, in axis order; `[]` for a names-only variant. */
  options?: VariantOption[]
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until the backend serves them. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** Handoff 70 §6: every reserved unit (backorders + deferred sales). Absent on older responses. */
  reserved?: ReservedBreakdown
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  // WU4 persisted-variant catalog fields (PATCH-only; absent on new/inline).
  catalogPublishMode?: CatalogPublishMode
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  createdAt: string
  updatedAt: string
}

export interface ProductLot {
  id: string
  productId: string
  lotNumber: string
  expirationDate: string | null
  quantity: number
  /** Handoff 73 §5: `lots[].quantityDisplay` on a bulk product. */
  quantityDisplay?: string
  manufactureDate: string | null
  createdAt: string
  updatedAt: string
}

export interface ProductBackendListResponse {
  data: ProductBackendResponse[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

interface PurchaseCostResponse {
  mode: string
  netCents: number
  grossCents: number
  netDecimal: number
  grossDecimal: number
}

export interface ProductBackendResponse extends ProductBulkFields {
  id: string
  name: string
  archivedAt?: string | null
  archivedBy?: string | null
  sku?: string | null
  barcode?: string | null
  categoryId?: string | null
  category?: {
    id: string
    name: string
  } | null
  categoryName?: string | null
  brandId?: string | null
  brand?: {
    id: string
    name: string
  } | null
  brandName?: string | null
  /** Handoff 75 §3.2 (list rows). */
  linkedBranchCount?: number
  /** Handoff 75 §4.1 (POST /products with `alsoCreateIn`). */
  linkedCopies?: unknown
  quantity?: number
  minQuantity?: number
  useStock?: boolean
  useLotsAndExpirations?: boolean
  hasVariants?: boolean
  sellInPos?: boolean
  includeInOnlineCatalog?: boolean
  // WU4 advanced catalog flat fields (raw response surface).
  hidePriceInOnlineCatalog?: boolean
  supportedCatalogPriceListIds?: string[] | null
  supportsAllCatalogPriceLists?: boolean
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  requiresPrescription?: boolean
  chargeProductTaxes?: boolean
  variantStockTotal?: number | null
  variantCount?: number | null
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until the backend serves them. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** Handoff 70 §6: every reserved unit (backorders + deferred sales). Absent on older responses. */
  reserved?: ReservedBreakdown
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  status?: string | null
  priceCents?: number
  price?: {
    priceCents?: number
  } | null
  description?: string | null
  location?: string | null
  satKey?: string | null
  satKeyDescription?: string | null
  type?: ProductType
  unit?: string
  ivaRate?: string
  iepsRate?: string
  purchaseCost?: PurchaseCostResponse | null
  purchaseCostMode?: string
  purchaseNetCostCents?: number
  purchaseGrossCostCents?: number
  serviceDetail?: ServiceDetail | null
  /** Handoff 68: the detail (not the list) carries the axes and, on the axes endpoints, the variants. */
  axes?: ProductAxis[] | null
  variants?: ProductVariantBackendResponse[]
  /** Handoff 73 §4.2: the detail carries the active presentations of a bulk product. */
  presentations?: ProductPresentation[]
  createdAt: string
  updatedAt: string
}

/** The detail the axes endpoints answer: the product plus its recomposed variants. */
export type ProductDetailWithVariants = ProductDetail & { variants?: ProductVariant[] }

export interface ProductVariantBackendResponse extends ProductBulkFields {
  id: string
  /** Handoff 75 §3.3: only on GET /products/:id; null when not linked. */
  variantLinkKey?: string | null
  productId?: string
  name: string
  option?: string | null
  value?: string | null
  options?: VariantOption[] | null
  sku?: string | null
  barcode?: string | null
  priceCents?: number
  price?: {
    priceCents?: number
  } | null
  quantity?: number
  minQuantity?: number | null
  purchaseNetCostCents?: number | null
  purchaseNetCostDecimal?: number | null
  variantPrices?: VariantPrice[]
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until the backend serves them. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** Handoff 70 §6: every reserved unit (backorders + deferred sales). Absent on older responses. */
  reserved?: ReservedBreakdown
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  // WU4 persisted-variant catalog fields (raw response surface).
  catalogPublishMode?: CatalogPublishMode
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  createdAt: string
  updatedAt: string
}

export interface ProductLotBackendResponse {
  id: string
  productId?: string
  lotNumber?: string
  lot?: string
  manufactureDate?: string | null
  expirationDate?: string | null
  expiresAt?: string | null
  quantity?: number
  quantityDisplay?: string
  costCents?: number | null
  cost?: {
    costCents?: number | null
  } | null
  createdAt: string
  updatedAt: string
}

interface PurchaseCostPayload {
  mode: 'NET' | 'GROSS'
  valueCents: number
}

export interface CreateProductPayload {
  name: string
  type?: ProductType
  sku?: string
  barcode?: string
  categoryId?: string
  brandId?: string | null
  description?: string
  location?: string
  satKey?: string
  unit?: string
  useStock: boolean
  useLotsAndExpirations?: boolean
  hasVariants?: boolean
  quantity: number
  minQuantity: number
  sellInPos: boolean
  includeInOnlineCatalog: boolean
  requiresPrescription: boolean
  chargeProductTaxes: boolean
  ivaRate?: string
  iepsRate?: string
  purchaseCost?: PurchaseCostPayload
  priceCents: number
  /** Handoff 68: requires `hasVariants`; body order is the axis order. */
  axes?: { name: string }[]
  variants?: CreateVariantInline[]
  lots?: CreateLotInline[]
  priceLists?: CreatePriceListInline[]
  images?: CreateImageInline[]
  serviceDetail?: ServiceDetail
  // REQ-13: create-only advanced catalog fields (never send supportsAllCatalogPriceLists).
  hidePriceInOnlineCatalog?: boolean
  supportedCatalogPriceListIds?: string[]
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  /**
   * Handoff 75 §4.1: also create this product in other branches. Omit it to create only here:
   * `alsoCreateIn: null` is a 400.
   */
  alsoCreateIn?: LinkedCopyTarget[]
}

// ── Inline sub-resources for atomic product creation ─────────

interface CreateVariantInline {
  option?: string
  value?: string
  name?: string
  /** With `axes`: one value per axis (the name is composed by the server). */
  options?: VariantOption[]
  sku?: string
  barcode?: string
  quantity?: number
  minQuantity?: number
  purchaseNetCostCents?: number | null
}

interface CreateLotInline {
  lotNumber: string
  quantity?: number
  expirationDate: string
  manufactureDate?: string
}

interface CreatePriceListInline {
  priceListId: string
  priceCents: number
  tierPrices?: {
    minQuantity: number
    priceCents: number
  }[]
}

interface CreateImageInline {
  url: string
  isMain?: boolean
  sortOrder?: number
}

// ── Pending items for local create-mode state ────────────────

export interface PendingVariant {
  _localId: string
  option: string
  /** With axes, the composed name («Chico / Azul»), kept in step with `axisValues`. */
  value: string
  /** Handoff 68, create mode: the value per pending axis, keyed by the axis's local key. */
  axisValues?: Record<string, string>
  sku: string
  barcode: string
  quantity: number
  minQuantity: number
  purchaseNetCostCents: number | null
  publicPriceCents: number
  variantPrices: PendingVariantPrice[]
}

interface PendingVariantPrice {
  priceListId: string
  priceListName: string
  priceCents: number
  tierPrices: { minQuantity: number; priceCents: number }[]
}

export interface PendingLot {
  _localId: string
  lotNumber: string
  quantity: number
  expirationDate: string
  manufactureDate: string
}

export interface PendingPriceList {
  _localId: string
  priceListId: string
  priceListName: string
  priceCents: number
  tierPrices: { minQuantity: number; priceCents: number }[]
}

export interface CreateVariantPayload {
  name?: string
  option?: string
  value?: string
  /** Handoff 68: on a product with axes, every axis (POST) or the ones that change (PATCH). */
  options?: VariantOption[]
  sku?: string
  barcode?: string
  quantity: number
  minQuantity?: number
  purchaseNetCostCents?: number
}

// O1 S1: quantity is create-only; a PATCH that carries it answers 400.
export type UpdateVariantPayload = Partial<Omit<CreateVariantPayload, 'quantity'>>

// ── Variant Pricing ──────────────────────────────────────────

interface VariantTierPriceInput {
  minQuantity: number
  priceCents: number
}

export interface UpsertVariantPricePayload {
  priceCents: number
  tierPrices?: VariantTierPriceInput[]
}

interface BulkVariantPriceItem {
  priceListId: string
  priceCents: number
  tierPrices?: VariantTierPriceInput[]
}

export interface BulkUpsertVariantPricesPayload {
  prices: BulkVariantPriceItem[]
}

export interface CreateLotPayload {
  lotNumber: string
  quantity: number
  expirationDate: string
  manufactureDate?: string
}

export type UpdateLotPayload = Partial<Omit<CreateLotPayload, 'quantity'>>

export type UpdateProductPayload = Partial<Omit<CreateProductPayload, 'quantity'>> &
  ProductPatchAdvancedCatalogPayload

// ── Online catalog advanced flat fields (WU4) ────────────────
// supportsAllCatalogPriceLists is backend-derived: response-only, never sent.

export interface ProductAdvancedCatalogForm {
  hidePriceInOnlineCatalog: boolean
  supportedCatalogPriceListIds: string[]
  supportsAllCatalogPriceLists: boolean
  onlineStockPresentation: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty: number | null
}
export type ProductPatchAdvancedCatalogPayload = Partial<Omit<ProductAdvancedCatalogForm, 'supportsAllCatalogPriceLists'>>
export interface VariantCatalogForm {
  catalogPublishMode: CatalogPublishMode
  onlineStockPresentation: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty: number | null
}
export type VariantPatchCatalogPayload = Partial<VariantCatalogForm>

export interface ProductFormInput {
  name: string
  type: ProductType
  sku: string
  barcode: string
  categoryId: string
  brandId: string
  description: string
  location: string
  satKey: string
  unit: string
  price: string
  quantity: number
  minQuantity: number
  useStock: boolean
  useLotsAndExpirations: boolean
  hasVariants: boolean
  sellInPos: boolean
  includeInOnlineCatalog: boolean
  // WU4 advanced catalog flat fields on the editable form state. Optional so
  // view-side default-state literals stay valid; hydration + Zod backfill them.
  hidePriceInOnlineCatalog?: boolean
  supportedCatalogPriceListIds?: string[]
  onlineStockPresentation?: OnlineStockPresentationMode | null
  onlineStockPresentationCustomQty?: number | null
  requiresPrescription: boolean
  chargeProductTaxes: boolean
  ivaRate: string
  iepsRate: string
  purchaseCostMode: 'NET' | 'GROSS'
  purchaseCost: string
  serviceDetail: { capacity: number | null; notes: string }
}

// ── Global Price Lists ──────────────────────────────────────

export interface GlobalPriceList {
  id: string
  name: string
  isDefault: boolean
  /** D33 (handoff 58): the name the online store shows («Precio regular»); null → the store shows `name`. */
  customerFacingName?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateGlobalPriceListPayload {
  name: string
  /** ≤ 60 characters; blank or null stores null. */
  customerFacingName?: string | null
}

/** `PATCH /price-lists/:id` — PUBLICO accepts only this field (its `name` is locked). Null or blank clears it. */
export interface UpdateGlobalPriceListPayload {
  customerFacingName?: string | null
}

// ── Price Lists (per product) ───────────────────────────────

interface TierPriceMargin {
  amountCents: number
  amountDecimal: number
  percent: number
}

interface TierPrice {
  id: string
  minQuantity: number
  priceCents: number
  priceDecimal?: number
  margin?: TierPriceMargin
}

interface PriceListMargin {
  amountCents: number
  amountDecimal: number
  percent: number
}

export interface PriceList {
  id: string
  productId: string
  /** The global list this product row prices (sent by the server with the row). */
  globalPriceListId?: string
  name: string
  priceCents: number
  priceDecimal?: number
  margin?: PriceListMargin
  tierPrices: TierPrice[]
  createdAt: string
  updatedAt: string
}

export interface TierPriceInput {
  minQuantity: number
  priceCents: number
}

export interface UpdatePriceListPayload {
  priceCents?: number
  tierPrices?: TierPriceInput[]
}

// ── Images ───────────────────────────────────────────────────

export interface ProductImage {
  id: string
  productId: string
  variantId: string | null
  url: string
  isMain: boolean
  sortOrder: number
  createdAt: string
  fileId: string | null
}

// ── Image Upload Constants ──────────────────────────────────

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

export interface CreateImagePayload {
  url: string
  isMain?: boolean
  sortOrder?: number
  variantId?: string
}
