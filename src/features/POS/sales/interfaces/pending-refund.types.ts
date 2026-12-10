import { z } from 'zod'

/**
 * pending-refund.types.ts — wire, query and validation contracts for the
 * backend-owned `GET /sales/refunds/pending` endpoint
 * (ODD dashboard-operational-insights OI-5B1).
 *
 * Locked contract (backend `pending-refund-obligations / prf-3`):
 *   - Tenant/branch identity comes from the JWT. The request carries ONLY the
 *     1-based `page` and the `limit` — never tenantId, branchId, status or any
 *     sort field. The backend queue order (`createdAt` asc, `id` asc within the
 *     tenant) is authoritative and is preserved verbatim.
 *   - `limit` is bounded 1..100 (backend DTO); the dashboard composable
 *     explicitly requests `{ page: 1, limit: 5 }`.
 *   - A row exposes the obligation money as integer cents. `settledCents` never
 *     exceeds `amountCents` and `outstandingCents` is exactly
 *     `amountCents - settledCents` — both are backend-derived invariants the
 *     frontend VERIFIES but never recomputes.
 *   - `status` is `'PENDING'` or, since handoff 74 T1, `'PARTIALLY_SETTLED'` (the
 *     open queue); `'SETTLED'` or anything else means the contract moved.
 *   - Handoff 74 (§5.1, §12): from T1 each row may also carry the new refund fields
 *     of its phase; they are optional here and strict when present. The §5.1 object of
 *     `GET /sales/refunds` and the detail live at the end of this module.
 *   - `createdAt` is a backend `Date` serialized as an ISO 8601 datetime.
 *   - An empty queue is a successful empty page (`data: []`, `total: 0`,
 *     `totalPages: 0`), never a 404. The current page MAY exceed `totalPages`
 *     and legitimately return an empty (or partially filled) list, so
 *     `page > totalPages` is NOT a rejection basis.
 *   - The response crosses a network boundary and is therefore UNTRUSTED. This
 *     module validates it and REJECTS any deviation — never coercing,
 *     normalizing, deriving, sorting, truncating or repairing a payload.
 */

/** Every tender method the backend can attach to a refund obligation (also the settlement methods). */
export const PENDING_REFUND_METHODS = [
  'cash',
  'card_credit',
  'card_debit',
  'transfer',
  // D31 (handoff 58): accepted in refund settlement like card and transfer.
  'voucher',
  'other',
  'credit',
  // Handoff 74 §5.6: SPEI to the customer's CLABE (new refunds), and the automatic store-credit
  // settlement (read only: `POST …/settlements` refuses it with a 400).
  'bank_transfer',
  'store_credit',
] as const

/** Literal union derived from the runtime registry (the registry stays authoritative). */
export type PendingRefundMethod = (typeof PENDING_REFUND_METHODS)[number]

/** Every cancellation reason that can originate a refund obligation. */
export const PENDING_REFUND_REASONS = [
  'CUSTOMER_REQUEST',
  'ORDER_ERROR',
  'OUT_OF_STOCK',
  'DUPLICATE_SALE',
  'OTHER',
] as const

/** Literal union derived from the runtime registry. */
export type PendingRefundReason = (typeof PENDING_REFUND_REASONS)[number]

/** Handoff 74 §5.1: computed refund status (`SETTLED` when nothing is left to return). */
export const REFUND_STATUSES = ['PENDING', 'PARTIALLY_SETTLED', 'SETTLED'] as const
export type RefundStatus = (typeof REFUND_STATUSES)[number]

/**
 * The open queue returns `PENDING` and, since backend T1 (one refund per sale with partial
 * settlements), `PARTIALLY_SETTLED` (= `status=OPEN` of §5.2). `SETTLED` means the contract moved.
 */
const PENDING_REFUND_OPEN_STATUSES = ['PENDING', 'PARTIALLY_SETTLED'] as const
type PendingRefundStatus = (typeof PENDING_REFUND_OPEN_STATUSES)[number]

/** §1: who cancelled the sale. */
export const REFUND_CANCELED_VIA = ['BOT', 'POS', 'SYSTEM'] as const
export type RefundCanceledVia = (typeof REFUND_CANCELED_VIA)[number]

/** §5.4: SHIPPING (shipping charged), PERCENT (of what was paid) or MANUAL. */
export const REFUND_DEDUCTION_KINDS = ['SHIPPING', 'PERCENT', 'MANUAL'] as const
export type RefundDeductionKind = (typeof REFUND_DEDUCTION_KINDS)[number]

