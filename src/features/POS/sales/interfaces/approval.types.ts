/**
 * Manager approval of manual prices and discounts (handoff 44 §4, ODD pos-sale-ux-redesign T4h1).
 *
 * Field names are copied from odd/handoff/44-pos-manager-approval.md. The PIN only ever lives in a
 * request body built at send time; no type here is meant to be stored, cached or logged.
 */

/** `kind` of a manual change (handoff 44 §4 «Kind recorded»). */
export type ManualPriceKind = 'PRICE_OVERRIDE' | 'DISCOUNT'

/** `approval` body object (handoff 44 §4): no `reason` inside it (L4/L8). */
export interface ManagerApproval {
  approverUserId: string
  /** 4–6 digit string, never a number. */
  pin: string
}

/** Optional fields added to the manual price/discount bodies (handoff 44 §4). */
export interface ManualPriceApprovalFields {
  /** Trimmed, 3–200 characters. */
  reason?: string
  approval?: ManagerApproval
}

/** Extra root fields of `422 APPROVAL_REQUIRED` (handoff 44 §4 «Errors»). */
export interface ApprovalRequiredDetails {
  /** Two decimals (e.g. 16.67). */
  requestedReductionPercent: number
  thresholdPercent: number
  referencePriceCents: number
  kind: ManualPriceKind
  itemId?: string
  /** Every line over the threshold; `itemId` is the worst one. */
  itemIds?: string[]
}

export type ApprovalErrorCode =
  | 'APPROVAL_REQUIRED'
  | 'APPROVAL_REASON_REQUIRED'
  | 'APPROVAL_NOT_ALLOWED'
  | 'APPROVAL_PIN_NOT_SET'
  | 'APPROVAL_PIN_INVALID'
  | 'APPROVAL_PIN_LOCKED'

export type ApprovalError =
  | { code: 'APPROVAL_REQUIRED'; details: ApprovalRequiredDetails }
  | { code: 'APPROVAL_PIN_INVALID'; remainingAttempts: number | null }
  | { code: 'APPROVAL_PIN_LOCKED'; unlockAt: string | null }
  | { code: 'APPROVAL_REASON_REQUIRED' | 'APPROVAL_NOT_ALLOWED' | 'APPROVAL_PIN_NOT_SET' }

/**
 * One person who may approve. `GET /pos-settings/approvers` answers `{ id, name, hasPin, lockedUntil }`
 * (only real approvers). The `/users/assignable` fallback (404 on the approvers route) knows neither:
 * `hasPin` and `lockedUntil` are then `null` (unknown) and the backend decides.
 */
export interface ApproverOption {
  id: string
  name: string
  hasPin: boolean | null
  lockedUntil: string | null
}

export type ApproversSource = 'approvers' | 'assignable'

/** `?purpose=` of the approvers list (handoff 70 §8.2); PRICE_OVERRIDE is the list of always. */
export type ApprovalPurpose = 'PRICE_OVERRIDE' | 'RESERVED_STOCK' | 'CREDIT_LIMIT'

/** Handoff 70 §8.2: `reservedStockApproval` of the charge, same shape as `approval`. */
export type ReservedStockApproval = ManagerApproval

/** Handoff 72 §5.2: `creditApproval` of the charge, same shape as `approval`. */
export type CreditApproval = ManagerApproval

export interface ApproversResult {
  approvers: ApproverOption[]
  source: ApproversSource
}
