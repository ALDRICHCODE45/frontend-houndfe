/**
 * In-app notifications — wire types, typed against houndfe-backend
 * `docs/frontend-handoff/13-notifications.md` at 8c12ae09.
 *
 * `title` and `body` are Spanish text built by the server. They are plain text: never render them
 * as HTML. There is no CASL permission; the user and the branch come from the JWT.
 */

/** Types the backend produces today (13 §2) and the ones unit 7 adds; unknown future types still render. */
export type NotificationType =
  | 'REQUEST_CREATED'
  | 'REQUEST_REASSIGNED'
  | 'REQUEST_CANCELLED'
  | 'REQUEST_CLAIM_REMINDER'
  | 'REQUEST_ESCALATION'
  | 'REQUEST_OVERDUE'
  | 'CONVERSATION_CUSTOMER_MESSAGE'
  | 'CONVERSATION_UNANSWERED'
  /** BE handoff 24 §5: a pay-in-store hold reached its deadline with a partial payment or a pending receipt. */
  | 'SALE_HOLD_REVIEW'
  /** Backend L11 (ODD restock-backorder S8): a backorder became RESERVED, expired, or its notice to the customer was not delivered. */
  | 'BACKORDER_RESERVED'
  | 'BACKORDER_EXPIRED'
  | 'BACKORDER_NOTICE_UNDELIVERED'
  /** Handoff 71 §10.4: a transfer was sent to this branch, or received with a shortage at the source. */
  | 'TRANSFER_SENT'
  | 'TRANSFER_RECEIVED_WITH_DIFFERENCES'
  /** Handoff 72 §9.1: a customer of the branch has overdue debt (one per customer and day). */
  | 'credit.overdue'
  /** Handoff 72 §9.2: a bot sale left the customer over the limit, with overdue debt or without credit. */
  | 'credit.bot_over_limit'
  /** Handoff 74 §9 (T1): the bot cancelled a sale and money is still owed to the customer. */
  | 'refund.bot_cancel_pending'
  /** Handoff 74 §9 (T2): a CANCELLATION request waits for approval, and its repeating reminder. */
  | 'sale.cancel_approval_pending'
  | 'sale.cancel_approval_reminder'
  /** ODD move-sale T3 (doc 79 §7, phase 4): a sale was moved between branches (to move:Sale holders of both). */
  | 'SALE_MOVED'
  /** ODD move-user-customer (doc 80 §3.5, phase 4): an employee was moved (to move:User holders and the person). */
  | 'STAFF_MOVED'
  /** ODD move-user-customer (doc 80 §4.3 step 6, phase 4): a customer was moved (to move:Customer holders); carries `customerId`. */
  | 'CUSTOMER_MOVED'

/** Close causes of a REQUEST_CANCELLED notice (13 §2). A future cause still renders (no cause line). */
export type NotificationCause =
  | 'CUSTOMER'
  | 'RESOLVED_BY_OTHER'
  | 'CANCELLED_BY_OTHER'
  | 'SIBLING_RESOLVED'
  | 'MERGED'

export type NotificationReason = 'ASSIGNEE' | 'ESCALATION'

export interface NotificationItem {
  id: string
  /** Typed as the known union, but the client tolerates a type it has never seen. */
  type: NotificationType | (string & {})
  title: string
  body: string
  /**
   * `null` for notices that are not about a request (SALE_HOLD_REVIEW, refund.bot_cancel_pending);
   * on `sale.cancel_approval_*` it is the CANCELLATION request (handoff 74 §9).
   */
  requestId: string | null
  /**
   * BE handoff 24 §5: the sale a notice is about (SALE_HOLD_REVIEW); `null` on request notices.
   * Optional: a backend before handoff 24 omits it.
   */
  saleId?: string | null
  /**
   * Backend L11 (ODD restock-backorder S8): the backorder a BACKORDER_* notice is about; `null` on
   * every other notice. Optional: a backend before T2 omits it.
   */
  backorderId?: string | null
  /**
   * Handoff 71 §10.4: the branch transfer a TRANSFER_* notice is about (its `folio` is the T folio); `null` on
   * every other notice. Optional: a backend before handoff 71 omits it.
   */
  transferId?: string | null
  /**
   * Handoff 72 §9.1: the customer a credit notice is about; `null` on every other notice. Optional:
   * a backend before handoff 72 omits it.
   */
  customerId?: string | null
  /**
   * Handoff 74 §9: the refund a `refund.bot_cancel_pending` notice is about; `null` on every other
   * notice. Optional: a backend before handoff 74 omits it.
   */
  refundId?: string | null
  /**
   * Handoff 74 §9: the amount of a bot cancellation notice (pending refund, or paid on
   * `sale.cancel_approval_*`); `null` on every other notice. Optional: older backends omit it.
   */
  amountCents?: number | null
  /** Handoff 74 §9: the cancellation channel on `refund.bot_cancel_pending`; `null` elsewhere. Optional. */
  canceledVia?: 'BOT' | 'POS' | 'SYSTEM' | null
  /** ISO instant. For a notice held out of hours, the instant it was released. */
  createdAt: string
  /** ISO instant, `null` while unread. */
  readAt: string | null

  // Structured fields (13 §3, 8c12ae09). All optional: a backend before 8c12ae09 omits them, and
  // the row must then render exactly as it did without them.
  /** Formatted like the inbox (`S-000123`); `null` only on a row that has none. */
  folio?: string | null
  /** Request subtype code (`UNKNOWN_QUESTION`, …), not the Spanish label. */
  subtype?: string | null
  /** Why a REQUEST_CANCELLED closed; `null` for other types and for rows written before causes. */
  cause?: NotificationCause | null
  /** Only on REQUEST_ESCALATION / REQUEST_OVERDUE: yours (`ASSIGNEE`, wins) or by permission (`ESCALATION`). */
  reason?: NotificationReason | null
  /** The linked request is NEW / IN_PROGRESS at the moment of the read; `null` without a request. */
  requestOpen?: boolean | null
  /** Only on CONVERSATION_UNANSWERED (handoff 20 §T11d): minutes the customer has waited, 5 or 15. Absent → the label has no minutes. */
  level?: number | null
}

export interface NotificationsPage {
  items: NotificationItem[]
  /** Opaque: send it back unchanged. `null` is the last page. */
  nextCursor: string | null
}

export interface NotificationsListParams {
  cursor?: string
  /** 1–50, default 20. */
  limit?: number
  /** Only `true` is ever sent; `false` is the unfiltered list. */
  unread?: boolean
}

export interface UnreadCountResponse {
  count: number
}

export interface MarkReadResponse {
  id: string
  readAt: string
}

export interface MarkAllReadResponse {
  updated: number
}

/** `GET /me/notification-preferences`. Only `soundEnabled` is read here; /perfil edits them. */
export interface NotificationPreferences {
  emailEnabled: boolean
  soundEnabled: boolean
}

export interface NotificationReadOptions {
  /** The executing TanStack query signal. */
  signal?: AbortSignal
}
