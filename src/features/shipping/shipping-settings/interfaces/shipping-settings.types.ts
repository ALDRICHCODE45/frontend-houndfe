/**
 * Shapes of the Envíos settings routes (shipping handoff §5–§7). Wire units:
 * sizes in cm (one decimal), weights in grams. The screens type kg (S4).
 */

export interface ShippingBox {
  id: string
  name: string
  innerLengthCm: number
  innerWidthCm: number
  innerHeightCm: number
  /** The empty box's own weight. */
  weightG: number
  /** The most content it carries, box weight not included. */
  maxContentWeightG: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface ShippingBoxBody {
  name: string
  innerLengthCm: number
  innerWidthCm: number
  innerHeightCm: number
  weightG: number
  maxContentWeightG: number
  isActive?: boolean
}

/** PATCH takes any subset; never `null` for a field. */
export type ShippingBoxPatch = Partial<ShippingBoxBody>

export interface ShippingOriginBody {
  addressLine1: string
  addressLine2: string | null
  neighborhood: string
  municipality: string
  state: string
  postalCode: string
  contactPhone: string
  /*
   * ODD pos-orders-shipping T2 (backend handoff 34 §3): contact, RFC and Carta
   * Porte defaults. All optional in the PUT: an omitted key keeps the stored
   * value, `null` (or blank) clears it.
   */
  contactName?: string | null
  /** Sender email on labels and the recipient fallback when the customer has none (owner Q3). */
  contactEmail?: string | null
  rfc?: string | null
  defaultSatProductCode?: string | null
  defaultSatUnitCode?: string | null
  defaultSkydropxPackageType?: string | null
  /*
   * Audit S3 (handoff 10 §shipping-origin): the branch map pin, always as a
   * pair (latitude −90…90, longitude −180…180). Both omitted keep the stored
   * pin; both `null` clear it. The GET returns `null` until a pin is set.
   */
  latitude?: number | null
  longitude?: number | null
}

/** The six keys added by slice 1; the GET returns them as `null` when unset. */
export const ORIGIN_EXTRA_FIELDS = [
  'contactName',
  'contactEmail',
  'rfc',
  'defaultSatProductCode',
  'defaultSatUnitCode',
  'defaultSkydropxPackageType',
] as const

export type OriginExtraField = (typeof ORIGIN_EXTRA_FIELDS)[number]

export interface ShippingOrigin extends ShippingOriginBody {
  updatedAt: string
}

export interface ShippingOriginResponse {
  configured: boolean
  origin: ShippingOrigin | null
}

export const WEEKDAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const

export type Weekday = (typeof WEEKDAYS)[number]

export interface OpeningRange {
  open: string
  close: string
}

export interface OpeningDay {
  day: Weekday
  ranges: OpeningRange[]
}

export interface OpeningHoursBody {
  timeZone: string
  days: OpeningDay[]
}

export interface OpeningHours extends OpeningHoursBody {
  updatedAt: string
}

export interface OpeningHoursResponse {
  configured: boolean
  openingHours: OpeningHours | null
}
