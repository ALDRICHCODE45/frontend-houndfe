/**
 * Shipping origin form (handoff §6): the address carriers pick up from. Field
 * rules mirror the DTO; backend errors land on their field in Spanish (S6).
 *
 * ODD pos-orders-shipping T2 (backend handoff 34 §3) adds six optional keys:
 * contact name and email, RFC and the Carta Porte defaults. The PUT keeps a
 * stored key when it is omitted and clears it with `null`, so the body only
 * carries the ones the user changed: an address-only save sends exactly the
 * body it sent before (Risk 3).
 */
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import {
  ORIGIN_EXTRA_FIELDS,
  type OriginExtraField,
  type ShippingOrigin,
  type ShippingOriginBody,
} from '../interfaces/shipping-settings.types'

/** The text fields of the origin form (every input is a plain string). */
export interface OriginTextDraft {
  addressLine1: string
  addressLine2: string
  neighborhood: string
  municipality: string
  state: string
  postalCode: string
  contactPhone: string
  contactName: string
  contactEmail: string
  rfc: string
  defaultSatProductCode: string
  defaultSatUnitCode: string
  defaultSkydropxPackageType: string
}

/**
 * Audit S3: the branch map pin travels with the draft as a pair; `null` both
 * means «no pin». It is optional and never blocks saving the address.
 */
export interface OriginDraft extends OriginTextDraft {
  latitude: number | null
  longitude: number | null
}

export type OriginField = keyof OriginTextDraft
/** `location` holds a server error on the map pin (latitude/longitude). */
export type OriginErrors = Partial<Record<OriginField | 'location', string>>

const POSTAL_CODE = /^\d{5}$/
const PHONE = /^\+?\d{10,15}$/
// Spaces, dashes, dots and parentheses people type in a phone; the rest stays.
const PHONE_SEPARATORS = /[\s\-().]/g
// Handoff 34 §3. The backend rejects lowercase; the form uppercases first.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RFC = /^[A-ZÑ&0-9]{12,13}$/
const SAT_PRODUCT_CODE = /^\d{8}$/
const SAT_UNIT_CODE = /^[A-Z0-9]{1,3}$/
const PACKAGE_TYPE = /^[A-Z0-9]{1,10}$/
const EMAIL_MAX = 254

const REQUIRED: Partial<Record<OriginField, string>> = {
  addressLine1: 'Escribe la calle y el número.',
  neighborhood: 'Escribe la colonia.',
  municipality: 'Escribe la alcaldía o el municipio.',
  state: 'Escribe el estado.',
}
const MAX: Partial<Record<OriginField, number>> = {
  addressLine1: 200,
  addressLine2: 200,
  neighborhood: 120,
  municipality: 120,
  state: 120,
  contactName: 120,
}
const POSTAL_CODE_ERROR = 'El código postal tiene 5 dígitos.'
const PHONE_ERROR = 'Escribe un teléfono de 10 a 15 dígitos; puede empezar con +.'
const EMAIL_ERROR = 'Escribe un correo válido, como ventas@tutienda.mx.'
const RFC_ERROR = 'El RFC tiene 12 o 13 letras y números.'
const SAT_PRODUCT_ERROR = 'La clave de producto SAT tiene 8 dígitos.'
const SAT_UNIT_ERROR = 'La clave de unidad SAT tiene de 1 a 3 letras o números, como H87.'
const PACKAGE_TYPE_ERROR = 'El tipo de empaque tiene de 1 a 10 letras o números, como 4G.'

/** Optional coded fields: blank is fine; a value must match after trim + uppercase. */
const CODED: ReadonlyArray<[OriginExtraField, RegExp, string]> = [
  ['rfc', RFC, RFC_ERROR],
  ['defaultSatProductCode', SAT_PRODUCT_CODE, SAT_PRODUCT_ERROR],
  ['defaultSatUnitCode', SAT_UNIT_CODE, SAT_UNIT_ERROR],
  ['defaultSkydropxPackageType', PACKAGE_TYPE, PACKAGE_TYPE_ERROR],
]
const UPPERCASE_FIELDS: ReadonlySet<OriginExtraField> = new Set(['rfc', 'defaultSatUnitCode', 'defaultSkydropxPackageType'])

const normalizePhone = (phone: string) => phone.replace(PHONE_SEPARATORS, '')

/** Trimmed, and uppercased where the backend only takes uppercase. */
function normalizeExtra(field: OriginExtraField, value: string): string {
  const trimmed = value.trim()
  return UPPERCASE_FIELDS.has(field) ? trimmed.toUpperCase() : trimmed
}

export function originToDraft(origin: ShippingOrigin | null): OriginDraft {
  return {
    addressLine1: origin?.addressLine1 ?? '',
    addressLine2: origin?.addressLine2 ?? '',
    neighborhood: origin?.neighborhood ?? '',
    municipality: origin?.municipality ?? '',
    state: origin?.state ?? '',
    postalCode: origin?.postalCode ?? '',
    contactPhone: origin?.contactPhone ?? '',
    contactName: origin?.contactName ?? '',
    contactEmail: origin?.contactEmail ?? '',
    rfc: origin?.rfc ?? '',
    defaultSatProductCode: origin?.defaultSatProductCode ?? '',
    defaultSatUnitCode: origin?.defaultSatUnitCode ?? '',
    defaultSkydropxPackageType: origin?.defaultSkydropxPackageType ?? '',
    ...originPin(origin),
  }
}