/** §5.1: a cancelled sale or a store-credit payout (§8.3). */
export const REFUND_ORIGINS = ['SALE_CANCEL', 'STORE_CREDIT_PAYOUT'] as const
export type RefundOrigin = (typeof REFUND_ORIGINS)[number]

export const REFUND_DELIVERY_METHODS = ['CARRIER', 'OWN_ROUTE', 'STORE_PICKUP'] as const
export type RefundDeliveryMethod = (typeof REFUND_DELIVERY_METHODS)[number]

/** §5.3 history actions. */
export const REFUND_HISTORY_ACTIONS = [
  'CREATED',
  'DEDUCTIONS_CHANGED',
  'DESTINATION_CHANGED',
  'SETTLEMENT',
  'STORE_CREDITED',
  'BANK_DETAILS_REVEALED',
] as const
export type RefundHistoryAction = (typeof REFUND_HISTORY_ACTIONS)[number]

/** A staff member as the refund contract names them. */
export interface RefundUser {
  id: string
  name: string
}

/** One applied deduction (§5.1). `byUser: null` = the branch policy, at cancellation time. */
export interface RefundDeductionEntry {
  kind: RefundDeductionKind
  amountCents: number
  percent: number | null
  reason: string | null
  byUser: RefundUser | null
  at: string
  /** Optional MANUAL note (§5.4); not in the §5.1 example. */
  note?: string | null
}

/** §5.1: where the money goes. The full CLABE never comes here (§5.3). */
export type RefundDestination =
  | { type: 'BANK_TRANSFER'; holderName: string; bankName: string | null; clabeLast4: string }
  | { type: 'STORE_CREDIT' }

export type RefundDestinationType = RefundDestination['type']

export interface RefundSale {
  id: string
  folio: string
  deliveryMethod: RefundDeliveryMethod | null
}

export interface RefundCustomer {
  id: string
  name: string
  /** Masked unless `read:CustomerPhone`. */
  phone: string | null
}

/** One return of money (§5.1). Automatic store-credit ones have `byUser: null`. */
export interface RefundSettlementEntry {
  id: string
  amountCents: number
  method: PendingRefundMethod
  reference: string | null
  byUser: RefundUser | null
  at: string
}

/** The fields handoff 74 adds to every refund row (T1–T3). */
export interface RefundContractFields {
  version: number
  origin: RefundOrigin
  grossCents: number
  deductions: RefundDeductionEntry[]
  netCents: number
  remainingCents: number
  canceledVia: RefundCanceledVia | null
  cancelReason: PendingRefundReason | null
  sale: RefundSale | null
  customer: RefundCustomer | null
  destination: RefundDestination | null
  originalMethods: PendingRefundMethod[]
  settledAt: string | null
  settlements: RefundSettlementEntry[]
}

/**
 * The §5.1 refund of `GET /sales/refunds` and the PATCH responses: every field, plus the legacy
 * ones of doc 06 (`amountCents` = net, `outstandingCents` = remaining). A store-credit payout has
 * no sale, so `saleId`, `method` and `reason` may be `null` there.
 */
export interface Refund extends RefundContractFields {
  id: string
  status: RefundStatus
  settledCents: number
  createdAt: string
  saleId: string | null
  method: PendingRefundMethod | null
  amountCents: number
  outstandingCents: number
  reason: PendingRefundReason | null
}

/**
 * Doc 74 «Diferencias (T2)» #10: what `PATCH /sales/refunds/:id/deductions` answers on backend T2, a
 * partial refund plus the legacy fields (`amountCents` = net, `outstandingCents` = remaining). The
 * rest of §5.1 arrives with T3, when the PATCH answers the full {@link Refund}.
 */
export interface RefundT2PatchResult extends Partial<RefundContractFields> {
  id: string
  version: number
  origin: RefundOrigin
  status: RefundStatus
  grossCents: number
  deductions: RefundDeductionEntry[]
  netCents: number
  settledCents: number
  remainingCents: number
  createdAt: string
  saleId: string | null
  method: PendingRefundMethod | null
  amountCents: number
  outstandingCents: number
  reason: PendingRefundReason | null
}

/** A deductions PATCH answer: the T2 partial refund or, from T3, the full one. */
export type RefundPatchResult = Refund | RefundT2PatchResult

