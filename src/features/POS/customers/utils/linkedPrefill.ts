/**
 * linked-customers T2 (board 01 «¿Traer sus datos de Sucursal Norte?», S7; handoff 76 §5.3): the
 * field-by-field preview of what can come from the linked customer, and the writes it turns into.
 * Nothing here is overwritten unless the person picks it: an empty field is «Se agrega», a
 * different value asks «Dejar / Usar» (keep by default), an equal one is not offered. The prefill
 * never carries money, trust or sales, and `preferredPaymentMethod` has no PATCH field, so it is
 * never offered.
 */
import type { CreatePetPayload } from '../pets/pet.types'
import type { CreateCustomerAddressPayload, CustomerAddress, CustomerDetail, UpdateCustomerPayload } from '../interfaces/customer.types'
import type { CustomerPrefill, LinkedCustomerField, PrefillAddress, PrefillPet } from '../interfaces/customer-links.types'
import { differingValueText, LINKED_FIELD_LABELS, type LinkedValueContext } from './linkedCustomers'

const BILLING_PARTS = [
  'billingStreet',
  'billingExteriorNumber',
  'billingInteriorNumber',
  'billingZipCode',
  'billingNeighborhood',
  'billingMunicipality',
  'billingCity',
  'billingState',
] as const

/** The keys offered, in the form's order. */
const OFFERED: readonly LinkedCustomerField[] = [
  'firstName',
  'lastName',
  'phone',
  'email',
  'businessName',
  'rfc',
  'fiscalRegime',
  'fiscalZipCode',
  'billingAddress',
  'comments',
  'globalPriceListId',
]

export type PrefillRow =
  | { kind: 'add'; key: LinkedCustomerField; label: string; there: string; value: unknown }
  | { kind: 'conflict'; key: LinkedCustomerField; label: string; here: string; there: string; value: unknown }
  | { kind: 'redacted'; key: LinkedCustomerField; label: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** The customer here in the §6.1 snapshot shape. */
function hereValue(customer: CustomerDetail, key: LinkedCustomerField): unknown {
  if (key === 'phone') return { phoneCountryCode: customer.phoneCountryCode, phone: customer.phone }
  if (key === 'billingAddress') return Object.fromEntries(BILLING_PARTS.map((part) => [part, customer[part]]))
  if (key === 'preferredPaymentMethod') return null
  return customer[key]
}

/** Comparable form: blank = empty, email lower case, RFC upper case, phone digits (as the backend). */
function comparable(key: LinkedCustomerField, value: unknown): string {
  if (key === 'phone') {
    if (!isRecord(value)) return ''
    const digits = (part: unknown) => (typeof part === 'string' ? part.replace(/\D/g, '') : '')
    const number = digits(value.phone)
    return number ? `${digits(value.phoneCountryCode)}|${number}` : ''
  }
  if (key === 'billingAddress') {
    if (!isRecord(value)) return ''
    const parts = BILLING_PARTS.map((part) => clean(value[part]).toLowerCase())
    return parts.some(Boolean) ? parts.join('|') : ''
  }
  const text = clean(value)
  if (key === 'email') return text.toLowerCase()
  if (key === 'rfc') return text.toUpperCase()
  return text
}

export function buildPrefillRows(prefill: CustomerPrefill, customer: CustomerDetail, context: LinkedValueContext = {}): PrefillRow[] {
  const rows: PrefillRow[] = []
  for (const key of OFFERED) {
    const field = prefill.fields[key]
    if (!field) continue
    const label = LINKED_FIELD_LABELS[key]
    if (field.kind === 'redacted') {
      rows.push({ kind: 'redacted', key, label })
      continue
    }
    const there = comparable(key, field.value)
    if (!there) continue
    const here = comparable(key, hereValue(customer, key))
    if (here === there) continue
    const thereText = differingValueText(key, field.value, context)
    if (!here) rows.push({ kind: 'add', key, label, there: thereText, value: field.value })
    else rows.push({ kind: 'conflict', key, label, here: differingValueText(key, hereValue(customer, key), context), there: thereText, value: field.value })
  }
  return rows
}

/** The PATCH body of the chosen values: phone and billing address go as whole blocks. */
export function prefillPatch(chosen: ReadonlyArray<{ key: LinkedCustomerField; value: unknown }>): UpdateCustomerPayload {
  const patch: Record<string, string | null> = {}
  for (const { key, value } of chosen) {
    if (key === 'phone') {
      const phone = isRecord(value) ? value : {}
      patch.phoneCountryCode = clean(phone.phoneCountryCode) || null
      patch.phone = clean(phone.phone) || null
    } else if (key === 'billingAddress') {
      const billing = isRecord(value) ? value : {}
      for (const part of BILLING_PARTS) patch[part] = clean(billing[part]) || null
    } else if (key !== 'preferredPaymentMethod') {
      patch[key] = clean(value) || null
    }
  }
  return patch as UpdateCustomerPayload
}

/** A new address here with the same data (and its pin only when both coordinates exist). */
export function prefillAddressPayload(address: PrefillAddress): CreateCustomerAddressPayload {
  const payload: CreateCustomerAddressPayload = { street: address.street }
  const optional = ['exteriorNumber', 'interiorNumber', 'zipCode', 'neighborhood', 'municipality', 'city', 'state'] as const
  for (const key of optional) {
    const value = clean(address[key])
    if (value) payload[key] = value
  }
  if (typeof address.latitude === 'number' && typeof address.longitude === 'number') {
    payload.latitude = address.latitude
    payload.longitude = address.longitude
  }
  for (const key of ['visualReferences', 'carrierPhone', 'label'] as const) {
    const value = clean(address[key])
    if (value) payload[key] = value
  }
  return payload
}

const ADDRESS_KEYS = ['street', 'exteriorNumber', 'interiorNumber', 'zipCode', 'neighborhood', 'municipality', 'city', 'state'] as const

/** «Ya existe» = the same texts, ignoring case and extra spaces (handoff 76 §6.1 `addAddress`). */
export function addressAlreadyHere(address: PrefillAddress, existing: readonly CustomerAddress[]): boolean {
  const key = (value: Partial<Record<(typeof ADDRESS_KEYS)[number], string | null>>) =>
    ADDRESS_KEYS.map((part) => clean(value[part]).replace(/\s+/g, ' ').toLowerCase()).join('|')
  const wanted = key(address)
  return existing.some((item) => key(item) === wanted)
}

/** A new pet here with what describes it. */
export function prefillPetPayload(pet: PrefillPet): CreatePetPayload {
  const payload: CreatePetPayload = { name: pet.name, species: pet.species }
  if (pet.species === 'OTHER' && clean(pet.speciesOther)) payload.speciesOther = clean(pet.speciesOther)
  if (clean(pet.breed)) payload.breed = clean(pet.breed)
  if (pet.size) payload.size = pet.size
  if (pet.birthDate && pet.birthDatePrecision) {
    payload.birthDate = pet.birthDate
    payload.birthDatePrecision = pet.birthDatePrecision
  }
  if (clean(pet.allergies)) payload.allergies = clean(pet.allergies)
  if (clean(pet.notes)) payload.notes = clean(pet.notes)
  return payload
}
