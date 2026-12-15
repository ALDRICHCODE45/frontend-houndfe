/**
 * S1 subset — cash-register contract types (registers, sessions, blind count,
 * declaration/verification, custody, FLOAT and drawer release).
 *
 * Source of truth: the authoritative backend contract
 * `houndfe-backend/.tmp/cash-register-closing/docs/cash-register-closing.md`
 * (routes/envelopes/status/errors and fictional examples A–G) plus the
 * frontend handoff `docs/cash-register-frontend-handoff.md`.
 *
 * Hard invariants encoded here:
 *   - every monetary field is an integer number of cents;
 *   - `blind` session projections omit `expectedCashCents` / `differenceCents`
 *     (optional = absent, never `null` and never coerced to `0`);
 *   - `requiredChannels` is a detail-level, identity-only field present only in
 *     the owner's frozen blind window;
 *   - the declaration `comparison` is a normal/fallback union.
 *
 * Close + corte (`CashClosing`, frozen snapshot), the closings list, handover
 * recipients and the `status` / `drawerOpen` session filters follow
 * houndfe-backend `docs/frontend-handoff/25-cash-redesign.md`. Sales binding
 * (`cashSessionId`) stays out of this module.
 */

// ─── Enums and unions ────────────────────────────────────────────────────────

/** `method` domain of every channel identity. */
/** D31 (handoff 58): `VOUCHER` «Vales» / `OTHER` «Otro» get their own channel, never the cash drawer. */
export type CashMethod = 'CASH' | 'CARD_CREDIT' | 'CARD_DEBIT' | 'TRANSFER' | 'VOUCHER' | 'OTHER'

/** `OPEN → COUNTING → SUBMITTED → CLOSED`; drawer release is a separate event. */
export type CashSessionStatus = 'OPEN' | 'COUNTING' | 'SUBMITTED' | 'CLOSED'

/** Movement kinds observable in a visible session detail. */
export type CashMovementKind =
  | 'CASH_IN'
  | 'CASH_OUT'
  | 'SALE_PAYMENT'
  | 'SALE_CHANGE'
  | 'REFUND_SETTLEMENT'
  // Handoff 63 §3.5: a driver's handover received into this till, for what the cashier counted.
  | 'DRIVER_HANDOVER'
  // ODD move-sale T3 (doc 79 §6, §11): a sale moved to / from another branch, one row per payment
  // (cash net of the change); `reason` is the move reason, `saleFolio` the sale in THIS branch.
  | 'SALE_MOVED_OUT'
  | 'SALE_MOVED_IN'

/** Origin of a ledger movement. */
type CashMovementSourceType = 'MANUAL' | 'PAYMENT' | 'SALE' | 'REFUND' | 'DRIVER_HANDOVER' | 'SALE_MOVE_OUT' | 'SALE_MOVE_IN'

/** Count revisions: the cashier declaration and the verifier recount. */
type CashCountKind = 'DECLARATION' | 'VERIFICATION'

/** `FLOAT` is retained as the next opening fund; `WITHDRAWAL` leaves the drawer. */
export type CashHandoverKind = 'WITHDRAWAL' | 'FLOAT'

// ─── Registers ───────────────────────────────────────────────────────────────

/** Identity-only register view embedded in session documents. */
interface CashRegisterSummary {
  id: string
  name: string
  isActive: boolean
}

/**
 * Who holds a register's drawer (handoff 31). Present only with `read:CashSession`
 * and when the session is the caller's own or they hold `read:CashSessionAudit`.
 */
export interface CashRegisterHeldBy {
  sessionId: string
  status: CashSessionStatus
  openedAt: string
  cashierDisplayName: string | null
  byMe: boolean
}

/** `GET /cash-registers` item and `POST`/`PATCH /cash-registers` document. */
export interface CashRegister extends CashRegisterSummary {
  createdAt: string
  /**
   * Held-drawer snapshot (handoff 31, GET /cash-registers): `true` while any
   * session of the register has the drawer unreleased — the same rule that
   * refuses an open with `CASH_REGISTER_UNRELEASED_SESSION`. Optional only
   * because the POST/PATCH documents omit it; absent is read as free and the
   * server's refusal on open remains the safety net.
   */
  drawerHeld?: boolean
  /** Non-null whenever `drawerHeld` is true; never carries a name. */
  drawerHeldStatus?: CashSessionStatus | null
  /** `openedAt` of the holding session (ISO); non-null whenever held. */
  drawerHeldSince?: string | null
  heldBy?: CashRegisterHeldBy | null
}

