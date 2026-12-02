/**
 * Carrier label wire shapes (backend handoff 37, slice 4; handoff 38, slice 5 tracking; contract §4,
 * §10.3–§10.5, §11.6–§11.8).
 * Read as the backend sends them; unknown statuses / codes stay strings so a value added by a later
 * slice (tracking, cancel) still renders.
 */

/** `thermal_4x6` = térmica 4×6 in; `letter` = carta. Chosen per purchase (Q9). */
export type LabelFormat = 'thermal_4x6' | 'letter'

export const LABEL_FORMATS: readonly LabelFormat[] = ['thermal_4x6', 'letter']

/** Shipment statuses; slice 4 sends the first four, slices 5–6 the rest. */
export type ShipmentStatus =
  | 'PURCHASING'
  | 'PURCHASED'
  | 'PURCHASE_UNKNOWN'
  | 'FAILED'
  | 'PICKUP_REQUESTED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'EXCEPTION'
  | 'RETURNED'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'

/** `GET /sales?shipmentStatus=` values (§6), repeatable / CSV, OR-ed. */
export type ShipmentStatusFilter = 'NONE' | 'PURCHASING' | 'PURCHASE_UNKNOWN' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED'

export interface ShipmentLastEvent {
  status: ShipmentStatus | (string & {})
  description: string | null
  occurredAt: string | null
}

export interface ShipmentEvent extends ShipmentLastEvent {
  location: string | null
  source: 'SYSTEM' | 'POLL' | 'WEBHOOK' | (string & {})
}

export interface ShipmentInsurance {
  declaredValueCents: number | null
  costCents: number | null
  policyNumber: string | null
  policyAvailable: boolean
}

export interface ShipmentFailure {
  code: string
  /** The provider text (Spanish from Envíos Perros, Skydropx's own text), `null` when none. */
  message: string | null
  /** When the failure was recorded, when the backend sends it. */
  at?: string | null
  /**
   * L37: FAILED does not guarantee no charge. `paid` = the provider charged and the refund is pending
   * (re-checked by the backend), `refunded` = charged and given back, `null` = no charge known — only
   * trusted for Envíos Perros (a Skydropx FAILED with `null` may still have been charged). Absent on
   * data recorded before the backend sent it (or an unknown value): nothing is claimed.
   */
  providerPaymentStatus?: ShipmentProviderPaymentStatus | null
}

export type ShipmentProviderPaymentStatus = 'paid' | 'refunded'

/** Handoff 37 §2.1.1: `LABEL_PENDING` = bought and paid at Skydropx, label still being generated. */
export type ShipmentPendingReason = 'LABEL_PENDING' | (string & {})

export interface PickupWindow {
  from: string
  to: string
}

/**
 * Contract §10.6: pickup rules of the option; the shipment repeats them under `pickup.rules` with the
 * dates recomputed from the label date. Any field may be missing (Skydropx dates until confirmed).
 */
export interface PickupRules {
  available?: boolean | null
  requiredAtPurchase?: boolean | null
  earliestDate?: string | null
  latestDate?: string | null
  weekdaysOnly?: boolean | null
  windows?: PickupWindow[] | null
}

/** Handoff 39 §6: `null` when no pickup was asked. */
export interface ShipmentPickup {
  status: 'REQUESTING' | 'REQUESTED' | 'UNKNOWN' | (string & {}) | null
  /** `YYYY-MM-DD` (Mexico City calendar). */
  date: string | null
  windowFrom: string | null
  windowTo: string | null
  /** Envios Perros `folio` / Skydropx `request_number`. */
  ref: string | null
  rules?: PickupRules | null
}

/** Handoff 39 §6: `null` until a cancel is confirmed or pending. The refund goes to the provider balance. */
export interface ShipmentRefund {
  status: 'PENDING' | 'REFUNDED' | 'REJECTED' | (string & {})
  refundedCents: number | null
  /**
   * EP audit: days until a PENDING refund reaches the provider balance, when the provider said it
   * (already counted down by the backend, never below 0); `null` / absent otherwise.
   */
  daysRemaining?: number | null
}

