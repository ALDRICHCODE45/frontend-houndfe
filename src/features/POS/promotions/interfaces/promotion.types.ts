// ── Enums ─────────────────────────────────────────────────────────────────────
//
// Each union type below is derived from the matching `as const` object in
// `constants/promotion.constants.ts` (sdd/magic-string-constants slice 2). The
// const is the single source of truth — any value-level change happens there
// and the type follows automatically. Call sites should still import the
// TYPE from this file and the VALUES from the constants file (no import
// aliasing; SCREAMING_SNAKE value + PascalCase type coexist).

import type {
  CUSTOMER_SCOPE,
  DAY_OF_WEEK,
  DISCOUNT_TYPE,
  PROMOTION_METHOD,
  PROMOTION_STATUS,
  PROMOTION_TARGET_TYPE,
  PROMOTION_TYPE,
  TARGET_SIDE,
} from '../constants/promotion.constants'

export type PromotionType = (typeof PROMOTION_TYPE)[keyof typeof PROMOTION_TYPE]

export type PromotionMethod = (typeof PROMOTION_METHOD)[keyof typeof PROMOTION_METHOD]

export type PromotionStatus = (typeof PROMOTION_STATUS)[keyof typeof PROMOTION_STATUS]

export type DiscountType = (typeof DISCOUNT_TYPE)[keyof typeof DISCOUNT_TYPE]

export type PromotionTargetType = (typeof PROMOTION_TARGET_TYPE)[keyof typeof PROMOTION_TARGET_TYPE]

export type CustomerScope = (typeof CUSTOMER_SCOPE)[keyof typeof CUSTOMER_SCOPE]

export type DayOfWeek = (typeof DAY_OF_WEEK)[keyof typeof DAY_OF_WEEK]

type TargetSide = (typeof TARGET_SIDE)[keyof typeof TARGET_SIDE]

// ── Promotion capacity tri-state (PCA-1) ───────────────────────────────────────
//
// The backend contract distinguishes three intents for `maxProductUnits`:
//   - omit the key  → create defaults to unlimited; update preserves the cap
//   - explicit null → unlimited (create AND update)
//   - positive INT  → finite cap (1..2147483647)
// The form model keeps that intent explicit so the create/update serializers can
// never collapse "preserve" into "remove". Value constant lives here (not in
// `constants/promotion.constants.ts`) because only the promotions interfaces are
// in scope for this task.

export const PROMOTION_CAPACITY_MODE = {
  UNCHANGED: 'unchanged',
  UNLIMITED: 'unlimited',
  LIMITED: 'limited',
} as const

export type PromotionCapacityMode =
  (typeof PROMOTION_CAPACITY_MODE)[keyof typeof PROMOTION_CAPACITY_MODE]

/** PostgreSQL `INT` upper bound for `maxProductUnits` (backend source of truth). */
export const MAX_PRODUCT_UNITS_LIMIT = 2147483647

// ── Backend Response Shape ─────────────────────────────────────────────────────

/**
 * Backend `targetItem` row from `GET /promotions/:id` and paginated
 * `GET /promotions` responses.
 *
 * For `VARIANTS` entries the backend MAY enrich the row with three
 * OPTIONAL response-only fields (`productId`, `variantName`, `productName`)
 * so the form can render `"<productName> · <variantName>"` chips directly
 * from the read response (REQ-8, Slice 4). These fields are READ-ONLY on
 * the response — they MUST NEVER be serialized into the create/update
 * payload (INV-1 + INV-3). When the variant was later deleted (or on an
 * older backend without enrichment), the backend simply omits these fields;
 * the hydration layer falls back to the existing `{ targetId, name: '' }`
 * shape and the chip shows the raw `targetId` honestly.
 *
 * For `CATEGORIES` / `BRANDS` / `PRODUCTS` entries the enrichment fields
 * are ignored and never read.
 */