/** §5.3 history entry; `before` / `after` are free snapshots without the full CLABE. */
export interface RefundHistoryEntry {
  at: string
  byUser: RefundUser | null
  action: RefundHistoryAction
  reason: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

/** §5.3 detail: the refund plus its history, newest first. */
export interface RefundDetail extends Refund {
  history: RefundHistoryEntry[]
}

/** §5.2 query. Unknown values are a 400, so the API rebuilds it from these fields only. */
export const REFUND_LIST_STATUSES = ['OPEN', 'PENDING', 'PARTIALLY_SETTLED', 'SETTLED', 'ALL'] as const
export type RefundListStatus = (typeof REFUND_LIST_STATUSES)[number]
export const REFUND_DESTINATION_FILTERS = ['BANK_TRANSFER', 'STORE_CREDIT', 'NONE'] as const
export type RefundDestinationFilter = (typeof REFUND_DESTINATION_FILTERS)[number]

export interface RefundsListQuery {
  page: number
  limit: number
  status: RefundListStatus
  destination?: RefundDestinationFilter | null
  canceledVia?: RefundCanceledVia | null
  /** Folio, customer name or phone digits; 1–100 characters. */
  q?: string | null
}

/** §5.2 counts: the whole branch, without filters or page. */
export interface RefundsCounts {
  pending: number
  partiallySettled: number
  /** Log L3: settled refunds of the branch; absent on an older backend. */
  settled?: number
}

export interface RefundsListResponse {
  data: Refund[]
  pagination: PendingRefundsPagination
  counts: RefundsCounts
}

/** §5.3 reveal (`Cache-Control: no-store`). Never cached in the browser. */
export interface RefundBankDetails {
  clabe: string
  holderName: string
  bankName: string | null
}

/** §5.4 body item. `reason` is required for a changed or added item (Log L2). */
export type RefundDeductionInput =
  | { kind: 'SHIPPING'; reason?: string }
  | { kind: 'PERCENT'; percent: number; reason?: string }
  | { kind: 'MANUAL'; amountCents: number; note?: string; reason?: string }

/** L3: an applied deduction removed, with its own reason. */
export interface RefundRemovedDeductionInput {
  kind: RefundDeductionKind
  reason: string
}

export interface RefundDeductionsPatch {
  expectedVersion: number
  reason: string
  deductions: RefundDeductionInput[]
  /** L3: only when an applied deduction was removed. */
  removedDeductions?: RefundRemovedDeductionInput[]
}

export type RefundDestinationInput =
  | { type: 'BANK_TRANSFER'; clabe: string; holderName: string }
  | { type: 'STORE_CREDIT' }

export interface RefundDestinationPatch {
  expectedVersion: number
  reason: string
  destination: RefundDestinationInput
}

/**
 * Query contract: exactly the two URI pagination fields. `page` is 1-based and
 * `limit` is bounded 1..100 by the backend DTO. No sorting, filtering or tenant
 * field is part of this surface.
 */
export interface PendingRefundsQuery {
  /** 1-based page index. */
  page: number
  /** Page size, 1..100. */
  limit: number
}

/**
 * One pending refund obligation, exactly as the backend serializes it. Before backend T1 it has
 * only the doc 06 fields (one refund per payment); from T1 the queue also carries the handoff 74
 * fields of its phase (§12), so each of them is optional here.
 */
export interface PendingRefundRow extends Partial<RefundContractFields> {
  /** Refund row id. */
  id: string
  /** Confirmed sale this obligation was created against. */
  saleId: string
  /** Tender method the refund must be returned through. */
  method: PendingRefundMethod
  /** Total refundable amount, in integer cents. */
  amountCents: number
  /** Already-settled portion, in integer cents (`<= amountCents`). */
  settledCents: number
  /** Remaining obligation, in integer cents (`=== amountCents - settledCents`). */
  outstandingCents: number
  /** Cancellation reason that produced the obligation. */
  reason: PendingRefundReason
  /** `PENDING`, or `PARTIALLY_SETTLED` since T1; a settled row leaves the queue. */
  status: PendingRefundStatus
  /** Backend `Date` serialized as an ISO 8601 datetime. */
  createdAt: string
}

/** Pagination envelope matched one-to-one with the neighboring sales list. */
interface PendingRefundsPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

/** Wire response contract: the ordered obligation page plus its pagination echo. */
export interface PendingRefundsResponse {
  /** Obligations in authoritative backend order (never re-sorted in the browser). */
  data: PendingRefundRow[]
  pagination: PendingRefundsPagination
}

/** The request facts a response must echo back for the payload to be trusted. */
export interface PendingRefundsExpectation {
  page: number
  limit: number
}

/**
 * ISO 8601 datetime with an explicit offset/Z, additionally proven parseable so
 * a syntactically shaped but impossible instant (e.g. `2026-13-45T99:99:99Z`)
 * is rejected rather than stored as a broken date.
 */
const pendingRefundIsoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'Expected an ISO 8601 datetime' })
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'Expected a parseable ISO 8601 datetime',
  })

