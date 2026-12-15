import type { SaleMoveLink } from './sale-move.types'
import type { CustomerAddress } from '@/features/POS/customers/interfaces/customer.types'
import type { PetSpecies, PetStatus } from '@/features/POS/customers/pets/pet.types'

import type {
  PAYMENT_METHOD,
  SALE_CANCELLATION_REASON,
  SALE_DELIVERY_STATUS,
  SALE_DETAIL_PAYMENT_METHOD,
  SALE_PAYMENT_STATUS,
  SALE_STATUS,
  SALE_TIMELINE_EVENT_TYPE,
} from '../constants/sale.constants'
import type {
  PendingRefundRow,
  RefundDeductionEntry,
  RefundDestination,
  RefundDestinationInput,
} from './pending-refund.types'
import type { ManualPriceApprovalFields } from './approval.types'
import type { BulkLineFields, LineQuantityBody } from '../utils/bulkLine.utils'
import type { BulkDisplayUnit, ProductPresentation } from '@/features/POS/products/interfaces/bulk.types'
import type { SaleShippingAddressSnapshot } from './sale-shipping-address.schema'
import type {
  OrderChargeResponseFields,
  SaleOrderBlock,
} from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { z } from 'zod'

// Union types below are derived from the matching `as const` object in
// `constants/sale.constants.ts` (sdd/magic-string-constants slice 3). The
// const is the single source of truth — any value-level change happens there
// and the type follows automatically. Call sites should still import the
// TYPE from this file and the VALUES from the constants file (no import
// aliasing; SCREAMING_SNAKE value + PascalCase type coexist).
//
// GUARDRAIL: SaleStatus now includes 'CANCELED' (ONE L). It is intentionally
// a SEPARATE module-scoped string from admin/employees' 'CANCELLED' (TWO
// L's). Per-module constants prevent the cross-module homonym bug.

export type SaleStatus = (typeof SALE_STATUS)[keyof typeof SALE_STATUS]
export type SaleCurrency = 'MXN'
export type PriceSource = 'default' | 'price_list' | 'custom'
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD]
/** What the POS charge may send as a tender: every method but `credit` (debt is what stays unpaid). */
export type NonCreditPaymentMethod = Exclude<PaymentMethod, 'credit'>
/**
 * Catalog categories (and the delivery-stop tenders). Handoff 74 §8.4: `store_credit` is a fixed
 * tender, never a catalog category, so it stays out of here. The owner said yes to it in abonos
 * (§13-12, «Diferencias (T4)» 5) and it is implemented: «Registrar pago» and «Cobrar todo» use
 * `ChargePaymentEntry` / `NonCreditPaymentMethod`; only the delivery stop refuses it.
 */
export type CollectionPaymentMethod = Exclude<NonCreditPaymentMethod, 'store_credit'>
export type SalePaymentStatus = (typeof SALE_PAYMENT_STATUS)[keyof typeof SALE_PAYMENT_STATUS]
export type SaleDeliveryStatus =
  // sdd delivery-routes S1a — REQ-SALES-DR-001: derived from the matching
  // `as const` object in `constants/sale.constants.ts` so adding `SHIPPED`
  // to the const widens this type automatically. The literal `SaleDeliveryStatus`
  // type now accepts `'PENDING' | 'SHIPPED' | 'DELIVERED' | 'NOT_APPLICABLE'`.
  // The `as const` shape is the single source of truth — call sites that need
  // the LITERAL value import the const; call sites that need the TYPE import
  // this.
  (typeof SALE_DELIVERY_STATUS)[keyof typeof SALE_DELIVERY_STATUS] // 'NOT_APPLICABLE' = instant-delivery (e.g. take-away); NOT "unknown".

/**
 * Discriminator used by `SaleTimelineEvent` for its `type` field.
 * Each value maps to a distinct payload shape (see the discriminated
 * union below).
 */
export type SaleTimelineEventType =
  (typeof SALE_TIMELINE_EVENT_TYPE)[keyof typeof SALE_TIMELINE_EVENT_TYPE] // 'COMMENT' carries its own payload (actor + commentId + body); the other three are register-event shapes.

// advanced-promotion-type WU-B — single source of truth for the rewardKind
// literal that surfaces on both SaleItem (draft) and SaleDetailItem
// (confirmed). The (string & {}) intersection keeps literal autocomplete at
// the call site while tolerating unknown runtime strings the backend may add
// in future reward families (forward-compat without churn).
export type SaleRewardKind = 'buy_x_get_y' | 'advanced' | (string & {}) | null

interface SaleActorRef {
  id: string
  name: string
}

export interface SalesListCounts {
  all: number
  pendingPayments: number
  notDelivered: number
  /** Handoff 28 §2.2: overdue sales (customer-wide); absent on older payloads → feature hidden. */
  overdue?: number
}

/** Handoff 28 §2.1: one line of a GET /sales row's product preview (line snapshot names). */
export interface SaleRowItemPreview {
  productName: string
  variantName: string | null
  quantity: number
}

export interface SalesListPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface ConfirmedSaleRow {
  id: string
  folio: string | null
  status: SaleStatus
  paymentStatus: SalePaymentStatus | null
  deliveryStatus: SaleDeliveryStatus
  totalCents: number
  debtCents: number
  confirmedAt: string | null
  dueDate: string | null
  customer: SaleActorRef | null
  cashier: SaleActorRef
  seller: SaleActorRef | null
  paymentMethods: SaleDetailPaymentMethod[]
  // odd sale-address-change-notice: sale-time snapshot with its source status; null without
  // one. Optional so rows from before the field still type-check.
  shippingAddress?: SaleShippingAddressSnapshot | null
  /** BE handoff 24 §1: the pay-in-store hold; null without one, absent on older payloads. */
  hold?: SaleHold | null
  /**
   * Where the sale was made (BE handoff 24 §1, T5: always present on GET /sales rows). Optional only
   * for older payloads, where the list infers ONLINE from a hold (only bot sales have one).
   */
  channel?: SaleChannel
  /** BE handoff 24 §1 (T5): `null` unless cancelled; HOLD_EXPIRED is the deadline sweep's cancel. */
  cancelReason?: SaleDetailCancelReason | null
  /** Handoff 74 §3 (T1): who cancelled it; `null` unless cancelled or cancelled before T1, absent on older payloads. */
  canceledVia?: SaleCanceledVia | null
  /**
   * Handoff 28 §2.1: at most 3 lines in creation order. Optional so older payloads and fixtures
   * still type-check; absent → no preview.
   */
  itemsPreview?: SaleRowItemPreview[]
  /** Handoff 28 §2.1: number of lines (not units); «+N más» is `itemsCount - itemsPreview.length`. */
  itemsCount?: number
  /** Handoff 70 §8.3: some line misses stock taken by another sale; always present on T2 rows. */
  hasStockShortage?: boolean
}

/** Handoff 70 §8.5: answer of `POST /sales/:id/stock/re-reserve`. */
export interface SaleStockReReserveResponse {
  saleId: string
  hasStockShortage: boolean
  reReserved: Array<{ productId: string; variantId: string | null; quantity: number }>
}

/** Handoff 70 §3: what the charge did with the stock (`AT_DELIVERY` = reserved; deducts on delivery). */
export type SaleStockMode = 'AT_SALE' | 'AT_DELIVERY'

