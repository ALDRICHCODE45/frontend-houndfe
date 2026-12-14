/**
 * Move a sale to another branch — backend doc 79, phase 1 (ODD move-sale T2).
 *
 *   GET  /sales/:id/move/eligibility[?targetTenantId]   §2 sale blockers and the possible targets
 *   POST /sales/:id/move/preview                        §3 what would happen in the target (no effects)
 *
 * The move itself (`POST /sales/:id/move`, phase 2) is not called yet.
 */

/** §2: blockers of the sale itself (they do not depend on the target). */
export const SALE_MOVE_SALE_BLOCKERS = [
  'NOT_CONFIRMED',
  'CANCELED',
  'ALREADY_MOVED',
  'INVOICED',
  'HAS_REFUNDS',
  'NOT_FULLY_PAID',
  'HAS_LATER_PAYMENTS',
  'STORE_CREDIT_PAID',
  'IN_FULFILLMENT',
  'HAS_LOTS',
  'HAS_BULK',
  'HAS_BACKORDERS',
  'PENDING_REQUESTS',
  'NO_PERMISSION',
] as const

/** §2: blockers of one target. */
export const SALE_MOVE_TARGET_BLOCKERS = [
  'NOT_A_MEMBER',
  'NO_PERMISSION',
  'TARGET_INACTIVE',
  'SAME_BRANCH',
  'NO_OPEN_TILL_AT_TARGET',
] as const

/** §11: a linked target product that cannot receive the line (422 MOVE_BLOCKED of the preview). */
export const SALE_MOVE_PRODUCT_BLOCKERS = [
  'TARGET_PRODUCT_INACTIVE',
  'TARGET_PRODUCT_HAS_LOTS',
  'TARGET_PRODUCT_BULK',
] as const

export type SaleMoveSaleBlockerCode = (typeof SALE_MOVE_SALE_BLOCKERS)[number]
export type SaleMoveTargetBlockerCode = (typeof SALE_MOVE_TARGET_BLOCKERS)[number]
export type SaleMoveProductBlockerCode = (typeof SALE_MOVE_PRODUCT_BLOCKERS)[number]

/**
 * One blocker. `code` keeps the server's string (an unknown code is still shown, with the generic
 * words); `message` is the server's Spanish sentence, used only to name a product the code alone
 * cannot (§11 TARGET_PRODUCT_*). The screen never shows a code.
 */
export interface SaleMoveBlocker {
  code: string
  message: string | null
}

export interface SaleMoveTarget {
  tenantId: string
  /** Null when the server hides it (NOT_A_MEMBER). */
  name: string | null
  canMoveHere: boolean
  blockers: SaleMoveBlocker[]
}

export interface SaleMoveEligibility {
  canMove: boolean
  blockers: SaleMoveBlocker[]
  targets: SaleMoveTarget[]
  /** Only with `?targetTenantId`. */
  target: SaleMoveTarget | null
}

/** Doc 75 §6.1 reasons a target product matches. */
export type SaleMoveProductMatch = 'SKU' | 'BARCODE' | 'BARCODE_TWIN' | 'NAME'

export interface SaleMoveProductCandidate {
  productId: string
  variantId: string | null
  name: string
  sku: string | null
  barcode: string | null
  matchedBy: SaleMoveProductMatch[]
  /** Already in a link group (of any branches). */
  linked: boolean
}

export type SaleMoveProductResolution = 'COPY' | 'LINK_EXISTING'

export type SaleMoveLineTarget =
  | {
      status: 'LINKED'
      productId: string | null
      variantId: string | null
      /** Null: the product does not track stock there, or the person cannot read it (§11). */
      stockOnHand: number | null
      stockAfter: number | null
      negativeWarning: boolean
    }
  | {
      status: 'NOT_LINKED'
      options: SaleMoveProductResolution[]
      candidates: SaleMoveProductCandidate[]
    }

export interface SaleMoveLine {
  lineId: string
  name: string
  variantName: string | null
  quantity: number
  totalCents: number
  target: SaleMoveLineTarget
}

export type SaleMoveCustomerStatus = 'LINKED' | 'NOT_LINKED' | 'NONE'
export type SaleMoveCustomerOption = 'LINKED' | 'LINK_EXISTING' | 'COPY' | 'NO_CUSTOMER'

/** Doc 76 §5.1 duplicate-check shape (same as `CustomerDuplicateMatch`, without the tenant). */
export interface SaleMoveCustomerCandidate {
  /** Null without read:Customer there (name and branch only). */
  customerId: string | null
  customerName: string
  branchName: string
  matchedBy: ('PHONE' | 'EMAIL')[]
  access: 'EDIT' | 'READ' | 'NONE'
  linkable: boolean
  linkReason: 'GROUP_CONFLICT' | null
  matchToken: string | null
}

export interface SaleMoveCustomer {
  status: SaleMoveCustomerStatus
  targetCustomerId: string | null
  name: string | null
  options: SaleMoveCustomerOption[]
  candidates: SaleMoveCustomerCandidate[]
}

export interface SaleMoveMethodOption {
  paymentMethodId: string
  name: string
  type: string
  suggested: boolean
}

export interface SaleMovePayment {
  paymentId: string
  /** CASH, CARD_DEBIT, CARD_CREDIT, TRANSFER, … (kept as sent). */
  method: string
  amountCents: number
  originMethodName: string | null
  /** Undefined for cash (it goes to the chosen till's cash); may be [] (§11). */
  targetMethodOptions: SaleMoveMethodOption[] | null
}

export interface SaleMoveOriginTill {
  cashSessionId: string
  status: 'OPEN' | 'CLOSED'
  registerName: string
}

export interface SaleMoveTargetTill {
  cashSessionId: string
  registerName: string
  openedBy: string | null
}

export interface SaleMoveTotals {
  subtotalCents: number
  discountCents: number
  totalCents: number
  paidCents: number
  changeDueCents: number
}

export interface SaleMovePreview {
  token: string
  expiresAt: string | null
  saleId: string | null
  folio: string | null
  targetTenantId: string | null
  targetName: string | null
  nextFolio: string | null
  warnings: string[]
  lines: SaleMoveLine[]
  customer: SaleMoveCustomer
  payments: SaleMovePayment[]
  /** Null when the sale left no cash movement in any till. */
  originTill: SaleMoveOriginTill | null
  /** Only the ACTING person's open tills in the target (L5). */
  targetTills: SaleMoveTargetTill[]
  totals: SaleMoveTotals
}

/** The person's pending choices, kept across «Revisar de nuevo». */
export interface SaleMoveLineChoice {
  mode: SaleMoveProductResolution
  targetProductId: string | null
}

export interface SaleMoveCustomerChoice {
  mode: SaleMoveCustomerOption
  targetCustomerId: string | null
  matchToken: string | null
}
