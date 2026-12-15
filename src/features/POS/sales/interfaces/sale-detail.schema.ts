import { parseSaleMoveLink } from '../api/saleMove.api'
import { z } from 'zod'
import { SALE_CANCELLATION_REASON } from '../constants/sale.constants'
import { PENDING_REFUND_METHODS, PENDING_REFUND_REASONS } from './pending-refund.types'
import {
  SALE_HOLD_EXPIRED_REASON,
  type SaleCanceledVia,
  type SaleDetail,
  type SaleDetailCancelReason,
  type SaleHold,
} from './sale.types'
import { SaleShippingAddressSnapshotSchema } from './sale-shipping-address.schema'
import { parseStoreCreditBalance } from '@/core/shared/payments/storeCredit'

/**
 * `GET /sales/:id` decoder (odd/handoff/06-refund-settlements.md, «Cancelled sale detail»).
 *
 * Non-strict on purpose: it checks only the cancellation fields (`canceledVia` from handoff 74 §3
 * included), the shipping address and the pay-in-store `hold` (BE handoff 24; null when absent or malformed), and passes every other key
 * through as received. A payload from before BE ae0e951 (no such fields)
 * reads as a confirmed sale: `null` and `refunds: []`; one without `shippingAddress` reads null.
 */

const cents = z.number().int().nonnegative().safe()

const refundSchema = z.object({
  id: z.string(),
  method: z.enum(PENDING_REFUND_METHODS),
  amountCents: cents,
  settledCents: cents,
  outstandingCents: cents,
  reason: z.enum(PENDING_REFUND_REASONS),
  status: z.literal('PENDING'),
  createdAt: z.string(),
})

// BE handoff 24 §4: a read sale may also carry the system-only HOLD_EXPIRED.
const cancelReasons: [SaleDetailCancelReason, ...SaleDetailCancelReason[]] = [
  SALE_HOLD_EXPIRED_REASON,
  ...Object.values(SALE_CANCELLATION_REASON),
]

/** BE handoff 24 §1: the pay-in-store hold, exactly as the contract types it. */
export const saleHoldSchema = z.object({
  paymentIntent: z.literal('IN_STORE'),
  expiresAt: z.string().min(1),
  reminderAt: z.string().nullable(),
  stage: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  version: z.number().int().nonnegative().safe(),
  // hold-expire-now L5: only on a sale the expiry cancelled; absent or null otherwise.
  expiredAt: z.string().nullish(),
}) satisfies z.ZodType<SaleHold>

/**
 * `hold` of a sale detail or list row: null when absent (older payload, POS sale) and when
 * malformed. A broken hold only hides the badge; it never breaks the whole sale.
 */
export function parseSaleHold(value: unknown): SaleHold | null {
  const parsed = saleHoldSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** Handoff 46 §5: a non-empty folio string, or null. */
export function parseQuotationFolio(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

const CANCELED_VIA: readonly SaleCanceledVia[] = ['BOT', 'POS', 'SYSTEM']

/**
 * Handoff 74 §3: `canceledVia` of a sale detail or list row. Null when absent (older payload),
 * null (not cancelled, cancelled before T1) and unknown: a new channel only hides the «Canal» row.
 */
export function parseSaleCanceledVia(value: unknown): SaleCanceledVia | null {
  return CANCELED_VIA.find((via) => via === value) ?? null
}

/**
 * Handoff 74 §7: the sale's customer may carry `storeCreditBalanceCents`. Only that key is touched:
 * present → a valid balance or 0; absent → left absent (reads 0). Everything else passes through.
 */
export function parseSaleDetailCustomer(value: unknown): unknown {
  if (!value || typeof value !== 'object' || !('storeCreditBalanceCents' in value)) return value
  const customer = value as Record<string, unknown>
  return { ...customer, storeCreditBalanceCents: parseStoreCreditBalance(customer.storeCreditBalanceCents) }
}

const saleDetailSchema = z
  .object({
    canceledAt: z.string().nullish().transform((value) => value ?? null),
    cancelReason: z.enum(cancelReasons).nullish().transform((value) => value ?? null),
    // D8 (handoff 58): the note written when cancelling; null when absent or blank.
    cancelNote: z.string().nullish().transform((value) => (value?.trim() ? value : null)),
    canceledBy: z
      .object({ id: z.string(), name: z.string() })
      .nullish()
      .transform((value) => value ?? null),
    canceledVia: z.unknown().transform(parseSaleCanceledVia),
    refunds: z.array(refundSchema).nullish().transform((value) => value ?? []),
    // odd sale-address-change-notice: the sale's own address (never the live one); null before
    // the field existed or for a sale without address.
    shippingAddress: SaleShippingAddressSnapshotSchema.nullish().transform((value) => value ?? null),
    // Handoff 23 §3: present only when the sale came from a quotation; the key stays absent otherwise.
    quotationId: z.string().optional(),
    // Handoff 46 §5: the quotation's folio next to its id. Lenient: anything but a non-empty string
    // (absent, null for a legacy quotation, junk) reads null, so the card falls back to its plain label.
    quotationFolio: z.unknown().transform(parseQuotationFolio),
    hold: z.unknown().transform(parseSaleHold),
    customer: z.unknown().transform(parseSaleDetailCustomer),
    // ODD move-sale T3 (doc 79 §7, phase 4): the two ends of a move; null when absent or unusable.
    movedTo: z.unknown().transform(parseSaleMoveLink),
    movedFrom: z.unknown().transform(parseSaleMoveLink),
  })
  .passthrough()

export function parseSaleDetail(value: unknown): SaleDetail {
  // SAFETY: only the cancellation and shipping-address fields are checked; the rest of the detail is trusted as
  // before (the decoder stays non-strict), so the cast covers exactly those passed-through keys.
  return saleDetailSchema.parse(value) as unknown as SaleDetail
}
