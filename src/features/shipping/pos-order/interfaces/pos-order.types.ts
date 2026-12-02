/**
 * «Pasar a pedido» wire shapes (backend handoff 35, slice 2; contract §2, §10.5,
 * §10.6, §10.8, §11.1, §11.3). Every route works on a sale DRAFT. Responses are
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
  /** NO_RATES only. */
  details?: { rejections?: NoRatesRejection[] | null } | null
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

export type SelectionPayload =
  | { quoteId: string; optionId: string; insurance?: InsuranceChoice | null }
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