/** Integer cents: rejects negatives, fractions, unsafe values and non-numbers. */
const pendingRefundMoneySchema = z.number().int().nonnegative().safe()

function addIssue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
  ctx.addIssue({ code: z.ZodIssueCode.custom, path, message })
}

const refundUserSchema: z.ZodType<RefundUser> = z
  .object({ id: z.string().min(1), name: z.string() })
  .strict()

const refundDeductionSchema: z.ZodType<RefundDeductionEntry> = z
  .object({
    kind: z.enum(REFUND_DEDUCTION_KINDS),
    amountCents: pendingRefundMoneySchema,
    percent: z.number().positive().max(100).nullable(),
    reason: z.string().nullable(),
    byUser: refundUserSchema.nullable(),
    at: pendingRefundIsoDateTimeSchema,
    note: z.string().nullable().optional(),
  })
  .strict()

// The masked destination: a full `clabe` key here is a leak and is rejected by `.strict()`.
const refundDestinationSchema: z.ZodType<RefundDestination> = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('BANK_TRANSFER'),
      holderName: z.string(),
      bankName: z.string().nullable(),
      clabeLast4: z.string().regex(/^\d{4}$/),
    })
    .strict(),
  z.object({ type: z.literal('STORE_CREDIT') }).strict(),
])

const refundSaleSchema: z.ZodType<RefundSale> = z
  .object({
    id: z.string().min(1),
    folio: z.string(),
    deliveryMethod: z.enum(REFUND_DELIVERY_METHODS).nullable(),
  })
  .strict()

const refundCustomerSchema: z.ZodType<RefundCustomer> = z
  .object({ id: z.string().min(1), name: z.string(), phone: z.string().nullable() })
  .strict()

const refundSettlementEntrySchema: z.ZodType<RefundSettlementEntry> = z
  .object({
    id: z.string().min(1),
    amountCents: pendingRefundMoneySchema,
    method: z.enum(PENDING_REFUND_METHODS),
    reference: z.string().nullable(),
    byUser: refundUserSchema.nullable(),
    at: pendingRefundIsoDateTimeSchema,
  })
  .strict()

/** Handoff 74 fields, shared by the open queue (optional) and the §5.1 object (required). */
const refundContractShape = {
  version: z.number().int().min(1).safe(),
  origin: z.enum(REFUND_ORIGINS),
  grossCents: pendingRefundMoneySchema,
  deductions: z.array(refundDeductionSchema).max(5),
  netCents: pendingRefundMoneySchema,
  remainingCents: pendingRefundMoneySchema,
  canceledVia: z.enum(REFUND_CANCELED_VIA).nullable(),
  cancelReason: z.enum(PENDING_REFUND_REASONS).nullable(),
  sale: refundSaleSchema.nullable(),
  customer: refundCustomerSchema.nullable(),
  destination: refundDestinationSchema.nullable(),
  originalMethods: z.array(z.enum(PENDING_REFUND_METHODS)),
  settledAt: pendingRefundIsoDateTimeSchema.nullable(),
  settlements: z.array(refundSettlementEntrySchema),
}

const optionalContractShape = Object.fromEntries(
  Object.entries(refundContractShape).map(([key, schema]) => [key, schema.optional()]),
) as { [K in keyof typeof refundContractShape]: z.ZodOptional<(typeof refundContractShape)[K]> }

interface RefundMoney {
  amountCents: number
  settledCents: number
  outstandingCents: number
  grossCents?: number
  netCents?: number
  remainingCents?: number
  deductions?: { amountCents: number }[]
}