/** `POS` rung at the counter, `ONLINE` a chatbot sale. */
export type SaleChannel = 'POS' | 'ONLINE'

// ─── BE handoff 24: pay-in-store hold («Apartado») ────────────────────────────────────

/** `0` nothing sent yet, `1` reminder stage done, `2` hold over (set by the sweep). */
export type SaleHoldStage = 0 | 1 | 2

/** `hold` on GET /sales/:id and on every GET /sales row; the object stays on the sale as history. */
export interface SaleHold {
  /** Always `IN_STORE` when the hold exists. */
  paymentIntent: 'IN_STORE'
  /** The deadline (UTC ISO); render it in the sucursal time zone. */
  expiresAt: string
  /** `expiresAt − 3 h`, or `null` when the hold is 3 h or shorter. */
  reminderAt: string | null
  stage: SaleHoldStage
  /** Send it back as `expectedVersion` when editing. */
  version: number
  /** hold-expire-now L5: `= canceledAt`, only when the expiry (sweep or «Vencer apartado ahora») cancelled the sale. */
  expiredAt?: string | null
}

/** Body of `PATCH /sales/:id/hold` (§2): ISO 8601 with time and offset, in the future. */
export interface UpdateSaleHoldPayload {
  expiresAt: string
  /** The `hold.version` shown to the user. */
  expectedVersion: number
}

/** Body of `POST /sales/:id/hold/expire` (BE handoff 24 §6). */
export interface ExpireSaleHoldPayload {
  /** The `hold.version` shown to the user. */
  expectedVersion: number
}

/** §6: what the expiry did, the same decision as the automatic sweep. */
export type SaleHoldExpireOutcome = 'CANCELLED' | 'REVIEW' | 'SETTLED'

/** §6 response: the full sale detail plus `outcome` (null when the server sends an unknown one). */
export interface ExpireSaleHoldResponse {
  sale: SaleDetail
  outcome: SaleHoldExpireOutcome | null
}

// sdd customer-sales-history S1 (handoff §2.5): folio/paymentStatus/confirmedAt
// may be null in production ConfirmedSaleRow rows. Callers guard nulls before
// passing to shared formatters; formatters keep their non-null/string contracts.

// sdd customer-sales-history S1: SaleListSummarySchema is the runtime validation
// boundary for the newly deployed mandatory summary block. All three fields are
// required and must be integers per backend contract §2.6. The Zod schema is
// consumed by the S2 composable; this file keeps the type as the shared wire contract.
export const SaleListSummarySchema = z.object({
  salesCount: z.number().int(),
  totalSoldCents: z.number().int(),
  outstandingDebtCents: z.number().int(),
  // Handoff 28 §2.2: optional so an older backend still parses; absent → the feature is hidden.
  averageTicketCents: z.number().int().optional(),
  overdueDebtCents: z.number().int().optional(),
  /** `"YYYY-MM-DD"`, the due day the row shows; format it like the row's due date (§3). */
  oldestOverdueDueDate: z.string().nullable().optional(),
})

export type SaleListSummary = z.infer<typeof SaleListSummarySchema>

// Totals of every sale the current filters match, not only the page (count === pagination.total).
// debtCents counts a canceled sale as 0, like the Deuda cells. Optional until every backend sends it.
export interface SalesListFilterSummary {
  count: number
  totalCents: number
  debtCents: number
}

// sdd customer-sales-history S1 (design §3.1): required summary from the backend.
export interface ConfirmedSalesListResponse {
  data: ConfirmedSaleRow[]
  pagination: SalesListPagination
  counts: SalesListCounts
  summary: SaleListSummary
  filterSummary?: SalesListFilterSummary
}

// sdd customer-sales-history S1: the typed subset of ListSalesParams used for the
// customer-history query. Always sends page, limit, sortBy, sortOrder; never sends
// status or customerIncludeNull.
export type CustomerSalesHistoryParams = Required<
  Pick<ListSalesParams, 'page' | 'limit' | 'sortBy' | 'sortOrder'>
> & { q?: string }

// Handoff 28 §4: GET /customers/:customerId/sales-monthly — exactly `months` entries, oldest first,
// zero months included; `month` is the local month `"YYYY-MM"`.
export const CustomerSalesMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  saleCount: z.number().int(),
  totalCents: z.number().int(),
})
export type CustomerSalesMonth = z.infer<typeof CustomerSalesMonthSchema>

export const CustomerSalesMonthlyResponseSchema = z.object({
  customerId: z.string(),
  timeZone: z.string(),
  months: z.array(CustomerSalesMonthSchema),
})
export type CustomerSalesMonthlyResponse = z.infer<typeof CustomerSalesMonthlyResponseSchema>

export type SaleDetailPaymentMethod =
  (typeof SALE_DETAIL_PAYMENT_METHOD)[keyof typeof SALE_DETAIL_PAYMENT_METHOD] // UPPERCASE — distinct from PaymentMethod (LOWERCASE). Two different backend contracts.

export type SaleCommentErrorCode =
  | 'COMMENT_NOT_FOUND'
  | 'COMMENT_AUTHOR_FORBIDDEN'
  | 'SALE_NOT_FOUND'
  // ODD move-sale T3 (doc 79 §11): 422, a MOVED sale takes no comments.
  | 'SALE_MOVED'

/** Handoff 73 §9.2: detail lines carry the bulk fields too (`quantity` in grams on a weight line). */
export interface SaleDetailItem extends Omit<BulkLineFields, 'quantity' | 'unitPriceCents'> {
  productName: string
  variantName: string | null
  imageUrl: string | null
  unitPriceCents: number
  quantity: number
  discountCents: number
  subtotalCents: number
  // Traceability snapshot — populated by the backend at confirm time.
  // All fields are nullable: only populated when the cashier overrode
  // price or applied a line discount.
  originalPriceCents?: number | null
  priceSource?: PriceSource | null
  appliedPriceListId?: string | null
  discountType?: 'amount' | 'percentage' | null
  discountValue?: number | null
  discountAmountCents?: number | null
  discountTitle?: string | null
  prePriceCentsBeforeDiscount?: number | null
  // buy-x-get-y-promotion: 'buy_x_get_y' = this line was the free unit of a
  // BXGY promo (the line itself is the reward). Null/absent = regular line.
  // advanced-promotion-type WU-B: also accepts 'advanced' for ADVANCED promo
  // reward lines; the union widens to SaleRewardKind for forward-compat with
  // future reward kinds. Pre-deploy backend responses omit the field;
  // optional + nullable keeps backward compat so old payloads still parse.
  rewardKind?: SaleRewardKind
  rewardDiscountPercent?: number | null
  // bxgy-promotion-followups REQ-7: line-level promotion trace. Non-null =
  // the line carries a promotion (BXGY or otherwise) and the details
  // surface MUST render a promo-name chip through `SaleItemBadges`.
  // Optional + nullable keeps pre-deploy confirmed-sale responses parsing.
  promotionId?: string | null
  /** Handoff 27 §6: the line's pet («Para: <nombre>»); absent on responses from before the field. */
  pet?: SaleLinePet | null
  /**
   * Handoff 67 (zero-price-lines S8): who approved this line at $0.00 and why, as on the draft.
   * `null` on every other line; absent on sales from before the field.
   */
  zeroPriceApproval?: SaleLineZeroPriceApproval | null
  /** Handoff 70 §3: units this line holds reserved (0 once delivered or cancelled, and on AT_SALE). */
  reservedQuantity?: number
  /** Handoff 70 §8.3: units another sale took with a manager PIN, still missing. */
  stockShortageQuantity?: number
}