interface PromotionTargetItem {
  id: string
  side: TargetSide
  targetType: PromotionTargetType
  targetId: string
  /** Response-only. Parent product id for VARIANTS enrichment. Never serialized. */
  productId?: string
  /** Response-only. Friendly variant name for VARIANTS enrichment. Never serialized. */
  variantName?: string
  /** Response-only. Parent product display name for VARIANTS enrichment. Never serialized. */
  productName?: string
  /**
   * Handoff 73 §9.5.1: a pack of a bulk product (`targetType: "PRODUCTS"`, `targetId` = the product).
   * Pack targets also carry `presentationName`, `baseQuantity` (base unit, never divided here) and
   * `productName`; other targets carry none of them.
   */
  presentationId?: string
  presentationName?: string
  baseQuantity?: number
}

interface PromotionCustomer {
  id: string
  customerId: string
  customer?: { id: string; firstName: string; lastName: string | null } | null
}

interface PromotionPriceList {
  id: string
  globalPriceListId: string
  globalPriceList?: { id: string; name: string } | null
}

interface PromotionDayOfWeek {
  id: string
  day: DayOfWeek
}

export interface BotEligibilityRule {
  type: PromotionType
  method: PromotionMethod
  appliesTo: PromotionTargetType[] | null
  customerScopes: CustomerScope[]
  allowsPriceLists: boolean
  allowsDaysOfWeek: boolean
}

export interface BotEligibilityCapabilities {
  rules: BotEligibilityRule[]
}

export interface PromotionResponse {
  botEligible: boolean
  id: string
  title: string
  type: PromotionType
  method: PromotionMethod
  status: PromotionStatus
  startDate: string | null
  endDate: string | null
  customerScope: CustomerScope
  discountType: DiscountType | null
  discountValue: number | null
  minPurchaseAmountCents: number | null
  appliesTo: PromotionTargetType | null
  buyQuantity: number | null
  getQuantity: number | null
  getDiscountPercent: number | null
  buyTargetType: PromotionTargetType | null
  getTargetType: PromotionTargetType | null
  targetItems: PromotionTargetItem[]
  customers: PromotionCustomer[]
  priceLists: PromotionPriceList[]
  daysOfWeek: PromotionDayOfWeek[]
  /** Server-owned cap. `null` = unlimited. Never derived on the client. */
  maxProductUnits: number | null
  /** Server-owned ledger consumption (integer >= 0). Response-only. */
  consumedProductUnits: number
  /** Server-owned remaining count. `null` iff `maxProductUnits === null`. */
  remainingProductUnits: number | null
  createdAt: string
  updatedAt: string
}

// ── Payload Types ──────────────────────────────────────────────────────────────

interface PromotionTargetItemPayload {
  targetType: PromotionTargetType
  targetId: string
  /** Handoff 73 §9.5.1: only BUY_X_GET_Y, with `targetType: "PRODUCTS"`. */
  presentationId?: string
}

interface PromotionAdvancedTargetItemPayload {
  targetId: string
  /** Handoff 73 §9.5.1: only with `buyTargetType` / `getTargetType` = `"PRODUCTS"`. */
  presentationId?: string
}

export type CreatePromotionPayload =
  | CreateProductDiscountPayload
  | CreateOrderDiscountPayload
  | CreateBuyXGetYPayload
  | CreateAdvancedPayload

interface CreatePromotionBase {
  botEligible?: boolean
  title: string
  method: PromotionMethod
  startDate?: string
  endDate?: string
  customerScope?: CustomerScope
  customerIds?: string[]
  priceListIds?: string[]
  daysOfWeek?: DayOfWeek[]
  /** Optional finite cap. `null` = unlimited. Omit on update to preserve. */
  maxProductUnits?: number | null
}

export interface CreateProductDiscountPayload extends CreatePromotionBase {
  type: 'PRODUCT_DISCOUNT'
  discountType: DiscountType
  discountValue: number
  appliesTo: PromotionTargetType
  targetItems?: PromotionTargetItemPayload[]
}

export interface CreateOrderDiscountPayload extends CreatePromotionBase {
  type: 'ORDER_DISCOUNT'
  discountType: DiscountType
  discountValue: number
  minPurchaseAmountCents?: number
}

export interface CreateBuyXGetYPayload extends CreatePromotionBase {
  type: 'BUY_X_GET_Y'
  buyQuantity: number
  getQuantity: number
  getDiscountPercent: number
  appliesTo?: PromotionTargetType
  targetItems?: PromotionTargetItemPayload[]
}

