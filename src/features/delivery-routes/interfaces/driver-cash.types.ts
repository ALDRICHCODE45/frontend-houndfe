/**
 * Driver cash custody (handoff 63, ODD owner-decisions-permissions T4).
 *
 * Cash collected at a stop without a till stays «en manos del repartidor» until a cashier with an
 * open till receives it; then it goes into that till and its corte. Amounts are integer cents,
 * dates ISO 8601. The acting user always comes from the JWT (never in a body or URL).
 */

export type DriverCashHandoverStatus = 'PENDING' | 'RECEIVED'

export interface DriverCashPerson {
  id: string
  name: string
}

/** §3.3 — one handover. */
export interface DriverCashHandover {
  id: string
  status: DriverCashHandoverStatus
  driver: DriverCashPerson
  /** Sum of the collections the handover took (what the system says). */
  expectedCents: number
  /** What the driver counted. */
  declaredCents: number
  /** What the cashier counted; `null` while PENDING. */
  receivedCents: number | null
  /** received − declared; `null` while PENDING. */
  differenceCents: number | null
  /** received − expected; `null` while PENDING. */
  expectedDifferenceCents: number | null
  /** max(expected − received, 0), back in the driver's custody; `null` while PENDING. */
  shortfallCents: number | null
  entryCount: number
  cashSessionId: string | null
  receivedBy: DriverCashPerson | null
  notes: string | null
  receiptNotes: string | null
  createdAt: string
  receivedAt: string | null
}

/** §3.1 — one collection still in the driver's hands. */
export interface DriverCashEntry {
  id: string
  routeId: string
  stopId: string
  saleId: string
  saleFolio: string | null
  kind: 'COLLECTION' | 'SHORTFALL'
  salePaymentId: string | null
  originHandoverId: string | null
  amountCents: number
  collectedAt: string
  handoverId: string | null
  saleStatus: string
  refundedCents: number
  flagged: boolean
}

/** §3.1 — `GET /driver-cash/me`. */
export interface DriverCashMine {
  driverUserId: string
  /** Everything still in hands (IN_HANDS). */
  pendingCents: number
  /** Not yet in any handover: what a new handover would take. */
  availableCents: number
  /** Already in a PENDING handover, waiting for a cashier. */
  inPendingHandoverCents: number
  since: string | null
  entries: DriverCashEntry[]
  pendingHandovers: DriverCashHandover[]
}

/** §3.2 — `POST /driver-cash/handovers` body. */
export interface DriverCashHandoverPayload {
  declaredCents: number
  notes?: string
}

/** §3.5 — `POST /driver-cash/handovers/:id/receive` body. */
export interface DriverCashReceivePayload {
  /** The cashier's OWN open till. */
  cashSessionId: string
  receivedCents: number
  /** Required on any difference (received ≠ declared OR received ≠ expected). */
  notes?: string
}

/** §3.6 — one driver in `GET /driver-cash/custody`. */
export interface DriverCashCustodyItem {
  driver: DriverCashPerson
  pendingCents: number
  inPendingHandoverCents: number
  entryCount: number
  since: string | null
  flaggedEntries: number
  routes: Array<{ routeId: string; pendingCents: number; entryCount: number; since: string | null }>
}

/** §3.6 — `GET /driver-cash/custody`, largest amount first. */
export interface DriverCashCustody {
  totalPendingCents: number
  items: DriverCashCustodyItem[]
}