/** §1 money identities, checked on whichever of the fields the payload carries. Never repaired. */
function refundMoneyRefinements(row: RefundMoney, ctx: z.RefinementCtx): void {
  if (row.netCents !== undefined && row.amountCents !== row.netCents) {
    addIssue(ctx, ['amountCents'], 'amountCents must equal netCents')
  }
  if (row.remainingCents !== undefined && row.outstandingCents !== row.remainingCents) {
    addIssue(ctx, ['outstandingCents'], 'outstandingCents must equal remainingCents')
  }
  if (row.grossCents !== undefined && row.netCents !== undefined && row.deductions !== undefined) {
    const deducted = row.deductions.reduce((sum, item) => sum + item.amountCents, 0)
    if (row.netCents !== row.grossCents - deducted) {
      addIssue(ctx, ['netCents'], 'netCents must equal grossCents minus the deductions')
    }
  }
}

/**
 * `.strict()` on every object is load-bearing: an unknown key means the backend
 * contract moved, and silently ignoring it would let the UI drift out of sync
 * with the real payload.
 */
const pendingRefundRowSchema: z.ZodType<PendingRefundRow> = z
  .object({
    id: z.string(),
    saleId: z.string(),
    method: z.enum(PENDING_REFUND_METHODS),
    amountCents: pendingRefundMoneySchema,
    settledCents: pendingRefundMoneySchema,
    outstandingCents: pendingRefundMoneySchema,
    reason: z.enum(PENDING_REFUND_REASONS),
    status: z.enum(PENDING_REFUND_OPEN_STATUSES),
    createdAt: pendingRefundIsoDateTimeSchema,
    ...optionalContractShape,
  })
  .strict()
  .superRefine((row, ctx) => {
    refundMoneyRefinements(row, ctx)
    // Cross-field money invariants. These are rejections, never repairs: the
    // frontend must not silently clamp or recompute a backend-owned total.
    if (row.settledCents > row.amountCents) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['settledCents'],
        message: 'settledCents must not exceed amountCents',
      })
    }
    if (row.outstandingCents !== row.amountCents - row.settledCents) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['outstandingCents'],
        message: 'outstandingCents must equal amountCents - settledCents',
      })
    }
  })

const pendingRefundsPaginationSchema: z.ZodType<PendingRefundsPagination> = z
  .object({
    page: z.number().int().min(1).safe(),
    limit: z.number().int().min(1).max(100).safe(),
    total: z.number().int().nonnegative().safe(),
    totalPages: z.number().int().nonnegative().safe(),
  })
  .strict()

const pendingRefundsResponseSchema: z.ZodType<PendingRefundsResponse> = z
  .object({
    data: z.array(pendingRefundRowSchema),
    pagination: pendingRefundsPaginationSchema,
  })
  .strict()


/**
 * Per-response refinements that cannot be expressed field-by-field: the echoed
 * page/limit must match the request, the page must not be longer than the
 * echoed limit, and `totalPages` must be exactly `ceil(total / limit)` (or `0`
 * for an empty collection).
 *
 * `page > totalPages` is deliberately NOT rejected: a page beyond the last one
 * is a normal empty read on this collection.
 */
function pendingRefundsRefinements(
  response: { data: readonly unknown[]; pagination: PendingRefundsPagination },
  expected: PendingRefundsExpectation,
  ctx: z.RefinementCtx,
): void {
  const { pagination } = response

  if (pagination.page !== expected.page) {
    addIssue(
      ctx,
      ['pagination', 'page'],
      `Echoed page "${pagination.page}" does not match the request`,
    )
  }
  if (pagination.limit !== expected.limit) {
    addIssue(
      ctx,
      ['pagination', 'limit'],
      `Echoed limit "${pagination.limit}" does not match the request`,
    )
  }

  if (response.data.length > pagination.limit) {
    addIssue(
      ctx,
      ['data'],
      `Received ${response.data.length} rows for a page of at most ${pagination.limit}`,
    )
  }

  const expectedTotalPages =
    pagination.total === 0 ? 0 : Math.ceil(pagination.total / pagination.limit)
  if (pagination.totalPages !== expectedTotalPages) {
    addIssue(
      ctx,
      ['pagination', 'totalPages'],
      `totalPages "${pagination.totalPages}" must equal ${expectedTotalPages} for total ${pagination.total} and limit ${pagination.limit}`,
    )
  }
}

