/**
 * «Pasar a pedido» wire shapes (backend handoff 35, slice 2; handoff 36, slice 3;
 * contract §2, §3, §10.5, §10.6, §10.8, §11.1, §11.3). Every route works on a sale DRAFT. Responses are
 * read as the backend sends them; unknown provider / reason codes stay strings
 * so a value added later still renders.
 */

export type DeliveryMethod = 'CARRIER' | 'OWN_ROUTE' | 'STORE_PICKUP'

export type ZoneStatus = 'FREE' | 'SURCHARGE' | 'CARRIER_ONLY' | 'DENIED' | 'PENDING'

export type ShippingProviderCode = 'SKYDROPX' | 'ENVIOS_PERROS'

export interface OrderDestination {
  zipCode: string | null
  state: string | null
  municipality: string | null
  neighborhood: string | null
}

/** `PUT /sales/:id/fulfillment` body. `pickupBy` (YYYY-MM-DD) only with STORE_PICKUP. */
export interface SetFulfillmentPayload {
  method: DeliveryMethod
  shippingAddressId?: string
  pickupBy?: string
}

export interface FulfillmentResponse {
  saleId: string
  deliveryMethod: DeliveryMethod
  fulfillmentMode: 'DELIVERY' | 'PICKUP'
  pickupBy: string | null
  shippingAddressId: string | null
  destination: OrderDestination | null
  /** `null` for STORE_PICKUP. */
  zoneStatus: ZoneStatus | (string & {}) | null
  allowedMethods: DeliveryMethod[]
  shipping: unknown
}

export interface PackageDimensions {
  lengthCm: number
  widthCm: number
  heightCm: number
  weightGrams: number
}

/** `POST /sales/:id/shipping-quotes` body; all optional. The override needs `update:ShippingCharge` and a reason. */
export interface QuoteRequest {
  declaredValueCents?: number
  packageOverride?: PackageDimensions
  packageOverrideReason?: string
}

export interface QuotePackage extends PackageDimensions {
  source: 'BOX' | 'OVERRIDE'
  boxId: string | null
  boxName: string | null
}

export interface OwnRouteQuote {
  costCents: number
  creditCents: number
  customerChargeCents: number
}

export interface PickupWindow {
  from: string
  to: string
}

/** §10.6: pickup info per option; dates and windows may be `null` (Skydropx until confirmed). */
export interface OptionPickup {
  available: boolean
  requiredAtPurchase: boolean
  earliestDate?: string | null
  latestDate?: string | null
  weekdaysOnly?: boolean | null
  windows?: PickupWindow[] | null
}

export interface QuoteOption {
  optionId: string
  provider: ShippingProviderCode | (string & {})
  carrier: string
  service: string
  etaDays: number | null
  costCents: number
  /** Price for the quote's declared value; `null` without one, outside 20–300000 MXN, or Skydropx (for now). */
  insuranceCostCents: number | null
  creditCents: number
  /** Excludes insurance. */
  customerChargeCents: number
  pickup: OptionPickup
  recommended: boolean
}

export type UnavailableReason =
  | 'PROVIDER_NOT_CONNECTED'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_ERROR'
  | 'NEIGHBORHOOD_NOT_RECOGNIZED'
  | 'PRODUCTION_BLOCKED_IN_NON_PRODUCTION'
  /** The provider answered but returned no rates; `details.rejections` carries why (provider text, Spanish). */
  | 'NO_RATES'

/** One service the provider rejected (NO_RATES): `message` is the provider's text verbatim. */
export interface NoRatesRejection {
  service: string
  message: string
}

export interface UnavailableProvider {
  provider: ShippingProviderCode | (string & {})
  reason: UnavailableReason | (string & {})
  /** NEIGHBORHOOD_NOT_RECOGNIZED only. */
  neighborhood?: string | null
  suggestions?: string[] | null
  /**
   * NO_RATES: `rejections`. PROVIDER_ERROR (EP audit): `{ status, message }` with the provider's
   * own text verbatim when it sent one.
   */
  details?: { rejections?: NoRatesRejection[] | null; status?: number | null; message?: string | null } | null
}

export interface ShippingQuote {
  quoteId: string
  expiresAt: string
  zoneStatus: ZoneStatus | (string & {}) | null
  package: QuotePackage
  /** FREE / SURCHARGE zones only. */
  ownRoute: OwnRouteQuote | null
  options: QuoteOption[]
  unavailableProviders: UnavailableProvider[]
}