/** The saved pin as a pair: both finite numbers, or both null. */
function originPin(origin: ShippingOrigin | null): Pick<OriginDraft, 'latitude' | 'longitude'> {
  const lat = origin?.latitude
  const lng = origin?.longitude
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { latitude: lat, longitude: lng }
  }
  return { latitude: null, longitude: null }
}

function textError(field: OriginField, value: string): string | undefined {
  const trimmed = value.trim()
  if (!trimmed && REQUIRED[field]) return REQUIRED[field]
  const max = MAX[field]
  if (max && [...trimmed].length > max) return `Puede tener hasta ${max} caracteres.`
  return undefined
}

export function validateOriginDraft(draft: OriginDraft): OriginErrors {
  const errors: OriginErrors = {}
  for (const field of Object.keys(MAX) as OriginField[]) {
    const error = textError(field, draft[field])
    if (error) errors[field] = error
  }
  if (!POSTAL_CODE.test(draft.postalCode.trim())) errors.postalCode = POSTAL_CODE_ERROR
  if (!PHONE.test(normalizePhone(draft.contactPhone))) errors.contactPhone = PHONE_ERROR
  const email = draft.contactEmail.trim()
  if (email && (email.length > EMAIL_MAX || !EMAIL.test(email))) errors.contactEmail = EMAIL_ERROR
  for (const [field, pattern, message] of CODED) {
    const value = normalizeExtra(field, draft[field])
    if (value && !pattern.test(value)) errors[field] = message
  }
  return errors
}

/**
 * The PUT body. The address fields always go (the PUT replaces them); each of
 * the six optional keys goes only when it differs from `initial` (the loaded
 * origin, or a blank draft when creating): changed → trimmed value, cleared → null.
 */
export function draftToOriginBody(draft: OriginDraft, initial: OriginDraft = originToDraft(null)): ShippingOriginBody {
  const line2 = draft.addressLine2.trim()
  const body: ShippingOriginBody = {
    addressLine1: draft.addressLine1.trim(),
    addressLine2: line2 === '' ? null : line2,
    neighborhood: draft.neighborhood.trim(),
    municipality: draft.municipality.trim(),
    state: draft.state.trim(),
    postalCode: draft.postalCode.trim(),
    contactPhone: normalizePhone(draft.contactPhone),
  }
  for (const field of ORIGIN_EXTRA_FIELDS) {
    const next = normalizeExtra(field, draft[field])
    if (next === normalizeExtra(field, initial[field])) continue
    body[field] = next === '' ? null : next
  }
  // Audit S3: the pin goes only when it changed, always as a pair (moved → both numbers, removed → both null).
  const pin = draft.latitude !== null && draft.longitude !== null
    ? { latitude: draft.latitude, longitude: draft.longitude }
    : { latitude: null, longitude: null }
  if (pin.latitude !== initial.latitude || pin.longitude !== initial.longitude) {
    body.latitude = pin.latitude
    body.longitude = pin.longitude
  }
  return body
}

const LOCATION_ERROR = 'Revisa el pin del mapa: vuelve a ponerlo y guarda.'

const SERVER_MESSAGE: Record<OriginField, string> = {
  addressLine1: 'Revisa la calle y el número: de 1 a 200 caracteres.',
  addressLine2: 'Revisa el interior o la referencia: hasta 200 caracteres.',
  neighborhood: 'Revisa la colonia: de 1 a 120 caracteres.',
  municipality: 'Revisa la alcaldía o el municipio: de 1 a 120 caracteres.',
  state: 'Revisa el estado: de 1 a 120 caracteres.',
  postalCode: POSTAL_CODE_ERROR,
  contactPhone: PHONE_ERROR,
  contactName: 'Revisa el nombre de contacto: hasta 120 caracteres.',
  contactEmail: EMAIL_ERROR,
  rfc: RFC_ERROR,
  defaultSatProductCode: SAT_PRODUCT_ERROR,
  defaultSatUnitCode: SAT_UNIT_ERROR,
  defaultSkydropxPackageType: PACKAGE_TYPE_ERROR,
}

export function mapOriginError(err: unknown): { fields: OriginErrors; message: string | null } {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status === 400) {
    const fields: OriginErrors = {}
    for (const path of Object.keys(envelope.fieldErrors)) {
      const field = path.split('.')[0] as OriginField
      if (field in SERVER_MESSAGE) fields[field] = SERVER_MESSAGE[field]
      else if ((field as string) === 'latitude' || (field as string) === 'longitude') fields.location = LOCATION_ERROR
    }
    if (Object.keys(fields).length > 0) return { fields, message: null }
    return { fields, message: 'Revisa los datos del origen.' }
  }
  if (envelope.status === 403) return { fields: {}, message: 'No tienes permiso para cambiar el origen.' }
  return { fields: {}, message: 'No se pudo guardar el origen. Intenta de nuevo.' }
}