/**
 * Handoff 27 §6: `id`, `name`, `species` are the snapshot of the assignment; `status` is the pet's
 * current one. `id` and `status` are null only when the customer (and so the pet) was deleted.
 */
export interface SaleLinePet {
  id: string | null
  name: string
  species: PetSpecies
  status: PetStatus | null
}

/** Handoff 27 §8: draft-route errors of the line pet. */
export type SaleLinePetErrorCode =
  | 'PET_NOT_FOUND'
  | 'PET_CUSTOMER_MISMATCH'
  | 'PET_ARCHIVED'
  | 'SALE_ITEM_NOT_FOUND'

/** `PUT /sales/drafts/:id/items/:itemId/pet`: a UUID assigns, `null` clears (required). */
export interface SetSaleItemPetPayload {
  petId: string | null
}

export interface SaleDetailPayment {
  method: SaleDetailPaymentMethod
  amountCents: number
  tenderedCents: number
  changeCents: number
  reference: string | null
  paidAt: string
  /**
   * Server-assigned identifier for the payment row, required so the cashier
   * can edit the reference via `PATCH /sales/:saleId/payments/:paymentId/reference`
   * (REQ-NEW-6, backend §7.4). The key is backend-owned and must never be
   * derived or fabricated client-side.
   */
  paymentId: string
  // sdd custom-payment-methods S4A (REQ-CAT-003): 3 optional catalog snapshot
  // fields. Absent in legacy rows; present when the backend wrote a
  // `metadataJson.catalog` snapshot for the row at confirm time.
  paymentMethodId?: string
  paymentMethodName?: string
  paymentMethodSubtitle?: string | null
  /**
   * Handoff 76 §9.7 «Detalle de venta» (backend fb1d54d7): another branch's store-credit part names its
   * branch (`branchName` "" when that branch no longer exists); `null` for this branch's part and every
   * other method. Absent on an older backend (= unknown). Read it through `storeCreditSourceOf`.
   */
  storeCreditSource?: { tenantId: string; branchName: string } | null
}

export type SaleTimelineEvent =
  | {
      type: 'SALE_REGISTERED'
      at: string
      actor: SaleActorRef | null
      register: string
    }
  | {
      type: 'PAYMENT_RECEIVED'
      at: string
      actor: SaleActorRef | null
      register: string
      method: SaleDetailPaymentMethod
      amountCents: number
      reference: string | null
      // sdd custom-payment-methods S4A (REQ-CAT-004): same 3 optional
      // catalog snapshot fields as SaleDetailPayment.
      paymentMethodId?: string
      paymentMethodName?: string
      paymentMethodSubtitle?: string
    }
  | {
      type: 'PRODUCTS_DELIVERED'
      at: string
      actor: SaleActorRef | null
      register: string
    }
  | {
      type: 'COMMENT'
      at: string
      actor: SaleActorRef
      commentId: string
      body: string
    }
  /** ODD move-sale T4 (doc 79 §7.2): the origin of a move (to where); `saleId` only with read:Sale there. */
  | {
      type: 'SALE_MOVED_OUT'
      at: string
      by: { userId: string | null; name: string | null } | null
      reason: string | null
      to: SaleTimelineMoveEnd | null
    }
  /** The new sale of a move (from where). */
  | {
      type: 'SALE_MOVED_IN'
      at: string
      by: { userId: string | null; name: string | null } | null
      reason: string | null
      from: SaleTimelineMoveEnd | null
    }

/** ODD move-sale T4: the other end of a move in a history event (doc 79 §7.2). */
export interface SaleTimelineMoveEnd {
  tenantId: string | null
  branchName: string | null
  folio: string | null
  saleId: string | null
}