/**
 * Validate an untrusted pending-refunds body against BOTH its own shape and the
 * request that produced it.
 *
 * Throws `ZodError` on any deviation: missing/extra keys, unknown method/reason
 * or a non-`PENDING` status, a non-ISO `createdAt`, negative/fractional/unsafe
 * cents or counts, an out-of-bounds page/limit, echoed pagination that differs
 * from the request, a page longer than the echoed limit, an inconsistent
 * `totalPages`, and rows whose money invariants do not hold. Row order is
 * returned exactly as received — the browser never sorts or repairs.
 */
export function parsePendingRefundsResponse(
  value: unknown,
  expected: PendingRefundsExpectation,
): PendingRefundsResponse {
  return pendingRefundsResponseSchema
    .superRefine((response, ctx) => pendingRefundsRefinements(response, expected, ctx))
    .parse(value)
}

// ─── Handoff 74 §5: GET /sales/refunds, detail, reveal ─────────────────────────────────────────

const refundObjectShape = {
  id: z.string().min(1),
  status: z.enum(REFUND_STATUSES),
  settledCents: pendingRefundMoneySchema,
  createdAt: pendingRefundIsoDateTimeSchema,
  saleId: z.string().min(1).nullable(),
  method: z.enum(PENDING_REFUND_METHODS).nullable(),
  amountCents: pendingRefundMoneySchema,
  outstandingCents: pendingRefundMoneySchema,
  reason: z.enum(PENDING_REFUND_REASONS).nullable(),
  ...refundContractShape,
}

function refundRefinements(
  refund: RefundMoney & { status: RefundStatus; netCents: number; remainingCents: number },
  ctx: z.RefinementCtx,
): void {
  refundMoneyRefinements(refund, ctx)
  if (refund.remainingCents !== refund.netCents - refund.settledCents) {
    addIssue(ctx, ['remainingCents'], 'remainingCents must equal netCents - settledCents')
  }
  if ((refund.status === 'SETTLED') !== (refund.remainingCents === 0)) {
    addIssue(ctx, ['status'], 'status SETTLED must match remainingCents 0')
  }
}

const refundSchema: z.ZodType<Refund> = z
  .object(refundObjectShape)
  .strict()
  .superRefine(refundRefinements)

/** The exact T2 keys (`.strict()`): one more key means the contract moved. */
const refundT2PatchSchema: z.ZodType<RefundT2PatchResult> = z
  .object({
    id: refundObjectShape.id,
    version: refundContractShape.version,
    origin: refundContractShape.origin,
    status: refundObjectShape.status,
    grossCents: refundContractShape.grossCents,
    deductions: refundContractShape.deductions,
    netCents: refundContractShape.netCents,
    settledCents: refundObjectShape.settledCents,
    remainingCents: refundContractShape.remainingCents,
    createdAt: refundObjectShape.createdAt,
    saleId: refundObjectShape.saleId,
    method: refundObjectShape.method,
    amountCents: refundObjectShape.amountCents,
    outstandingCents: refundObjectShape.outstandingCents,
    reason: refundObjectShape.reason,
  })
  .strict()
  .superRefine(refundRefinements)

const refundHistoryEntrySchema: z.ZodType<RefundHistoryEntry> = z
  .object({
    at: pendingRefundIsoDateTimeSchema,
    byUser: refundUserSchema.nullable(),
    action: z.enum(REFUND_HISTORY_ACTIONS),
    reason: z.string().nullable(),
    before: z.record(z.unknown()).nullable(),
    after: z.record(z.unknown()).nullable(),
  })
  .strict()

const refundDetailSchema: z.ZodType<RefundDetail> = z
  .object({ ...refundObjectShape, history: z.array(refundHistoryEntrySchema) })
  .strict()
  .superRefine(refundRefinements)

const refundsListResponseSchema: z.ZodType<RefundsListResponse> = z
  .object({
    data: z.array(refundSchema),
    pagination: pendingRefundsPaginationSchema,
    // L3 adds `settled`. Not strict on purpose: a count key the FE does not know yet is dropped
    // (Zod strips it) instead of rejecting the whole page and zeroing the badge.
    counts: z.object({
      pending: pendingRefundMoneySchema,
      partiallySettled: pendingRefundMoneySchema,
      settled: pendingRefundMoneySchema.optional(),
    }),
  })
  .strict()