export interface CashRegisterListResponse {
  items: CashRegister[]
}

export interface CashRegisterCreatePayload {
  name: string
}

/** Rename / activate. Absent keys are not sent. */
export interface CashRegisterUpdatePayload {
  name?: string
  isActive?: boolean
}

// ─── Sessions ────────────────────────────────────────────────────────────────

/**
 * `CashSessionProjection`. `expectedCashCents` and `differenceCents` exist only
 * when visible; in the blind window they are absent (not `null`, not `0`).
 *
 * Display fields (handoff 09-cash-display-fields.md) hold no amounts, so a blind
 * projection carries them too. They are optional only so an older payload still
 * reads; `null` (or absent) shows nothing, never an id.
 */
export interface CashSession {
  id: string
  tenantId: string
  registerId: string
  status: CashSessionStatus
  cashierUserId: string
  openingCents: number
  frozenAt: string | null
  drawerReleasedAt: string | null
  blind: boolean
  expectedCashCents?: number
  differenceCents?: number
  openedAt?: string
  /** `null` until the session is `CLOSED`. */
  closedAt?: string | null
  cashierDisplayName?: string | null
}

/** 1-based `page` / `limit`, optional register, ISO-8601 timezone, cashier, pending-only. */
export interface CashSessionListParams {
  page?: number
  limit?: number
  registerId?: string
  from?: string
  to?: string
  cashierUserId?: string
  pendingOnly?: boolean
  /** Exact lifecycle, any of (handoff 25 §2). Sent as a comma list; empty is not sent. */
  status?: CashSessionStatus[]
  /** `true` = drawer still held (`drawerReleasedAt: null`), `false` = released. */
  drawerOpen?: boolean
}

export interface CashSessionListResponse {
  items: CashSession[]
  page: number
  limit: number
  total: number
}

/** Identity-only channel entry (`CASH` or `PM:<id>` / `METHOD:<METHOD>`). */
export interface CashChannelIdentity {
  channelKey: string
  channelLabel: string
  method: CashMethod
}

/** Frozen expected channel list (`channelSnapshot`), never the closing `channels[]`. */
interface CashChannelSnapshotLine extends CashChannelIdentity {
  expectedCents: number
}

interface CashCountLine {
  channelKey: string
  amountCents: number
}

interface CashDenomination {
  denominationCents: number
  quantity: number
}

/** Blind count body: `lines`, optional `denominations`, optional `notes` only. */
export interface CashCountPayload {
  lines: CashCountLine[]
  denominations?: CashDenomination[]
  notes?: string
}

export interface CashDeclaration {
  revision: number
  lines: CashCountLine[]
  denominations: CashDenomination[] | null
  notes: string | null
  cashCents: number
}

interface CashVerification extends CashDeclaration {
  actorUserId: string
}

interface CashCount {
  id: string
  kind: CashCountKind
  revision: number
  actorUserId: string
  lines: CashCountLine[]
  denominations: CashDenomination[] | null
  notes: string | null
  createdAt: string
}

interface CashMovement {
  id: string
  kind: CashMovementKind
  deltaCents: number
  method: CashMethod
  channelKey: string
  channelLabel: string
  sourceType: CashMovementSourceType
  /** Payment / settlement / random id depending on `sourceType`: never a sale id (handoff 53). */
  sourceId: string
  actorUserId: string
  reason: string | null
  occurredAt: string
  /**
   * Sale this movement belongs to (handoff 53, CAJA-11). `null` for manual
   * movements and for the change of a customer «Cobrar todo»; absent on an
   * older backend. Link with `saleId`.
   */
  saleId?: string | null
  /** May be `null` even with `saleId` (a sale without folio): print «Venta sin folio». */
  saleFolio?: string | null
  /**
   * ODD move-sale T4 (doc 79 §7.1): `true` on a correction after the cut (a `SALE_MOVED_OUT` written
   * once the till was counting or closed); absent on every other row.
   */
  afterClose?: boolean
  /** ODD move-sale T4 (doc 79 §7.2): on SALE_MOVED_OUT / IN, the other branch and its folio; `null` if unresolved. */
  otherBranch?: { tenantId: string | null; name: string | null } | null
  otherFolio?: string | null
}

// ─── Comparisons (declare normal/fallback union) ─────────────────────────────

