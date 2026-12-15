/**
 * Move a customer to another branch — backend doc 80 §4 (ODD move-user-customer T4, S5, S6, S11).
 *
 *   GET  /customers/:id/move/eligibility[?targetTenantId]   §4.1 mode, money, blockers, targets
 *   POST /customers/:id/move/preview                        §4.2 what would happen (no effects)
 *   POST /customers/:id/move (Idempotency-Key)              §4.3 the move, all or nothing
 *   GET  /customers/:id/linked/:tenantId/sales?cursor=      §4.4 «Ventas en Centro», read only
 *
 * Sales never move (S5): the history stays in the origin and is read from the destination.
 */

/** §4.1: MOVE (no money), USE_LINKED (already linked there), COPY_AND_LINK (debt or store credit). */
export type CustomerMoveMode = 'MOVE' | 'USE_LINKED' | 'COPY_AND_LINK'
export const CUSTOMER_MOVE_MODES: readonly CustomerMoveMode[] = ['MOVE', 'USE_LINKED', 'COPY_AND_LINK']

export interface CustomerMoveBranchRef {
  tenantId: string | null
  name: string | null
}

/**
 * A reason the customer (NO_PERMISSION, ARCHIVED, ALREADY_MOVED, CUSTOMER_HAS_OPEN_DEBT,
 * CUSTOMER_HAS_STORE_CREDIT) or one destination (NOT_A_MEMBER, NO_PERMISSION, TARGET_INACTIVE,
 * SAME_BRANCH) cannot take the move. Unknown codes are kept and said in general words.
 */
export interface CustomerMoveBlocker {
  code: string
  message: string | null
  /** CUSTOMER_HAS_OPEN_DEBT / CUSTOMER_HAS_STORE_CREDIT. */
  cents: number | null
  /** ALREADY_MOVED. */
  movedTo: CustomerMoveBranchRef | null
}

export interface CustomerMoveTarget {
  tenantId: string
  name: string | null
  canMoveHere: boolean
  blockers: CustomerMoveBlocker[]
  /** The customer it is already linked to there (→ USE_LINKED). */
  linkedCustomerId: string | null
  /** Per destination (§4.1): USE_LINKED where already linked; null = the eligibility's mode. */
  mode: CustomerMoveMode | null
}

export interface CustomerMoveEligibility {
  mode: CustomerMoveMode
  canMove: boolean
  money: { openDebtCents: number; storeCreditCents: number }
  blockers: CustomerMoveBlocker[]
  targets: CustomerMoveTarget[]
}

/** §4.2 `copies`: what «Crear uno nuevo» copies (doc 76 «Copiar a», everything included). */
export interface CustomerMoveCopies {
  data: boolean
  fiscal: boolean
  commercial: boolean
  notes: boolean
  addresses: number
  pets: number
}

export type CustomerMoveMatchedBy = 'phone' | 'email'

/** §4.2 `targetMatches`: a possible duplicate in the destination (doc 76 §5.1 visibility). */
export interface CustomerMoveMatch {
  /** Phase 3: null when you cannot read customers there («Usar este» is then not possible). */
  customerId: string | null
  name: string
  matchedBy: CustomerMoveMatchedBy[]
}

/** §4.2: DRAFT and SENT quotations; `movable: false` stays in the origin with its reason. */
export interface CustomerMoveQuotation {
  id: string
  folio: string | null
  status: 'DRAFT' | 'SENT'
  totalCents: number
  movable: boolean
  reason: { code: string; message: string | null } | null
}

/** §4.2 `staysInOrigin`: informative counts. */
export interface CustomerMoveStays {
  sales: number
  drafts: number
  openOrders: number
  backorders: number
  chatbotRequests: number
}

export interface CustomerMoveWarning {
  code: string
  message: string | null
}

export interface CustomerMovePreview {
  token: string
  expiresAt: string | null
  /** Phase 3: the mode of this destination (MOVE or USE_LINKED); null when absent. */
  mode?: 'MOVE' | 'USE_LINKED' | null
  /** Phase 3: the destination record in USE_LINKED. */
  linkedCustomerId?: string | null
  copies: CustomerMoveCopies
  targetMatches: CustomerMoveMatch[]
  quotations: CustomerMoveQuotation[]
  staysInOrigin: CustomerMoveStays
  warnings: CustomerMoveWarning[]
}

/** §4.3: what to do with a possible duplicate. Never sent in USE_LINKED. */
export type CustomerMoveOnDuplicate = { action: 'CREATE_NEW' } | { action: 'LINK_EXISTING'; customerId: string }

export interface CustomerMoveRequest {
  token: string
  targetTenantId: string
  reason: string
  onDuplicate?: CustomerMoveOnDuplicate
}

export interface CustomerMoveQuotationMoved {
  fromId: string
  toId: string | null
  toFolio: string | null
}

/** §4.3 201. */
export interface CustomerMoveResult {
  moveId: string | null
  fromCustomerId: string | null
  toCustomerId: string
  toTenantId: string | null
  quotationsMoved: CustomerMoveQuotationMoved[]
  quotationsKept: number
  movedAt: string | null
}

/** §4.4 `movedTo` (origin, archived) / `movedFrom` (destination) of `GET /customers/:id`. */
export interface CustomerMoveLink {
  tenantId: string | null
  tenantName: string | null
  customerId: string | null
  movedAt: string | null
  reason: string | null
  movedBy: { id: string | null; name: string | null } | null
}

/** §4.4: one sale of the linked customer in another branch, read only. */
export interface LinkedBranchSale {
  id: string
  folio: string | null
  status: string | null
  paymentStatus: string | null
  totalCents: number
  at: string | null
}

export interface LinkedBranchSalesPage {
  items: LinkedBranchSale[]
  nextCursor: string | null
  total: number | null
}
