/**
 * Handoff 74 §8.1–§8.3 (bot-cancellations-refunds T6): the customer's store-credit ledger and the
 * two staff writes. The balance itself (`storeCreditBalanceCents`) rides on the customer (§7).
 */

export const STORE_CREDIT_MOVEMENT_KINDS = [
  'REFUND_CREDIT',
  'SALE_PAYMENT_RETURN',
  'SALE_PAYMENT',
  'MANUAL_ADD',
  'MANUAL_SUBTRACT',
  'PAYOUT',
] as const

/** A kind the backend may add later still lists (with a neutral label), never breaks the page. */
export type StoreCreditMovementKind = (typeof STORE_CREDIT_MOVEMENT_KINDS)[number] | (string & {})

/** §8.1: one ledger row; `amountCents` carries its sign, `balanceAfterCents` the balance after it. */
export interface StoreCreditMovement {
  id: string
  kind: StoreCreditMovementKind
  amountCents: number
  balanceAfterCents: number
  reason: string | null
  /**
   * Handoff 76 §9.7: a use from (or its return to) another branch carries that branch's sale with
   * `branch`; own sales stay `{ id, folio }` without the key.
   */
  sale: { id: string; folio: string; branch?: { tenantId: string; name: string } } | null
  refundId: string | null
  /** `null` = automatic (a refund, a charge, a cancellation). */
  byUser: { id: string; name: string } | null
  at: string
}

export interface StoreCreditMovementsPage {
  items: StoreCreditMovement[]
  nextCursor: string | null
}

/** §8.2: `amountCents` ≠ 0 (positive adds, negative subtracts); `reason` 1–500. */
export interface StoreCreditAdjustmentPayload {
  amountCents: number
  reason: string
}

export interface StoreCreditAdjustmentResult {
  balanceCents: number
  movement: StoreCreditMovement | null
}

/** §8.3: moves balance to a pending BANK_TRANSFER refund. */
export interface StoreCreditPayoutPayload {
  amountCents: number
  reason: string
  destination: { type: 'BANK_TRANSFER'; clabe: string; holderName: string }
}

/** Only what the page needs from §8.3's answer: the new balance and the refund to link to. */
export interface StoreCreditPayoutResult {
  balanceCents: number
  refundId: string | null
}