/** Normal comparison returned by VERIFY/CLOSE and by DECLARE when accepted. */
export interface CashComparisonNormal {
  expectedCents: number
  declaredCents: number
  verifiedCents: number | null
  declarationDifferenceCents: number
  verificationDifferenceCents: number | null
  verifiedVsExpectedDifferenceCents: number | null
  requiresDeclarationNotes: boolean
  requiresVerificationNotes: boolean
  hasDiscrepancy: boolean
}

/**
 * Fallback comparison returned only by DECLARE when `compareSafely` catches a
 * missing-note or overflow rule. Deliberately has no
 * `declarationDifferenceCents`; `differenceCents` is `null` when the
 * subtraction itself is unrepresentable.
 */
export interface CashComparisonFallback {
  expectedCents: number
  declaredCents: number
  verifiedCents: number | null
  differenceCents: number | null
  requiresDeclarationNotes: boolean
  requiresVerificationNotes: boolean
  hasDiscrepancy: boolean
  notesRequired: boolean
}

export type CashComparison = CashComparisonNormal | CashComparisonFallback

/**
 * Discriminates the DECLARE fallback from the normal comparison. The fallback is
 * the only shape carrying `notesRequired` and lacking `declarationDifferenceCents`.
 */
export function isCashComparisonFallback(
  comparison: CashComparison,
): comparison is CashComparisonFallback {
  return 'notesRequired' in comparison
}

// ─── Command / read responses ────────────────────────────────────────────────

export interface CashSessionOpenedResponse {
  session: CashSession
  register: CashRegisterSummary
}

export interface CashStartCountResponse {
  session: CashSession
}

/** `POST /cash-sessions/:id/declarations` — `201` plain JSON document. */
export interface CashDeclareResponse {
  sessionId: string
  status: 'SUBMITTED'
  declaration: CashDeclaration
  comparison: CashComparison
}

/** Append-only explanation after submission. */
export interface CashAnnotationNotesPayload {
  notes: string
}

export interface CashDeclarationNotesResponse {
  sessionId: string
  revision: number
  lines: CashCountLine[]
  denominations: CashDenomination[] | null
  notes: string
}

export interface CashVerifyResponse {
  sessionId: string
  verification: CashVerification
  comparison: CashComparisonNormal
}

export interface CashMovementPayload {
  amountCents: number
  reason: string
}

export interface CashMovementResponse {
  id: string
  sessionId: string
  kind: 'CASH_IN' | 'CASH_OUT'
  deltaCents: number
  occurredAt: string
}

export interface CashDrawerReleaseResponse {
  sessionId: string
  drawerReleasedAt: string
}

// ─── Custody and FLOAT ───────────────────────────────────────────────────────

export interface CashHandover {
  id: string
  sessionId: string
  kind: CashHandoverKind
  declaredCents: number
  receivedCents: number | null
  senderUserId: string
  receiverUserId: string
  receiptActorUserId: string | null
  declaredAt: string
  receivedAt: string | null
  notes: string | null
  receiptNotes: string | null
}

/** Outgoing custody declaration. The receipt actor is always the JWT subject. */
export interface CashHandoverDeclarationPayload {
  handoverKind: CashHandoverKind
  recipientUserId: string
  declaredCents: number
  notes?: string
}

/** Recipient receipt: explicit received amount, optional notes. */
export interface CashHandoverReceivePayload {
  receivedCents: number
  notes?: string
}

/**
 * Narrow custody item; `FLOAT` items add the source register and drawer state.
 * Every kind carries the sender's name, the source register's name and the
 * sender's notes (handoff 09), each `null` when missing.
 */
export interface CashCustodyItem {
  id: string
  sessionId: string
  kind: CashHandoverKind
  declaredCents: number
  receivedCents: number | null
  senderUserId: string
  receiverUserId: string
  declaredAt: string
  receivedAt: string | null
  sourceRegisterId?: string
  sourceDrawerReleasedAt?: string | null
  senderDisplayName?: string | null
  sourceRegisterName?: string | null
  /** Notes the sender wrote when declaring; the receiver's receipt notes are not included. */
  notes?: string | null
}

/** Eligible FLOAT always reports its source register and drawer state. */
export interface CashEligibleFloatItem extends CashCustodyItem {
  sourceRegisterId: string
  sourceDrawerReleasedAt: string | null
}

interface CashCustodyPage<T> {
  items: T[]
  page: number
  limit: number
  total: number
}

