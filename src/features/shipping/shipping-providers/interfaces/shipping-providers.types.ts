/**
 * Shapes of the shipping-provider routes (backend handoff 34 §1–§2, contract
 * §10.1–§10.2). Credentials live only in the server .env (S5): these reads
 * never carry or edit them.
 */

export type ShippingProviderCode = 'SKYDROPX' | 'ENVIOS_PERROS'

export type ShippingProviderStatus = 'connected' | 'not_configured'

/** `custom` = any other host; the backend guards treat it as production. */
export type ShippingProviderEnvironment = 'staging' | 'production' | 'custom'

export interface ShippingProviderCapabilities {
  quote: boolean
  label: boolean
  track: boolean
  cancel: boolean
  pickup: boolean
  insurance: boolean
  webhooks: boolean
}

/**
 * Label formats per provider (handoff 37 §3, slice 4). `reprint: "any"` (Envíos Perros) downloads a
 * bought label in either format; `"purchased_only"` (Skydropx) only in the format it was bought in.
 */
export interface ShippingProviderLabelFormats {
  purchase: Array<'thermal_4x6' | 'letter' | (string & {})>
  reprint: 'any' | 'purchased_only' | (string & {})
}

export interface ShippingProviderBalance {
  amountCents: number
  currency: string
}

export interface ShippingProviderInfo {
  /** Typed as string so a provider added later still renders. */
  provider: ShippingProviderCode | (string & {})
  status: ShippingProviderStatus
  environment: ShippingProviderEnvironment | null
  capabilities: ShippingProviderCapabilities
  /** Slice 4; absent on older payloads. */
  labelFormats?: ShippingProviderLabelFormats | null
  webhookConfigured: boolean
  /** Only with `withBalance=true`; `null` without it, on failure or when the provider does not report it. */
  balance: ShippingProviderBalance | null
  /** `PROVIDER_TIMEOUT`, `PROVIDER_AUTH_FAILED`, `PROVIDER_ERROR`, `PRODUCTION_BLOCKED_IN_NON_PRODUCTION`, … */
  balanceError: string | null
}

/** `ORIGIN_CONTACT_EMAIL_MISSING`, `PRODUCTION_PROVIDER_IN_NON_PRODUCTION`, … */
export type ShippingProvidersWarning = string

export interface ShippingProvidersResponse {
  providers: ShippingProviderInfo[]
  /** Absent on older payloads (contract §10.1 example); read as `[]`. */
  warnings?: ShippingProvidersWarning[]
}

/** `GET /shipping/locations?zipCode=` — colonias spelled as Envíos Perros (Sepomex) needs them. */
export interface ShippingLocations {
  zipCode: string
  state: string
  municipality: string
  /** `[]` for an unknown zip code (200). */
  neighborhoods: string[]
  source: string
}

/** `GET /shipping/insurance/commodities?q=` (handoff 35 §6): Envíos Perros insurance catalog. */
export interface InsuranceCommoditiesResponse {
  commodities: Array<{ id: number; description: string; category?: string | null }>
  source: string
}

// ─── Carta Porte catalogs (handoff 37 §10, `read:Shipment`) ─────────────────────────

/** SAT c_ClaveProdServCP → `cartaPorte.satProductCode` / `defaultSatProductCode` (8 digits). */
export interface CartaPorteProductCode {
  code: string
  description: string
}

/** Skydropx packaging → `cartaPorte.packageType` / `defaultSkydropxPackageType`. */
export interface CartaPortePackaging {
  code: string
  name: string
}

/** SAT c_ClaveUnidad → `cartaPorte.satUnitCode` / `defaultSatUnitCode` (Envíos Perros, optional). */
export interface CartaPorteUnitCode {
  code: string
  name: string
}

export interface CartaPorteCatalogResponse<T> {
  items: T[]
  /** `SKYDROPX` (product codes, packagings) or `SAT` (unit codes). */
  source: string
}