export interface CreateAdvancedPayload extends CreatePromotionBase {
  type: 'ADVANCED'
  buyQuantity: number
  getQuantity: number
  getDiscountPercent: number
  buyTargetType?: PromotionTargetType
  getTargetType?: PromotionTargetType
  buyTargetItems?: PromotionAdvancedTargetItemPayload[]
  getTargetItems?: PromotionAdvancedTargetItemPayload[]
}

export type UpdatePromotionPayload = Partial<Omit<CreatePromotionPayload, 'type'>>

// ── Form State ─────────────────────────────────────────────────────────────────

export interface PromotionTargetItemFormEntry {
  targetId: string
  name: string
  /**
   * Optional session-only context for variant entries: the parent product id.
   * Survives within a creation → same-session edit cycle so chips can show
   * product context across multiple products. Stripped from the create/update
   * payload by `toCreatePayload`/`toUpdatePayload` — never reaches the backend.
   */
  productId?: string
  /** Optional parent product display name for chip rendering. Session-only. */
  productName?: string
  /**
   * Handoff 73 §9.5.1: the pack of a bulk product this entry stands for (`targetId` is the
   * product). Sent only by BUY_X_GET_Y and ADVANCED; discount promotions never send it.
   */
  presentationId?: string
  /** Session-only: the product is sold in bulk, so «Lleva X paga Y» needs one of its packs. */
  soldInBulk?: boolean
}

export interface PromotionFormState {
  botEligible: boolean
  // Shared
  title: string
  type: PromotionType
  method: PromotionMethod
  // Discount fields (PRODUCT_DISCOUNT, ORDER_DISCOUNT)
  discountType: DiscountType | ''
  discountValue: number
  // PRODUCT_DISCOUNT
  appliesTo: PromotionTargetType | ''
  targetItems: PromotionTargetItemFormEntry[]
  // ORDER_DISCOUNT
  hasMinPurchase: boolean
  minPurchaseAmountCents: number
  // BUY_X_GET_Y / ADVANCED
  buyQuantity: number
  getQuantity: number
  getDiscountPercent: number
  // ADVANCED
  buyTargetType: PromotionTargetType | ''
  buyTargetItems: PromotionTargetItemFormEntry[]
  getTargetType: PromotionTargetType | ''
  getTargetItems: PromotionTargetItemFormEntry[]
  // Conditions
  hasVigencia: boolean
  startDate: string
  endDate: string
  customerScope: CustomerScope
  customerIds: string[]
  hasPriceLists: boolean
  priceListIds: string[]
  hasDaysOfWeek: boolean
  daysOfWeek: DayOfWeek[]
  // Capacity (PCA-1)
  /** Tri-state intent: omit key / explicit null / positive integer. */
  capacityMode: PromotionCapacityMode
  /** The entered limit when limited; the server value for context otherwise. */
  maxProductUnits: number | null
  /** Server-owned consumption, read-only context for the limit guard. */
  consumedProductUnits: number
  /** Server-owned remaining, read-only context. Never derived. */
  remainingProductUnits: number | null
}

// ── Label & Color Constants ────────────────────────────────────────────────────

export const PROMOTION_TYPE_LABELS: Record<PromotionType, string> = {
  PRODUCT_DISCOUNT: 'Descuento en productos',
  ORDER_DISCOUNT: 'Descuento en el pedido',
  BUY_X_GET_Y: '2x1, 3x2 o similares',
  ADVANCED: 'Promoción avanzada',
}

export const PROMOTION_METHOD_LABELS: Record<PromotionMethod, string> = {
  AUTOMATIC: 'Automático',
  MANUAL: 'Manual',
}

export const PROMOTION_STATUS_LABELS: Record<PromotionStatus, string> = {
  ACTIVE: 'Activa',
  SCHEDULED: 'Programada',
  ENDED: 'Finalizada',
}

export const PROMOTION_STATUS_COLORS: Record<PromotionStatus, string> = {
  ACTIVE: 'green',
  SCHEDULED: 'blue',
  ENDED: 'gray',
}

export const DAY_OF_WEEK_LABELS: Record<DayOfWeek, string> = {
  MONDAY: 'Lunes',
  TUESDAY: 'Martes',
  WEDNESDAY: 'Miércoles',
  THURSDAY: 'Jueves',
  FRIDAY: 'Viernes',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo',
}