/** `GET /cash-handovers/custody` — recipient-scoped, no client filters. */
export interface CashCustody {
  pendingHandovers: CashCustodyPage<CashCustodyItem>
  eligibleFloat: CashCustodyPage<CashEligibleFloatItem>
}

export interface CashCustodyParams {
  page?: number
  limit?: number
}

// ─── Session detail ──────────────────────────────────────────────────────────

/**
 * Closing reference embedded in a session detail. It carries no snapshot; the
 * full document is {@link CashClosing} (`GET /cash-closings/:id`).
 */
export interface CashClosingReference {
  id: string
  sessionId: string
  folio: string
  createdAt: string
}

/** `GET /cash-sessions/:id` — plain JSON, no wrapper key. */
export interface CashSessionDetail {
  session: CashSession
  register: CashRegisterSummary | null
  movements: CashMovement[]
  counts: CashCount[]
  handovers: CashHandover[]
  closing: CashClosingReference | null
  channelSnapshot: CashChannelSnapshotLine[] | null
  /** Identity-only, present only for the owner's frozen blind window. */
  requiredChannels?: CashChannelIdentity[]
  /**
   * Handoff 63 §6: cash still in the hands of ALL the branch's drivers (IN_HANDS, shortfalls
   * included), in cents. Informative only — never blocks a close. `null` = unknown (the server
   * could not compute it): show nothing. Absent on older servers.
   */
  pendingDriverCashCents?: number | null
  /**
   * ODD move-sale T4 (doc 79 §7.1): corrections after the cut of this till (`[]` in the cashier's blind
   * view and on an open till). Raw: read it through `parsePostCloseCorrections`.
   */
  postCloseCorrections?: unknown
}

// ─── Received handovers (handoff 53, CAJA-14) ───────────────────────────────────

/** `GET /cash-handovers/received` item: a handover the caller already received. */
export interface CashReceivedHandover {
  id: string
  sessionId: string
  kind: CashHandoverKind
  declaredCents: number
  receivedCents: number
  /** received − declared. */
  differenceCents: number
  senderUserId: string
  senderDisplayName: string | null
  sourceRegisterId: string | null
  sourceRegisterName: string | null
  declaredAt: string
  receivedAt: string
  /** Sender note. */
  notes: string | null
  /** Receiver note. */
  receiptNotes: string | null
}

/**
 * Recipient-scoped by the JWT (no receiver/tenant key). `from` inclusive / `to`
 * exclusive over `receivedAt`, ISO with an explicit offset.
 */
export interface CashReceivedHandoverListParams {
  page?: number
  limit?: number
  kind?: CashHandoverKind
  from?: string
  to?: string
}

export interface CashReceivedHandoverListResponse {
  items: CashReceivedHandover[]
  page: number
  limit: number
  total: number
}

// ─── Handover recipients (handoff 25 §1) ─────────────────────────────────────

/** `GET /cash-handovers/recipients?kind=` item: pick by name and role, send `userId`. */
export interface CashHandoverRecipient {
  userId: string
  displayName: string
  /** Role(s) in this sucursal that grant receipt, sorted and joined with ", ". */
  roleName: string
}

export interface CashHandoverRecipientsResponse {
  items: CashHandoverRecipient[]
}

// ─── Close and corte (handoff 25 §5, §6) ─────────────────────────────────────

/** `POST /cash-sessions/:id/close` body: optional notes (trimmed, 1–2000 chars). */
export interface CashClosePayload {
  notes?: string
}

/** One frozen channel. `differenceCents` is declared − expected only. */
export interface CashClosingChannel extends CashChannelIdentity {
  expectedCents: number
  declaredCents: number
  verifiedCents: number | null
  differenceCents: number
}

/** One frozen handover. No guaranteed order: sort by `declaredAt` in the UI. */
export interface CashClosingHandover {
  handoverId: string
  kind: CashHandoverKind
  declaredCents: number
  receivedCents: number | null
  senderUserId: string
  receiverUserId: string | null
  receiptActorUserId: string | null
  /** Names frozen with the corte (additive; absent on old cortes). Display only. */
  senderName?: string | null
  receiverName?: string | null
  receiptActorName?: string | null
  declaredAt: string
  receivedAt: string | null
}

/** One noted declaration revision frozen with the corte (handoff 53, CAJA-08). */
export interface CashClosingDeclarationNote {
  revision: number
  notes: string
  actorUserId: string
  actorName: string | null
  createdAt: string
}