export interface SaleComment {
  id: string
  saleId: string
  tenantId: string
  authorUserId: string
  body: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export class SaleCommentError extends Error {
  constructor(
    public readonly code: SaleCommentErrorCode,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'SaleCommentError'
  }
}

/** Handoff 74 §7: the sale's customer also carries «Saldo a favor» (absent = 0). */
export interface SaleDetailCustomer extends SaleActorRef {
  storeCreditBalanceCents?: number
  /** Handoff 76 §9.7: per-branch store credit (switch on + real group). Raw: `mapLinkedStoreCredit`. */
  linkedStoreCredit?: unknown
}

export interface SaleDetail {
  id: string
  folio: string
  status: SaleStatus
  /** ODD move-sale T3 (doc 79 §7, phase 4): on the origin (MOVED), where it went; null otherwise. */
  movedTo?: SaleMoveLink | null
  /** On the new sale, where it came from; null otherwise. */
  movedFrom?: SaleMoveLink | null
  channel: string
  register: string
  confirmedAt: string
  dueDate: string | null
  subtotalCents: number
  discountCents: number
  totalCents: number
  paidCents: number
  debtCents: number
  changeDueCents: number
  paymentStatus: SalePaymentStatus
  deliveryStatus: SaleDeliveryStatus
  customer: SaleDetailCustomer | null
  cashier: SaleActorRef
  seller: SaleActorRef | null
  items: SaleDetailItem[]
  payments: SaleDetailPayment[]
  timeline: SaleTimelineEvent[]
  // pos-price-list-tiers: the global price list active when the sale was
  // confirmed. Null means PUBLICO (the system default). Optional so
  // pre-existing fixtures that omit the field still type-check.
  globalPriceListId?: string | null
  /** CLIENTES-07 (handoff 52 §4): the list the sale was priced with (default list when none). */
  priceList?: { id: string; name: string } | null
  // T20 (handoff 06, «Cancelled sale detail»): null / [] on a confirmed sale.
  // `parseSaleDetail` always fills them; optional so older fixtures type-check.
  canceledAt?: string | null
  cancelReason?: SaleDetailCancelReason | null
  /** D8 (handoff 58): the free-text note written when cancelling; null without one. */
  cancelNote?: string | null
  /**
   * Null when the user who cancelled no longer exists, and for a HOLD_EXPIRED cancellation (the
   * system cancelled it: show «Sistema», see `saleCanceledByLabel`).
   */
  canceledBy?: SaleActorRef | null
  /**
   * Handoff 74 §3 (T1): the channel that cancelled the sale. `parseSaleDetail` fills null when
   * absent, unknown, not cancelled or cancelled before T1; optional so older fixtures type-check.
   */
  canceledVia?: SaleCanceledVia | null
  /** Oldest first, fully returned ones (`outstandingCents: 0`) included. */
  refunds?: SaleDetailRefund[]
  // odd sale-address-change-notice: sale-time snapshot with its source status. `parseSaleDetail`
  // fills null when absent; optional so older fixtures type-check.
  shippingAddress?: SaleShippingAddressSnapshot | null
  /** Handoff 23 §3: the quotation this sale came from; absent when it did not come from one. */
  quotationId?: string
  /**
   * Handoff 46 §5: that quotation's folio (`C-YYYYMM-NNNNNN`); null for a legacy quotation without
   * folio. `parseSaleDetail` fills null when absent or malformed; optional so older fixtures type-check.
   */
  quotationFolio?: string | null
  /** BE handoff 24 §1: the pay-in-store hold. `parseSaleDetail` fills null when absent. */
  hold?: SaleHold | null
  /** Handoff 70 §3: captured at the charge; absent on older payloads (= AT_SALE). */
  stockMode?: SaleStockMode
  /** Handoff 70 §8.3: some line has `stockShortageQuantity > 0`. */
  hasStockShortage?: boolean
  /** Shipping-zones T7: `PICKUP` (store pickup) / `DELIVERY` on bot sales; absent on POS sales. */
  fulfillmentMode?: 'DELIVERY' | 'PICKUP'
}

/** One refund obligation of a cancelled sale: the pending-list row without `saleId`. */
export type SaleDetailRefund = Omit<PendingRefundRow, 'saleId'>

// ─── PCA-3 (promotion-capacity-alerts): full sale cancellation ───────────────
//
// Backend guide §§2.1, 2.8–2.9. `POST /sales/:saleId/cancel` guarded by the
// exact `delete:Sale` permission. The body is mandatory and validated against
// the five-value enum; the response reports the monetary refund plus the exact
// restocked lines (stock and promotion-capacity restoration happen server-side,
// once per sale, and are idempotent with a server-derived key). The frontend
// NEVER sends `idempotency-key` here.

export type SaleCancellationReason =
  (typeof SALE_CANCELLATION_REASON)[keyof typeof SALE_CANCELLATION_REASON]

/**
 * BE handoff 24 §4: the deadline sweep cancels an unpaid hold with this reason. Staff and the bot
 * cannot choose it (the API rejects it), so it is NOT part of `SaleCancellationReason` (the body of
 * the staff cancel): it only appears on a read sale.
 */
export const SALE_HOLD_EXPIRED_REASON = 'HOLD_EXPIRED' as const

/** Every reason a read sale can carry: the staff ones plus the system HOLD_EXPIRED. */
export type SaleDetailCancelReason = SaleCancellationReason | typeof SALE_HOLD_EXPIRED_REASON

/** Handoff 74 §3.2 kinds of `deductions[]` (never «descuentos» in the API). */
export type SaleRefundDeductionKind = 'SHIPPING' | 'PERCENT' | 'MANUAL'

/**
 * Handoff 74 §3.2 / L2: one item of `deductions[]` in `POST /sales/:id/cancel`. Sent only when the
 * list differs from the expected one; each changed or added item carries its `reason` (1–500).
 * Doc 74 «Diferencias (T2)» #2: SHIPPING and PERCENT amounts are always computed by the server (a
 * sent amount is ignored), so they carry none; MANUAL carries its amount (≥ 1) and an optional note.
 */
export type SaleCancelDeductionInput =
  | { kind: 'SHIPPING'; reason?: string }
  | { kind: 'PERCENT'; percent: number; reason?: string }
  | { kind: 'MANUAL'; amountCents: number; note?: string; reason?: string }

/** L3: an expected deduction removed when cancelling, with its reason. */
export interface SaleCancelRemovedDeduction {
  kind: SaleRefundDeductionKind
  reason: string
}

/** The refund choices of the cancel dialog (handoff 74 §3, §3.2, L3). Each is optional. */
export interface SaleCancelRefundChoice {
  deductions?: SaleCancelDeductionInput[]
  removedDeductions?: SaleCancelRemovedDeduction[]
  /** §3 / §5.5: absent = no destination, paid at the counter. */
  refundDestination?: RefundDestinationInput | null
}

export interface SaleCancellationRequest extends SaleCancelRefundChoice {
  reason: SaleCancellationReason
  /** D8 (handoff 58): optional free text, ≤ 500 characters; a blank note is never sent. */
  cancelNote?: string | null
}

/** Handoff 74 §3.2 / §4.1: why `POST /sales/:id/cancel` would refuse now. */
export type SaleCancelBlockReason = 'CANCELED' | 'NOT_CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'SHIPMENT_ACTIVE'

/** What the branch policy suggests (`expectedDeductions[]`). */
export interface SaleCancelExpectedDeduction {
  kind: 'SHIPPING' | 'PERCENT'
  amountCents: number
  percent: number | null
}

/** Handoff 74 §3.2: `GET /sales/:id/cancel-preview` (permission `delete:Sale`). */
export interface SaleCancelPreview {
  cancellable: boolean
  /** An unknown future value is kept as a string and read as a generic block. */
  cancelBlockReason: SaleCancelBlockReason | (string & {}) | null
  paidCents: number
  expectedDeductions: SaleCancelExpectedDeduction[]
  expectedNetCents: number
  policy: { type: 'NONE' | 'SHIPPING' | 'PERCENT'; percent: number | null } | null
}

interface SaleCancellationRestockedItem {
  productId: string
  variantId: string | null
  quantity: number
}

/**
 * Handoff 74 §1/§3: `BOT` the customer by WhatsApp (also when their request is approved), `POS`
 * the staff (also «Vencer apartado ahora»), `SYSTEM` the hold deadline sweep.
 */
export type SaleCanceledVia = 'BOT' | 'POS' | 'SYSTEM'

/**
 * Handoff 74 §5.1: one source for the refund types, `pending-refund.types.ts` (the §5.1 object);
 * these names stay for the cancel response. `byUser: null` = the branch policy, applied when
 * cancelling. The destination never carries the full CLABE; `null` = paid at the counter.
 */
export type SaleRefundDeduction = RefundDeductionEntry
export type SaleRefundDestination = RefundDestination

/** Handoff 74 §3: the refund the cancellation created (one per sale since T1). */
export interface SaleCancellationRefund {
  refundId: string
  grossCents: number
  deductions: SaleRefundDeduction[]
  netCents: number
  remainingCents: number
  destination: SaleRefundDestination | null
}

export interface SaleCancellationResponse {
  saleId: string
  status: 'CANCELED'
  /** Handoff 74 §3: stays, `= refund.grossCents`. */
  refundedCents: number
  restockedItems: SaleCancellationRestockedItem[]
  canceledAt: string
  /** Handoff 74 §3 (T1): `POS` for a staff cancellation. Optional: absent before T1. */
  canceledVia?: SaleCanceledVia
  /**
   * Handoff 74 §3 (T1): the refund summary. Optional (absent before T1); `null` assumed when
   * nothing was paid (the contract does not say; see the T1 report).
   */
  refund?: SaleCancellationRefund | null
}

export interface ListSalesParams {
  page?: number
  limit?: number
  sortBy?: 'confirmedAt' | 'totalCents' | 'createdAt' | 'debtCents'
  sortOrder?: 'asc' | 'desc'
  q?: string
  status?: SaleStatus[] // 'CANCELED' (one L) is now part of the SaleStatus union (sdd/magic-string-constants slice 3).
  paymentStatus?: SalePaymentStatus[]
  paymentMethod?: SaleDetailPaymentMethod[]
  deliveryStatus?: SaleDeliveryStatus[]
  folio?: string[]
  confirmedFrom?: string
  confirmedTo?: string
  dueDateFrom?: string
  dueDateTo?: string
  totalMin?: number
  totalMax?: number
  debtMin?: number
  debtMax?: number
  customerIncludeNull?: boolean
  dueDateIncludeNull?: boolean
  paymentMethodIncludeNull?: boolean
  cashierUserId?: string
  customerId?: string[]
  /** Handoff 28 §2.3: only overdue sales; sent as the string "true" only when set. */
  overdue?: boolean
}

export interface LegacyChargePayload {
  method: PaymentMethod
  amountCents: number
  /** Optional ISO date string for debt due date (per backend §8). Frontend
   *  validates `>= today` before sending. Omit to let backend apply default. */
  dueDate?: string
  // sdd custom-payment-methods S4A (REQ-CAT-002): same field as PaymentEntry
  // because PaymentModal.buildPayload() flattens a single-entry custom charge
  // into the legacy single-payment shape (backend §7.1 accepts paymentMethodId
  // in BOTH shapes).
  paymentMethodId?: string
  /** Charge-time "para entrega" flag (pos-sale-delivery CAP-DLV-1). Omit
   *  when off; `true` births the sale as `deliveryStatus: 'PENDING'`. The
   *  legacy single-payment branch and the multi-payment branch both spread
   *  this flag into the wire payload only when the toggle is ON. Omission
   *  preserves byte-identical legacy charges (backend treats absent as `false`). */
  delivery?: boolean
  /** Optional explicit Caja session link (T6/S3). Present ONLY when the cashier
   *  selected an own/OPEN session; omitted entirely for a legacy unbound charge
   *  (no key, no `null`, no empty string). Null/empty/non-UUID values are
   *  rejected by the backend with `INVALID_CASH_SESSION_ID`, so the modal never
   *  sends them. The link is never nested inside `payments`. */
  cashSessionId?: string
}

export interface PaymentEntry {
  method: CollectionPaymentMethod
  amountCents: number
  reference?: string
  // sdd custom-payment-methods S4A (REQ-CAT-001): optional UUID of the
  // catalog method. Present ONLY for custom tiles; omitted for legacy/fixed
  // entries so the wire payload stays byte-identical. See design §1.3.
  paymentMethodId?: string
}

/**
 * Handoff 74 §8.4: a tender of the POS charge (`POST /sales/drafts/:id/charge`), which may also be the
 * fixed `store_credit` (never with a paymentMethodId). Debt payments and collections keep
 * `PaymentEntry` (store credit in abonos is still «a confirmar», §13-12).
 */
export interface ChargePaymentEntry extends Omit<PaymentEntry, 'method'> {
  method: NonCreditPaymentMethod
  /**
   * Handoff 76 §9.7 (linked-customers T3b): a `store_credit` part taken from another linked branch.
   * Only on store credit, only for another branch (this branch's part goes without it), each branch
   * at most once. Absent on every other tender: the body stays as before.
   */
  sourceTenantId?: string
}

interface MultiPaymentChargePayload {
  payments: ChargePaymentEntry[]
  /** Optional ISO date string for debt due date (per backend §8). */
  dueDate?: string
  /** Charge-time "para entrega" flag (pos-sale-delivery CAP-DLV-1). Same
   *  contract as `LegacyChargePayload.delivery` — omit when off, `true`
   *  when the toggle is ON. See that field for the full rationale. */
  delivery?: boolean
  /** Optional explicit Caja session link (T6/S3). Same contract as
   *  `LegacyChargePayload.cashSessionId`: present only for an explicit
   *  selection, omitted for a legacy unbound charge. */
  cashSessionId?: string
}

export type ChargeSalePayload = (
  | (LegacyChargePayload & { payments?: never })
  | (MultiPaymentChargePayload & { method?: never; amountCents?: never })
) & {
  /** Handoff 67 S3: approvals of the lines without price; omitted when there are none. */
  unpricedLineApprovals?: UnpricedLineApprovalEntry[]
  /**
   * Handoff 70 §8.2: a manager authorizes selling stock held by deferred sales. Built only by the
   * approval dialog at send time; the PIN is blanked once the request ends.
   */
  reservedStockApproval?: { approverUserId: string; pin: string }
  /**
   * Handoff 72 §5.2: a manager authorizes a debt over the customer's credit limit or with overdue
   * debt. Built only at send time (dialog or the approvals held for the same charge); blanked once
   * the request ends.
   */
  creditApproval?: { approverUserId: string; pin: string }
  /** D9 (handoff 52 §2): the $0.00-total approval and its reason, added only at send time. */
  approval?: { approverUserId: string; pin: string }
  reason?: string
}

/** Handoff 72 §5.1: a WARN policy let the charge through; `openDebtCents` is the debt BEFORE it. */
export interface CreditWarning {
  reason: 'OVER_LIMIT' | 'OVERDUE'
  reasons: Array<'OVER_LIMIT' | 'OVERDUE'>
  limitCents: number | null
  openDebtCents: number
  requestedCents: number
  overdueDebtCents: number
}

/** Handoff 72 §6: the chosen due day is after the last day of the customer's credit term. */
export interface DueDateWarning {
  reason: 'BEYOND_CREDIT_TERM'
  creditDays: number
  requestedDueDate: string
  maxDueDate: string
}

/**
 * Body of `PATCH /sales/:saleId/payments/:paymentId/reference` (REQ-NEW-1).
 * `null` clears the previously stored reference. An empty string is NOT
 * a valid wire value — the slideover normalizes empty input to `null`
 * before invoking the mutation (`normalizeReferenceInput`).
 */
export interface UpdatePaymentReferencePayload {
  reference: string | null
}

/**
 * Response shape of the reference-edit PATCH (REQ-NEW-1, backend §7.4).
 * Mirrors the payment row that was updated so the detail cache can
 * be reconciled without a separate GET.
 */
export interface UpdatedPaymentReference {
  paymentId: string
  method: SaleDetailPaymentMethod
  amountCents: number
  reference: string | null
  paidAt: string
}

export interface DebtPaymentPayload {
  /** Doc 74 «Diferencias (T4)» 5: may carry `store_credit` (never with a paymentMethodId). */
  payments: ChargePaymentEntry[]
  /**
   * BE handoff 24 §3: the caller's OPEN cash session the money goes into. Sent with CASH so the
   * payment counts in that drawer; omitted (no key) for money that enters no drawer.
   */
  cashSessionId?: string
}

export interface DebtPaymentResponse {
  saleId: string
  paidCents: number
  debtCents: number
  totalCents: number
  paymentStatus: SalePaymentStatus
  paymentIds: string[]
  /** Doc 74 «Diferencias (T4)» 5: only when `store_credit` was sent — what it took and the balance left. */
  storeCreditAppliedCents?: number
  storeCreditBalanceCents?: number
  /** Handoff 76 §9.7: only when store credit of another branch was used, one row per such branch. */
  storeCreditSources?: Array<{ tenantId: string; appliedCents: number; balanceAfterCents: number }>
}

export type DebtPaymentDomainErrorCode =
  | 'SALE_NOT_FOUND'
  | 'SALE_NOT_CONFIRMABLE_FOR_PAYMENT'
  | 'NO_OUTSTANDING_DEBT'
  | 'PAYMENT_EXCEEDS_DEBT'
  | 'IDEMPOTENCY_KEY_CONFLICT'
  | 'IDEMPOTENCY_KEY_IN_FLIGHT'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  // Doc 74 «Diferencias (T4)» 5: «Registrar pago» with store credit.
  | 'STORE_CREDIT_INSUFFICIENT'
  | 'STORE_CREDIT_CUSTOMER_REQUIRED'
  | 'PAYMENT_METHOD_NOT_SUPPORTED'

/**
 * Handoff 36 §1: an order adds `shippingChargeCents`, `deliveryMethod`,
 * `fulfillmentMode` and `deliveryStatus` (and `totalCents` includes shipping);
 * a counter sale keeps the exact previous shape.
 */
export interface ChargeSaleResponse extends OrderChargeResponseFields {
  saleId: string
  folio: string
  subtotalCents: number
  discountCents: number
  totalCents: number
  paidCents: number
  debtCents: number
  changeDueCents: number
  paymentStatus: SalePaymentStatus
  confirmedAt: string
  /** Handoff 72 §5.1 / §6: absent without a warning (the response stays as before). */
  creditWarning?: CreditWarning
  dueDateWarning?: DueDateWarning
}

export type ChargeDomainErrorCode =
  | 'AMBIGUOUS_PAYMENT_SHAPE'
  | 'TOO_MANY_PAYMENTS'
  | 'CREDIT_METHOD_NOT_VALID_IN_MULTI'
  | 'PAYMENT_AMOUNT_INSUFFICIENT'
  | 'PAYMENT_METHOD_NOT_SUPPORTED'
  | 'INVALID_CREDIT_CHARGE'
  | 'PAYMENT_AMOUNT_INVALID'
  | 'CUSTOMER_REQUIRED_FOR_CREDIT'
  | 'SALE_NOT_FOUND'
  | 'SALE_ALREADY_CONFIRMED'
  | 'PRICE_OUT_OF_DATE'
  | 'STOCK_INSUFFICIENT_AT_CONFIRM'
  // Restock backorders: 409 on charge when `available + reserved` covers the sale but units are held for backorders.
  | 'STOCK_RESERVED_FOR_BACKORDER'
  // Handoff 70 §8.1: 409 when deferred sales hold the missing units (PIN flow when pinOverrideAllowed).
  | 'STOCK_RESERVED_FOR_DEFERRED_SALE'
  | 'IDEMPOTENCY_KEY_CONFLICT'
  | 'IDEMPOTENCY_KEY_IN_FLIGHT'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'SALE_NOT_CONFIRMABLE_FOR_PAYMENT'
  | 'NO_OUTSTANDING_DEBT'
  | 'PAYMENT_EXCEEDS_DEBT'
  // pos-sale-delivery S1 (CAP-DLV-2): 422 from `POST /sales/drafts/:id/charge`
  // when the cashier submits a charge with `delivery: true` against a draft
  // that has no shipping address assigned. The toggle gating (CAP-DLV-1)
  // makes this a safety-net path; the friendly inline mapping lives in
  // `salePaymentErrors.utils.ts`. TS exhaustiveness on
  // `Record<ChargeDomainErrorCode, ...>` forces the ERROR_ACTIONS entry.
  | 'SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY'
  // O1 S7: 422 on charge / confirm / cancel when the stock journal is not wired
  // into the sales service (fail closed). Never expected in a deployed build:
  // a generic error with no retry, mapped in `salePaymentErrors.utils.ts`.
  | 'SALE_STOCK_UNAVAILABLE'
  // charge-change-cap S1: 422 on charge when the change due exceeds the sum of
  // cash entries (card 1100 + cash 100 on 1000). PaymentModal blocks it first.
  | 'CHANGE_EXCEEDS_CASH_TENDERED'
  // customer-credit T1 (handoff 72 §5, §10): SalesView resolves them first (messages, manager PIN).
  | 'CREDIT_DISABLED'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'CREDIT_OVERDUE'
  // Handoff 72 §10: the charge collided with another operation on the same customer; nothing saved.
  | 'CONCURRENT_UPDATE_CONFLICT'

/** Restock backorders: advisory notice on the touched line of an add-item / PATCH response only. Never persisted. */
export type SaleItemStockWarning =
  | { code: 'STOCK_RESERVED_FOR_BACKORDER'; available: number; reserved: number }
  // Handoff 70 §8.1: the line was added although deferred sales hold the missing units.
  | { code: 'STOCK_RESERVED_FOR_DEFERRED_SALE'; available: number; reservedForDeferredSales: number }

/** Handoff 73 §9.2: a draft line may be by weight (grams, price per kg), by package or by unit. */
export interface SaleItem extends Omit<BulkLineFields, 'quantity' | 'unitPriceCents'> {
  id: string
  productId: string
  variantId: string | null
  productName: string
  variantName: string | null
  quantity: number
  unitPriceCents: number
  unitPriceCurrency: SaleCurrency
  originalPriceCents?: number | null
  priceSource?: PriceSource | null
  appliedPriceListId?: string | null
  customPriceCents?: number | null
  discountType?: 'amount' | 'percentage' | null
  discountValue?: number | null
  discountAmountCents?: number | null
  discountTitle?: string | null
  prePriceCentsBeforeDiscount?: number | null
  // promotions-in-sale: non-null = line discount came from an auto/manual promotion
  // (call veto to remove). Null/absent = seller's manual free-form discount or no discount.
  promotionId?: string | null
  // buy-x-get-y-promotion REQ-3: backend-provided NET per line. Same
  // semantics as SaleDetailItem.subtotalCents — line-level total after
  // the line discount (cashier-applied or promo-applied). The client
  // MUST render this directly and MUST NOT recompute it. Null/undefined
  // for pre-deploy draft responses (fall back to unitPrice × qty).
  subtotalCents?: number | null
  // buy-x-get-y-promotion REQ-3: BXGY reward flag. 'buy_x_get_y' = this
  // line was the free unit of a BXGY promo (the line itself is the
  // reward). Null/absent = regular line. advanced-promotion-type WU-B:
  // widened to SaleRewardKind so ADVANCED reward lines + future reward
  // families type-check. Pre-deploy draft responses omit the field;
  // optional + nullable keeps backward compat.
  rewardKind?: SaleRewardKind
  rewardDiscountPercent?: number | null
  stockWarning?: SaleItemStockWarning
  /** Handoff 27 §6: the line's pet; absent on responses from before the field. */
  pet?: SaleLinePet | null
  /**
   * Handoff 67 parte 2: a line a manager approved at $0.00 — `gift` (S4, «Regalar») or
   * `unpriced_approved` (S3, sold without price). `null` on every other line; absent before the field.
   */
  zeroPriceApproval?: SaleLineZeroPriceApproval | null
}

/** Handoff 67 parte 2: who approved a $0.00 line, as it was at approval time (never empty). */
export interface SaleLineZeroPriceApproval {
  kind: 'gift' | 'unpriced_approved'
  approverUserId: string
  approverName: string
  reason: string | null
}

/**
 * Handoff 67 S3: one manager approval per line without price, sent in `POST /sales/drafts/:id/charge`.
 * Built only at send time and its PIN blanked once the request ends (risk item 2).
 */
export interface UnpricedLineApprovalEntry {
  itemId: string
  approval: { approverUserId: string; pin: string }
  /** Optional; trimmed, 3–200 characters when present. */
  reason?: string
}

/** Handoff 67 S4: body of `POST /sales/drafts/:id/items/:itemId/gift`. */
export interface GiftSaleItemPayload {
  approval: { approverUserId: string; pin: string }
  reason?: string
}

export interface SaleDraftCustomer {
  id: string
  firstName: string
  lastName: string | null
  /**
   * Handoff 74 §7: «Saldo a favor» of the customer (drafts, PUT …/customer). Absent = 0; read it
   * through `storeCreditBalanceOf` (never trusted raw).
   */
  storeCreditBalanceCents?: number
  /**
   * Handoff 76 §9.7 (linked-customers T3b): the per-branch store credit, only with «Saldo a favor
   * compartido» on and a real link group. Raw: read it through `mapLinkedStoreCredit`.
   */
  linkedStoreCredit?: unknown
}

export interface AssignCustomerPayload {
  customerId: string
  shippingAddressId?: string | null
}

/** Handoff 27 §5.3: true only when some line really lost its pet because the customer changed. */
export type AssignCustomerResponse = Sale & { petsCleared: boolean }

export interface AssignShippingAddressPayload {
  shippingAddressId: string | null
}

export type DraftCustomerAssignmentErrorCode =
  | 'CUSTOMER_NOT_FOUND'
  | 'SHIPPING_ADDRESS_NOT_FOUND'
  | 'SHIPPING_ADDRESS_NOT_FOR_CUSTOMER'
  | 'SHIPPING_ADDRESS_REQUIRES_CUSTOMER'
  | 'SALE_NOT_DRAFT'
  | 'SALE_UPDATE_FORBIDDEN'
  /** Handoff 49 §6: 409 on PUT /sales/:id/customer with an archived customer. */
  | 'CUSTOMER_ARCHIVED'

export interface AssignSellerPayload {
  sellerUserId: string
}

export type SellerAssignmentErrorCode =
  | 'SELLER_NOT_FOUND'
  | 'SALE_NOT_FOUND'
  | 'SALE_UPDATE_FORBIDDEN'
  // 422: the sale was cancelled meanwhile; nothing was written.
  | 'SALE_CANCELED'
  // ODD move-sale T3 (doc 79 §11): 422, the sale was moved to another branch (read-only).
  | 'SALE_MOVED'

export class SellerAssignmentError extends Error {
  constructor(
    public readonly code: SellerAssignmentErrorCode,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'SellerAssignmentError'
  }
}

export interface SetDueDatePayload {
  // ISO date or null (clear)
  dueDate: string | null
}

/**
 * Shipping address snapshotted on the sale. Same shape as the customer's
 * address, but `id` is `null` once the customer deletes that address: the
 * snapshot stays complete and the id is only an optional reference.
 */
export type SaleShippingAddress = Omit<CustomerAddress, 'id'> & { id: string | null }

export interface Sale {
  id: string
  userId: string
  status: SaleStatus
  items: SaleItem[]
  customer?: SaleDraftCustomer | null
  shippingAddress?: SaleShippingAddress | null
  createdAt: string
  updatedAt: string
  // pos-price-list-tiers: identifier of the global price list active on this
  // draft. Null when the seller never assigned one (defaults to PUBLICO).
  // Optional so pre-deploy fixtures that omit the field still type-check.
  globalPriceListId?: string | null
  // promotions-in-sale: backend-owned totals. Frontend MUST render these
  // directly (do NOT recompute). All optional so pre-deploy drafts work.
  subtotalCents?: number
  discountCents?: number
  totalCents?: number
  // promotions-in-sale: applied ORDER_DISCOUNT snapshot. Null when no order
  // promo applies; undefined on pre-deploy drafts.
  appliedOrderPromotion?: AppliedOrderPromotion | null
  /** Handoff 23 §3: the quotation this draft came from; absent when it did not come from one. */
  quotationId?: string
  /** Handoff 46 §5: that quotation's folio; null for a legacy quotation without folio, absent with `quotationId`. */
  quotationFolio?: string | null
  /**
   * Handoff 35 (pos-orders-shipping slice 2): set when the draft is an order
   * («Pasar a pedido»). Optional: draft reads may not expose it yet.
   */
  deliveryMethod?: 'CARRIER' | 'OWN_ROUTE' | 'STORE_PICKUP' | null
  /**
   * Handoff 36 §5 (slice 3): the preview total of the lines. `totalCents` =
   * `merchandiseTotalCents + shippingChargeCents` (a counter draft: shipping 0,
   * total unchanged). Optional: older responses omit them.
   */
  merchandiseTotalCents?: number
  shippingChargeCents?: number
  /** Handoff 36 §5: restores order mode after a reload; `null` without a delivery method. */
  order?: SaleOrderBlock | null
  /**
   * Handoff 44 §6.4 (DRAFT responses only): promotions removed from this draft, oldest first.
   * Optional: older drafts omit it. Read through `readExcludedPromotions` (lenient).
   */
  excludedPromotions?: SaleExcludedPromotion[]
  /**
   * D18 (handoff 56 §12.2): promotions the capacity cut short on this recompute. Only DRAFT responses
   * that recomputed promotions carry entries; a plain re-read answers `[]`. Optional: older payloads
   * omit it. Read through `readPromotionNotices` (lenient).
   */
  promotionNotices?: SalePromotionNotice[]
}

/** One entry of `promotionNotices` (handoff 56 §12.2). */
export interface SalePromotionNotice {
  code: 'PROMOTION_CAPACITY_PARTIAL' | 'PROMOTION_CAPACITY_INSUFFICIENT'
  promotionId: string
  title: string
  remainingUnits: number | null
  /** PARTIAL only: units it would discount without the cap. */
  requestedUnits: number | null
  /** PARTIAL only: units discounted (= remainingUnits). */
  appliedUnits: number | null
}

/** One entry of `excludedPromotions` (handoff 44 §6.4). */
export interface SaleExcludedPromotion {
  promotionId: string
  title: string | null
  scope: 'ORDER' | 'LINE' | null
  excludedBy: { id: string; name: string } | null
  reason: string | null
  excludedAt: string | null
}

// promotions-in-sale: ORDER_DISCOUNT snapshot embedded in the Sale response.
export interface AppliedOrderPromotion {
  promotionId: string
  discountType: 'amount' | 'percentage'
  discountValue: number
  discountAmountCents: number
  discountTitle: string
  /**
   * T4g (handoff 43 §method, 44 §6.2): how it got onto the draft. MANUAL = the cashier opted it in
   * (removed without permission or reason); AUTOMATIC = delete:SalePromotion + reason; null = deleted
   * promotion. Absent on drafts from before the field.
   */
  method?: PromotionMethod
}

export type PromotionMethod = 'AUTOMATIC' | 'MANUAL' | null

// promotions-in-sale: item on the "Promociones disponibles" list returned by
// GET /sales/drafts/:id/applicable-promotions.
export interface ApplicablePromotion {
  id: string
  title: string
  type: 'PRODUCT_DISCOUNT' | 'ORDER_DISCOUNT' | 'BUY_X_GET_Y'
  // bxgy-promotion-followups REQ-4: BXGY eligibility snapshot. All optional
  // + nullable so existing pre-deploy / product/order fixtures keep parsing.
  // `eligible === false` is the only signal that disables the Aplicar control;
  // `undefined` MUST stay eligible (legacy fixtures omit this field on purpose).
  eligible?: boolean
  buyQuantity?: number | null
  getQuantity?: number | null
  // unitsNeeded: how many MORE units the seller must add to qualify for the
  // BXGY reward (rendered via the localized singular/plural hint).
  unitsNeeded?: number
  // 'MANUAL' for now — the only BXGY method exposed via "Promociones disponibles".
  method?: 'MANUAL'
}

// promotions-in-sale: response shape of GET /sales/drafts/:id/applicable-promotions.
export interface ListApplicablePromotionsResponse {
  saleId: string
  promotions: ApplicablePromotion[]
}

export interface AddItemPayload {
  productId: string
  variantId?: string | null
  /** Handoff 73 §9.1: exactly one of `quantity`, `quantityKg` (bulk) or `amountCents` (bulk). */
  quantity?: number
  quantityKg?: string
  amountCents?: number
  /** Handoff 73 §9.3: a presentation line; `quantity` is then the package count. */
  presentationId?: string
  /** Handoff 27 §5.1: absent keeps the line's pet, a UUID assigns it, `null` clears it. */
  petId?: string | null
}

// Handoff 44 §4.1: a custom-priced / manually discounted line may need `reason` + `approval`
// when its quantity changes (same fields as the manual price routes).
// Handoff 73 §9.1: the quantity is `quantity`, `quantityKg` or `amountCents` (exactly one).
export type UpdateQtyPayload = LineQuantityBody & ManualPriceApprovalFields

export interface AvailablePriceOption {
  priceListId: string
  priceListName: string
  priceCents: number
  priceDecimal: number
  currency: SaleCurrency
  isCurrent: boolean
}

export interface AvailablePricesResponse {
  saleId: string
  itemId: string
  prices: AvailablePriceOption[]
}

// Handoff 44 §4: the manual price routes take an optional top-level `reason` and `approval`.
// A price list choice (`priceListId`) never needs approval.
export type OverrideItemPricePayload = (
  | { priceListId: string; customPriceCents?: never }
  | { customPriceCents: number; priceListId?: never }
) &
  ManualPriceApprovalFields

export type ApplyItemDiscountPayload = (
  | { type: 'amount'; amountCents: number; title?: string }
  | { type: 'percentage'; percent: number; title?: string }
) &
  ManualPriceApprovalFields

export type GlobalDiscountStrategy = 'replace' | 'skip'

export type ApplyGlobalDiscountPayload = (
  | {
      type: 'amount'
      amountCents: number
      discountTitle?: string
      strategy?: GlobalDiscountStrategy
    }
  | {
      type: 'percentage'
      percent: number
      discountTitle?: string
      strategy?: GlobalDiscountStrategy
    }
) &
  ManualPriceApprovalFields

interface GlobalDiscountSkippedItem {
  itemId: string
  reason: string
}

export interface GlobalDiscountResponse {
  sale: Sale
  skippedItems: GlobalDiscountSkippedItem[]
}

// POS Catalog types — match backend contract exactly
export interface PosCatalogPrice {
  priceCents: number
  priceDecimal: number
  priceListName: string
}

export interface PosCatalogStock {
  quantity: number
  minQuantity: number
  /** Handoff 73 §5: «12.400» on a bulk product; read with the product's `displayUnit`. */
  quantityDisplay?: string
  availableToSellDisplay?: string
  location?: string | null
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until served. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  /** Handoff 70 §2: every reservation (deferred sales + restock backorders). Absent on older backends. */
  reserved?: { total: number; backorders: number; deferredSales: number }
}

export interface PosCatalogVariant {
  id: string
  name: string
  sku: string | null
  barcode: string | null
  mainImage: string | null
  price: PosCatalogPrice | null
  stock: PosCatalogStock | null
}

export interface PosCatalogItem {
  id: string
  name: string
  description?: string | null
  sku: string | null
  barcode: string | null
  unit: string | null
  hasVariants: boolean
  useStock: boolean
  enabledForPos?: boolean
  category: { id: string; name: string } | null
  brand: { id: string; name: string } | null
  mainImage: string | null
  images: string[]
  price: PosCatalogPrice | null
  stock: PosCatalogStock | null
  variants: PosCatalogVariant[]
  /** Handoff 73 §5: bulk products are sold by weight, by amount or by presentation. */
  soldInBulk?: boolean
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  /** Handoff 73 §5.1: active presentations (`priceCents` = price per pack). `[]` when none. */
  presentations?: ProductPresentation[]
  /** Handoff 73 §5.1: on a search, the presentation whose barcode / SKU equals `q`. */
  matchedPresentation?: ProductPresentation | null
}

export interface PosCatalogResponse {
  items: PosCatalogItem[]
  total: number
  limit: number
  offset: number
}

// sdd custom-payment-methods S4A (REQ-PT-003 / design §2.3):
// GET /sales/payment-methods returns the active catalog projection.
// Each row carries the catalog id (UUID → becomes PaymentEntry.paymentMethodId),
// the cashier-visible name, the base category (structurally identical to
// CollectionPaymentMethod), and the optional grey sub-line.
export interface ActivePaymentMethodProjection {
  id: string
  name: string
  /** D31 (handoff 58): also `voucher` («Vales») and `other` («Otro»). */
  category: CollectionPaymentMethod
  subtitle: string | null
}

export interface PosCatalogSearchParams {
  q?: string
  limit?: number
  offset?: number
  categoryId?: string
  brandId?: string
}

// POS Product Detail — extended info for "Ver Detalles" modal
interface PosProductDetailStock {
  quantity: number
  minQuantity: number
  /** Handoff 73 §5: «12.400» on a bulk product. */
  quantityDisplay?: string
  availableToSellDisplay?: string
  location: string | null
  /** Restock backorders (handoff 26): units on hand = available + reserved. Absent until served. */
  stockOnHand?: number
  /** Units held for RESERVED restock backorders; the counter cannot sell them. */
  reservedForBackorders?: number
  /** What the counter can sell now (= `quantity`). */
  availableToSell?: number
  /** Handoff 70 §2: every reservation (deferred sales + restock backorders). */
  reserved?: { total: number; backorders: number; deferredSales: number }
}

interface PosProductDetailVariant {
  id: string
  name: string
  sku: string | null
  barcode: string | null
  mainImage: string | null
  price: PosCatalogPrice | null
  stock: PosProductDetailStock | null
}

export interface PosProductDetail {
  id: string
  name: string
  description: string | null
  sku: string | null
  barcode: string | null
  unit: string | null
  hasVariants: boolean
  useStock: boolean
  enabledForPos: boolean
  category: { id: string; name: string } | null
  brand: { id: string; name: string } | null
  mainImage: string | null
  images: string[]
  price: PosCatalogPrice | null
  stock: PosProductDetailStock | null
  variants: PosProductDetailVariant[]
  /** Handoff 73 §5. */
  soldInBulk?: boolean
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  /** Handoff 73 §5.1. */
  presentations?: ProductPresentation[]
  matchedPresentation?: ProductPresentation | null
}