const refundBankDetailsSchema: z.ZodType<RefundBankDetails> = z
  .object({
    clabe: z.string().regex(/^\d{18}$/),
    holderName: z.string(),
    bankName: z.string().nullable(),
  })
  .strict()

/** Validate a `GET /sales/refunds` page against its shape and the page it was asked for. */
export function parseRefundsListResponse(
  value: unknown,
  expected: PendingRefundsExpectation,
): RefundsListResponse {
  return refundsListResponseSchema
    .superRefine((response, ctx) => pendingRefundsRefinements(response, expected, ctx))
    .parse(value)
}

/** Validate a §5.1 refund (PATCH responses); it must be the refund that was changed. */
export function parseRefund(value: unknown, expected: { refundId: string }): Refund {
  return refundSchema
    .superRefine((refund, ctx) => {
      if (refund.id !== expected.refundId) addIssue(ctx, ['id'], 'The response belongs to another refund')
    })
    .parse(value)
}

/**
 * Validate a deductions PATCH answer: the full §5.1 refund (T3) or, on backend T2, the exact partial
 * one (doc 74 «Diferencias (T2)» #10). Either is strict and must be the refund that was changed.
 */
export function parseRefundPatchResult(value: unknown, expected: { refundId: string }): RefundPatchResult {
  const full = refundSchema.safeParse(value)
  const parsed: RefundPatchResult = full.success ? full.data : refundT2PatchSchema.parse(value)
  if (parsed.id !== expected.refundId) {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ['id'], message: 'The response belongs to another refund' }])
  }
  return parsed
}

/** Validate a §5.3 detail; it must be the refund that was asked for. */
export function parseRefundDetail(value: unknown, expected: { refundId: string }): RefundDetail {
  return refundDetailSchema
    .superRefine((refund, ctx) => {
      if (refund.id !== expected.refundId) addIssue(ctx, ['id'], 'The response belongs to another refund')
    })
    .parse(value)
}

export function parseRefundBankDetails(value: unknown): RefundBankDetails {
  return refundBankDetailsSchema.parse(value)
}

/** Rebuild the §5.2 query so only contract fields reach the wire; a blank `q` is omitted. */
export function toRefundsListParams(query: RefundsListQuery): Record<string, string | number> {
  const q = query.q?.trim().slice(0, 100)
  return {
    page: query.page,
    limit: query.limit,
    status: query.status,
    ...(query.destination ? { destination: query.destination } : {}),
    ...(query.canceledVia ? { canceledVia: query.canceledVia } : {}),
    ...(q ? { q } : {}),
  }
}

/** Rebuild the §5.4 body (closed contract): SHIPPING without amount, PERCENT, MANUAL. */
export function toRefundDeductionsBody(patch: RefundDeductionsPatch): RefundDeductionsPatch {
  return {
    expectedVersion: patch.expectedVersion,
    reason: patch.reason.trim(),
    deductions: patch.deductions.map((item) => {
      const reason = item.reason?.trim()
      const withReason = reason ? { reason } : {}
      if (item.kind === 'PERCENT') return { kind: 'PERCENT', percent: item.percent, ...withReason }
      if (item.kind === 'MANUAL') {
        const note = item.note?.trim()
        return { kind: 'MANUAL', amountCents: item.amountCents, ...(note ? { note } : {}), ...withReason }
      }
      return { kind: 'SHIPPING', ...withReason }
    }),
    // Doc 74 §5.4 + «Diferencias (T3)»: `removedDeductions[]` {kind, reason} is optional again (held
    // back for T2, which rejected unknown keys); each reason stays per item in the history.
    ...(patch.removedDeductions?.length
      ? { removedDeductions: patch.removedDeductions.map((item) => ({ kind: item.kind, reason: item.reason.trim() })) }
      : {}),
  }
}

/** Rebuild the §5.5 body: the CLABE as its 18 digits, the holder trimmed; STORE_CREDIT bare. */
export function toRefundDestinationBody(patch: RefundDestinationPatch): RefundDestinationPatch {
  const destination: RefundDestinationInput =
    patch.destination.type === 'BANK_TRANSFER'
      ? {
          type: 'BANK_TRANSFER',
          clabe: patch.destination.clabe.replace(/[\s-]/g, ''),
          holderName: patch.destination.holderName.trim(),
        }
      : { type: 'STORE_CREDIT' }
  return { expectedVersion: patch.expectedVersion, reason: patch.reason.trim(), destination }
}