/** One sale with movements in the session (handoff 53, CAJA-11). Positive cents except `cashNetCents`. */
export interface CashClosingSale {
  saleId: string
  saleFolio: string | null
  paymentsCents: number
  changeCents: number
  refundsCents: number
  /** Net effect on the drawer: cash payments − change − cash refunds. */
  cashNetCents: number
  firstOccurredAt: string
  /**
   * Sale status frozen at close (handoff 53 §6, SMOKE-03). Absent on cortes closed
   * before it existed: render as before, never assume CONFIRMED.
   */
  saleStatus?: 'CONFIRMED' | 'CANCELED' | 'DRAFT' | 'MOVED' | (string & {})
  /** ODD move-sale T3 (doc 79 §11): money that left this till (origin) / entered it (destination) by a move. */
  movedOutCents?: number
  movedInCents?: number
  /**
   * Refund still owed to the customer at close (frozen; informative only, not
   * subtracted from the drawer). Absent on older cortes.
   */
  pendingRefundCents?: number
}

/** One manual CASH_IN / CASH_OUT frozen with the corte (handoff 53, CAJA-11). */
export interface CashClosingManualMovement {
  movementId: string
  kind: 'CASH_IN' | 'CASH_OUT'
  /** Negative for CASH_OUT. */
  deltaCents: number
  reason: string | null
  actorUserId: string
  actorName: string | null
  occurredAt: string
}

/**
 * Frozen snapshot (never recomputed). `expectedCents` / `declaredCents` /
 * `verifiedCents` and `comparison` are PHYSICAL CASH totals only.
 */
export interface CashClosingSnapshot {
  sessionId: string
  tenantId: string
  registerId: string
  folio: string
  cashierUserId: string
  openingCents: number
  expectedCents: number
  declaredCents: number
  verifiedCents: number | null
  verifierUserId: string | null
  channels: CashClosingChannel[]
  handovers: CashClosingHandover[]
  /** Original declaration (revision 1) time. */
  countedAt: string
  verifiedAt: string | null
  closedAt: string
  closedByUserId: string
  /**
   * Session opening time, frozen at close. `null` for cortes closed before it
   * was stored (the backend never fills it from the live session): read
   * `GET /cash-sessions/:id` → `session.openedAt` instead.
   */
  openedAt: string | null
  registerName: string | null
  cashierName: string | null
  verifierName: string | null
  closedByName: string | null
  /** The LATEST declaration note only (kept for old readers). */
  declarationNotes: string | null
  /**
   * Every noted declaration revision, oldest first (handoff 53). Absent on
   * cortes closed before it: fall back to `declarationNotes`.
   */
  declarationNoteHistory?: CashClosingDeclarationNote[] | null
  verificationNotes: string | null
  comparison: CashComparisonNormal
  closingNotes: string | null
  /**
   * Sales of the session by first movement time (handoff 53). Absent (or null)
   * on older cortes — absent ≠ empty: hide the block, never «sin ventas».
   */
  sales?: CashClosingSale[] | null
  /** Manual entries/exits, oldest first (handoff 53). Absent on older cortes. */
  manualMovements?: CashClosingManualMovement[] | null
}

/** `POST /cash-sessions/:id/close` (201) and `GET /cash-closings/:id`. */
export interface CashClosing extends CashClosingReference {
  snapshot: CashClosingSnapshot
  /**
   * ODD move-sale T4 (doc 79 §7.1): beside the snapshot (never inside it). Raw: read them through
   * `parsePostCloseCorrections` / `parseDifferenceWithCorrections`. Absent on an older backend.
   */
  postCloseCorrections?: unknown
  differenceWithCorrections?: unknown
}

/**
 * `GET /cash-closings` item (handoff 25 §3.1): identity plus the closed
 * session's register and cashier with their CURRENT names (the detail keeps the
 * names frozen at close) and the frozen cash difference declared − expected
 * (negative = faltante, `null` when the snapshot has none). No snapshot.
 */
export interface CashClosingListItem extends CashClosingReference {
  register: { id: string; name: string | null } | null
  cashier: { userId: string; displayName: string | null } | null
  differenceCents: number | null
}

/** 1-based paging; `cashierUserId` is the closed session's cashier (§3). */
export interface CashClosingListParams {
  page?: number
  limit?: number
  registerId?: string
  cashierUserId?: string
  from?: string
  to?: string
}

export interface CashClosingListResponse {
  items: CashClosingListItem[]
  page: number
  limit: number
  total: number
}