/** Handoff 39 §6: `null` until a cancel is requested; a refused cancel clears it. */
export interface ShipmentCancellation {
  reason: string | null
  userId: string | null
  requestedAt: string | null
  /** `null` while `CANCEL_REQUESTED`. */
  cancelledAt: string | null
}

export interface ShipmentReconciliation {
  resolution: 'provider_found' | 'provider_absent' | 'purchased' | 'not_purchased' | (string & {})
  reason: string | null
  userId: string | null
  at: string | null
}

/** §5: `GET /shipments/:id`, `order.shipments[]`, the purchase and reconcile answers. */
export interface Shipment {
  id: string
  saleId: string
  provider: string
  carrier: string | null
  service: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  status: ShipmentStatus | (string & {})
  labelFormat: LabelFormat | (string & {}) | null
  labelAvailable: boolean
  quotedCostCents: number | null
  costCents: number | null
  insurance: ShipmentInsurance | null
  failure: ShipmentFailure | null
  reconciliation: ShipmentReconciliation | null
  lastEvent: ShipmentLastEvent | null
  labelUrl: string | null
  insurancePolicyUrl: string | null
  events: ShipmentEvent[]
  purchasedAt: string | null
  createdAt: string | null
  /** Handoff 39 §6 (optional so older payloads and fixtures still read). */
  pickup?: ShipmentPickup | null
  refund?: ShipmentRefund | null
  cancellation?: ShipmentCancellation | null
  /** Last provider pull (poll or manual refresh), even without news (handoff 39 §6). */
  lastTrackedAt?: string | null
  /**
   * Handoff 37 §2.1.1: `LABEL_PENDING` while a bought Skydropx label is still being generated
   * (`PURCHASE_UNKNOWN` / `PURCHASING` only); `null` otherwise. Never in the `GET /sales` row.
   */
  pendingReason?: ShipmentPendingReason | null
}

/** `GET /sales` row → `order.shipment`: the newest shipment, `null` when none. */
export interface RowShipment {
  id: string
  status: ShipmentStatus | (string & {})
  provider: string | null
  carrier: string | null
  trackingNumber: string | null
  lastEvent: ShipmentLastEvent | null
  /** Handoff 39 §6 / L20. */
  lastTrackedAt?: string | null
}

export interface CartaPorteInput {
  satProductCode?: string
  satUnitCode?: string
  packageType?: string
}

export type InsuranceBeneficiary = 'sender' | 'recipient'

/** Provider data only (Envíos Perros); whether the order is insured comes from its selection. */
export interface PurchaseInsuranceInput {
  commodityId: number
  commodityDescription: string
  beneficiary: InsuranceBeneficiary
  condition?: 'new'
  nationality?: string
}

/** `POST /sales/:id/shipments` body (§2). */
export interface PurchaseLabelPayload {
  labelFormat: LabelFormat
  cartaPorte?: CartaPorteInput
  insurance?: PurchaseInsuranceInput
  /** Only after a confirmed `SHIPPING_COST_CHANGED`: exactly its `currentCostCents`. */
  acceptCostCents?: number | null
}

/** `201` bought, `202` uncertain (PURCHASE_UNKNOWN); same body. */
export interface PurchaseLabelResponse {
  httpStatus: 201 | 202
  shipment: Shipment
}

/** `POST /shipments/:id/cancel` body (handoff 39 §1): 3–200 characters. */
export interface CancelShipmentPayload {
  reason: string
}

/** `200` cancelled / `202` cancel requested (uncertain or in review); same body. */
export interface CancelShipmentResponse {
  httpStatus: 200 | 202
  shipment: Shipment
}

/** `POST /shipments/:id/pickup` body (handoff 39 §2); windows optional, `HH:MM`. */
export interface PickupRequestPayload {
  date: string
  windowFrom?: string
  windowTo?: string
}

/** `200` requested / `202` uncertain (`pickup.status: UNKNOWN`); same body. */
export interface PickupRequestResponse {
  httpStatus: 200 | 202
  shipment: Shipment
}

export type ReconcilePayload =
  | Record<string, never>
  | { resolution: 'purchased'; trackingNumber: string; reason: string }
  | { resolution: 'not_purchased'; reason: string }

/** `GET /shipping/insurance/commodities?q=` (handoff 35 §6). */
export interface InsuranceCommodity {
  id: number
  description: string
  category: string | null
}
