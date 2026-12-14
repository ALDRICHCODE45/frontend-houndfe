import type { ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import type { PickupRules, RowShipment, Shipment, ShipmentStatusFilter } from './shipments.types'

/**
 * «Pedidos» wire shapes (backend handoff 36, slice 3; handoff 37, slice 4; contract §3, §5.1, §10.3–§10.5, §11.1).
 * Read as the backend sends them; unknown codes stay strings so a value added by a later slice
 * still renders (and an unknown action is simply not offered).
 */

export type OrderDeliveryMethod = 'CARRIER' | 'OWN_ROUTE' | 'STORE_PICKUP'

/** Backend-computed actions (state + caller permissions). */
export type OrderAction =
  | 'handover'
  | 'collect_balance'
  | 'buy_label'
  | 'reprint_label'
  | 'cancel_label'
  | 'request_pickup'
  | 'refresh_tracking'
  | 'reconcile'

/** The actions the POS can run today (slices 3–6); any other is hidden until its slice ships. */
export type SliceOrderAction = OrderAction

/** Row-menu actions that load the sale and open a label dialog (OrderRowLabelHost). */
export type OrderRowLabelAction = Extract<OrderAction, 'buy_label' | 'reconcile' | 'cancel_label' | 'request_pickup'>

/** `order` on each GET /sales row (§4); `null` for counter and bot sales. */
export interface OrderRowBlock {
  deliveryMethod: OrderDeliveryMethod | (string & {})
  /** `YYYY-MM-DD`, STORE_PICKUP only (informative). */
  pickupBy: string | null
  openDebtCents: number
  /** The newest shipment (slice 4), `null` when none. */
  shipment: RowShipment | null
  actions: (OrderAction | (string & {}))[]
}

export interface OrderActorRef {
  id: string
  name: string
  /**
   * Doc 74 §7: «Saldo a favor». «Diferencias (T4)» 8 lists it on GET /sales/:id, not on GET /sales
   * rows, so today a row does not carry it (absent = 0); read when present.
   */
  storeCreditBalanceCents?: number
  /**
   * Handoff 76 §9.7 (linked-customers fix 7): the per-branch store credit, when the row carries it
   * (§9.7 lists it on GET /sales/:id and drafts, not on GET /sales rows). Raw: `mapLinkedStoreCredit`.
   */
  linkedStoreCredit?: unknown
}

/** One GET /sales row as the «Pedidos» list reads it. */
export interface OrderListRow {
  id: string
  folio: string | null
  status: string
  paymentStatus: string | null
  deliveryStatus: string
  totalCents: number
  debtCents: number
  confirmedAt: string | null
  customer: OrderActorRef | null
  order: OrderRowBlock | null
  /** Handoff 70 §8.3: some line misses stock taken by another sale (always present on T2 rows). */
  hasStockShortage?: boolean
}

export interface OrdersListParams {
  page: number
  limit: number
  sortBy?: 'confirmedAt' | 'totalCents' | 'createdAt' | 'debtCents'
  sortOrder?: 'asc' | 'desc'
  q?: string
  /** CSV of methods, or `ANY` (= every order). */
  deliveryMethod: string
  deliveryStatus?: string
  /** CSV of shipment statuses (OR-ed, handoff 37 §6). */
  shipmentStatus?: ShipmentStatusFilter | (string & {})
  pickupOverdue?: boolean
  status?: string
  paymentStatus?: string
  /** Handoff 70 §8.3: only sales with a stock shortage; sent as the string "true" only when set. */
  hasStockShortage?: boolean
}

export interface OrdersListResponse {
  data: OrderListRow[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

// ─── GET /sales/:id `order` block (§3) ──────────────────────────────────────────

export interface OrderContact {
  customerEmail: string | null
  usesStoreEmail: boolean
  storeEmailConfigured: boolean
}

export interface PickupLocationAddress {
  addressLine1?: string | null
  addressLine2?: string | null
  neighborhood?: string | null
  municipality?: string | null
  state?: string | null
  postalCode?: string | null
  formatted?: string | null
}

/** The bot's `pickupLocation` object, built by the same backend service. */
export interface PickupLocation {
  name: string | null
  address: PickupLocationAddress | null
  hours: { summary?: string | null } | null
  location: unknown
}

export interface OrderAdjustment {
  kind: 'CHARGE' | 'PACKAGE_OVERRIDE' | (string & {})
  previousCents: number | null
  newCents: number | null
  reason: string | null
  userId: string | null
  userName: string | null
  createdAt: string | null
  /** Handoff 41 §4: the manager preset (`FREE` | `PERCENT` | `AMOUNT` | `DEFAULT`), `null` otherwise. */
  preset?: string | null
  value?: number | null
}

export interface OrderShipping {
  quoteId: string | null
  quoteExpiresAt: string | null
  /** `own_route` for the own route. */
  selectedOptionId: string | null
  provider: string | null
  carrier: string | null
  service: string | null
  etaDays: number | null
  costCents: number | null
  creditCents: number | null
  insuranceCostCents: number | null
  insuranceChargedToCustomer: boolean | null
  /** Declared value of the selected quote (handoff 39 §4); `null` when none. Display only. */
  declaredValueCents: number | null
  /** Pickup rules of the selected option (contract §10.6), when the read carries them. */
  pickup?: PickupRules | null
  computedChargeCents: number | null
  chargeCents: number | null
  adjustments: OrderAdjustment[]
  /** Handoff 41 §3: the selected option's support snapshot; `null` without one or pre-policy. */
  support?: ShippingSupport | null
  freeShippingRemainingCents?: number | null
}

export interface OrderDetailBlock {
  deliveryMethod: OrderDeliveryMethod | (string & {})
  pickupBy: string | null
  shippingAddressId: string | null
  contact: OrderContact | null
  pickupLocation: PickupLocation | null
  shipping: OrderShipping | null
  /** CARRIER orders: every shipment, newest first (handoff 37 §6); `[]` otherwise. */
  shipments: Shipment[]
  actions: (OrderAction | (string & {}))[]
}

// ─── POST /sales/:id/handover (§2) ──────────────────────────────────────────────

/** Same tenders as POST /sales/:id/payments, without `credit`. */
export type HandoverPaymentMethod = 'cash' | 'card_debit' | 'card_credit' | 'transfer'

export interface HandoverPayment {
  method: HandoverPaymentMethod
  amountCents: number
  reference?: string
  paymentMethodId?: string
}

export interface HandoverPayload {
  payments?: HandoverPayment[]
  cashSessionId?: string
}

export interface HandoverResponse {
  saleId: string
  deliveryStatus: string
  totalCents: number
  paidCents: number
  debtCents: number
  paymentStatus: string
  paymentIds: string[]
}
