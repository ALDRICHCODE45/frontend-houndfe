/** Public response contract for GET /public/catalog/:tenantSlug/products/:productId. */
export type PublicCatalogProductDetailAvailability =
  | 'available'
  | 'low_stock'
  | 'out_of_stock'
  | null
type PublicCatalogProductDetailStockPresentationMode =
  | 'SYSTEM_STATUS'
  | 'ABSTRACT_STATUS'
  | 'CUSTOM_QUANTITY'
  | 'HIDDEN'
  | 'SYSTEM_STATUS_EXACT_LOW_STOCK'

interface PublicCatalogProductDetailPriceDto {
  priceCents: number | null
  hidden: boolean
}

export interface PublicCatalogProductDetailStockPresentationDto {
  mode: PublicCatalogProductDetailStockPresentationMode
  status: PublicCatalogProductDetailAvailability
  customQuantity: number | null
  /** Handoff 15 §3: the real quantity while `low_stock`; null on a variant product's top level. */
  exactQuantity?: number | null
}

interface PublicCatalogProductDetailCategoryDto {
  id: string
  name: string
}

interface PublicCatalogProductDetailBrandDto {
  name: string
}

interface PublicCatalogProductDetailImageDto {
  id: string
  url: string
  isMain: boolean
}

interface PublicCatalogProductDetailVariantAvailabilityDto {
  branchId: string
  branchName: string
  branchSlug: string
  availability: PublicCatalogProductDetailAvailability
  isSelected: boolean
}

interface PublicProductAttributeCodedLabel {
  code: string
  label: string
}

/**
 * Published attribute value. The type set is closed today, but unknown types are data: the UI
 * always shows `display` and never branches on `value.type` to decide whether to render.
 */
type PublicProductAttributeValue =
  | { type: 'text'; text: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'single'; option: PublicProductAttributeCodedLabel }
  | { type: 'multi'; options: PublicProductAttributeCodedLabel[] }
  | { type: 'number'; value: number; unit: PublicProductAttributeCodedLabel | null }
  | { type: 'range'; min: number; max: number; unit: PublicProductAttributeCodedLabel }
  | { type: string; [key: string]: unknown }

/** A known published attribute; present only while the tenant shows published editorial data. */
export interface PublicProductAttribute {
  code: string
  label: string
  facet: boolean
  section: PublicProductAttributeCodedLabel | null
  value: PublicProductAttributeValue
  /** Ready-to-show es-MX text. */
  display: string
}

/** Handoff 68: one free-named axis of the product, in `position` order. No `id` in the public catalog. */
export interface PublicCatalogProductAxisDto {
  name: string
  position: number
}

/** Handoff 68: the value of one axis on a variant. */
export interface PublicCatalogVariantOptionDto {
  axis: string
  value: string
}

interface PublicCatalogProductDetailVariantDto {
  id: string
  /** With axes, the values in axis order joined by « / » («Chico / Azul»). */
  name: string
  /** First axis only (compatibility); prefer `options` or `name`. */
  option: string | null
  value: string | null
  /** Handoff 68: one value per axis in axis order; `[]` without axes, absent on older data. */
  options?: PublicCatalogVariantOptionDto[]
  image: { url: string } | null
  price: PublicCatalogProductDetailPriceDto
  availabilityByBranch: PublicCatalogProductDetailVariantAvailabilityDto[]
  stockPresentation: PublicCatalogProductDetailStockPresentationDto
  attributes?: PublicProductAttribute[]
}

interface PublicCatalogProductDetailPriceContextDto {
  priceListId: string
  name: string
  isCatalogDefault: boolean
}

export interface PublicCatalogProductDetailDto {
  id: string
  name: string
  slug: null
  description: string | null
  category: PublicCatalogProductDetailCategoryDto | null
  brand: PublicCatalogProductDetailBrandDto | null
  images: PublicCatalogProductDetailImageDto[]
  price: PublicCatalogProductDetailPriceDto
  availability: PublicCatalogProductDetailAvailability
  stockPresentation: PublicCatalogProductDetailStockPresentationDto
  hasVariants: boolean
  /** Handoff 68: ordered axes; `[]` without axes, absent on older data. */
  axes?: PublicCatalogProductAxisDto[]
  variants: PublicCatalogProductDetailVariantDto[]
  rating: null
  featuredLabel: null
  attributes?: PublicProductAttribute[]
  priceContext: PublicCatalogProductDetailPriceContextDto
  excludedCount: 0
}