export interface InsuranceChoice {
  enabled: boolean
  chargeToCustomer: boolean
}

/**
 * `reason` (3–200 chars) is required only on a CONFIRMED carrier order without an active label
 * (handoff 37 §2.6, audited as OPTION_CHANGE; the charge never changes); drafts ignore it.
 */
export type SelectionPayload =
  | { quoteId: string; optionId: string; insurance?: InsuranceChoice | null; reason?: string }
  | { quoteId: string; ownRoute: true }

export interface ChargeAdjustment {
  previousCents: number
  newCents: number
  computedCents: number
  reason: string
  userId: string
}

export interface SelectionResponse {
  saleId: string
  quoteId: string
  deliveryMethod: DeliveryMethod
  selectedOptionId: string | null
  insurance: (InsuranceChoice & { costCents: number | null }) | null
  merchandiseTotalCents: number
  shippingChargeComputedCents: number
  shippingChargeCents: number
  totalCents: number
  /** `PUT /sales/:id/shipping-charge` only. */
  adjustment?: ChargeAdjustment
}

export interface AdjustChargePayload {
  chargeCents: number
  reason: string
}

/** One line of `PACKAGING_DATA_MISSING.details.items`. */
export interface PackagingMissingItem {
  productId: string
  variantId: string | null
  name: string
  missing: Array<'weight' | 'length' | 'width' | 'height' | (string & {})>
}

// ── Slice 3 (handoff 36 §1, §3, §5): order charge and the draft `order` block ──

/** Owner Q3: who the carrier notifies; the label carries the store email when the customer has none. */
export interface OrderContact {
  customerEmail: string | null
  usesStoreEmail: boolean
  /** `ShippingOrigin.contactEmail` is set; without it (and `usesStoreEmail`) the label purchase fails in slice 4. */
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

export interface PickupLocationHours {
  timeZone?: string | null
  days?: Array<{ day: string; label: string; closed: boolean; ranges: Array<{ open: string; close: string }> }> | null
  summary?: string | null
}

/** STORE_PICKUP only: the bot's `pickupLocation` (branchName → `name`, openingHours → `hours`). */
export interface PickupLocation {
  name: string | null
  address: PickupLocationAddress | null
  hours: PickupLocationHours | null
  location: unknown
}

export interface OrderShippingAdjustment {
  /** `OPTION_CHANGE`: re-selection on a charged order (handoff 37 §2.6), charge unchanged. */
  kind: 'CHARGE' | 'PACKAGE_OVERRIDE' | 'OPTION_CHANGE' | (string & {})
  previousCents: number | null
  newCents: number | null
  reason: string
  userId: string
  userName: string | null
  createdAt: string
}

/**
 * The current selection of an order (`null` without one; always for STORE_PICKUP).
 * `quoteId` is the quote RECORD id, not the `shq_…` token (never stored). Own
 * route: `selectedOptionId: "own_route"` and provider/carrier/service/etaDays null.
 */
export interface OrderShipping {
  quoteId: string
  quoteExpiresAt: string
  selectedOptionId: string
  provider: ShippingProviderCode | (string & {}) | null
  carrier: string | null
  service: string | null
  etaDays: number | null
  costCents: number
  creditCents: number
  insuranceCostCents: number | null
  /** `true` / `false` when insurance was selected, else `null`. */
  insuranceChargedToCustomer: boolean | null
  computedChargeCents: number
  chargeCents: number
  adjustments: OrderShippingAdjustment[]
}

export const OWN_ROUTE_OPTION_ID = 'own_route'

/** `order` of a draft read / mutation response (handoff 36 §5); `null` for a counter draft. */
export interface SaleOrderBlock {
  deliveryMethod: DeliveryMethod
  pickupBy: string | null
  shippingAddressId: string | null
  contact: OrderContact | null
  pickupLocation: PickupLocation | null
  shipping: OrderShipping | null
  shipments: unknown[]
  actions: string[]
}

/** Extra fields of `POST /sales/drafts/:id/charge` 201 on orders only (a counter sale keeps its shape). */
export interface OrderChargeResponseFields {
  shippingChargeCents?: number
  deliveryMethod?: DeliveryMethod
  fulfillmentMode?: 'DELIVERY' | 'PICKUP'
  deliveryStatus?: string
}
