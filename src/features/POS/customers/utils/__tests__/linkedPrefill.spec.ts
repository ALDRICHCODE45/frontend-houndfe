/**
 * linked-customers T2 (board 01 «¿Traer sus datos?», S7; handoff 76 §5.3): field by field, what
 * would come from the linked customer. Never overwrites what is here unless the person picks it:
 * an empty field here is «Se agrega», a different value asks «Dejar / Usar», an equal one is not
 * offered, a hidden phone says so. Money never appears (the prefill does not carry it).
 */
import { describe, expect, it } from 'vitest'
import {
  addressAlreadyHere,
  buildPrefillRows,
  prefillAddressPayload,
  prefillPatch,
  prefillPetPayload,
} from '../linkedPrefill'
import type { CustomerDetail } from '../../interfaces/customer.types'
import type { CustomerPrefill, PrefillAddress } from '../../interfaces/customer-links.types'

const here = (over: Partial<CustomerDetail> = {}): CustomerDetail =>
  ({
    id: 'c-1', firstName: 'Roberto', lastName: 'Pérez', fullName: 'Roberto Pérez', phoneCountryCode: '52', phone: '5512345678',
    email: 'roberto.perez@gmail.com', globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '', updatedAt: '', businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null,
    billingStreet: null, billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null,
    billingNeighborhood: null, billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    ...over,
  }) as CustomerDetail

const address: PrefillAddress = {
  id: 'a-n', street: 'Av. Universidad', exteriorNumber: '1450', interiorNumber: '3', zipCode: '03310', neighborhood: 'Santa Cruz Atoyac',
  municipality: 'Benito Juárez', city: 'CDMX', state: 'CDMX', visualReferences: null, carrierPhone: null, label: null, latitude: 19.37, longitude: -99.16,
}

const prefill: CustomerPrefill = {
  fields: {
    firstName: { kind: 'value', value: 'Roberto' },
    lastName: { kind: 'value', value: 'Pérez Gómez' },
    phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '55 1234 5678' } },
    email: { kind: 'value', value: 'rperez.gomez@hotmail.com' },
    rfc: { kind: 'value', value: 'PEGR850312AB1' },
    fiscalRegime: { kind: 'value', value: '612' },
    comments: { kind: 'value', value: 'Prefiere croqueta sin granos.' },
    businessName: { kind: 'value', value: null },
    preferredPaymentMethod: { kind: 'value', value: 'CASH' },
    billingAddress: {
      kind: 'value',
      value: { billingStreet: 'Calz. de Tlalpan', billingExteriorNumber: '2135', billingInteriorNumber: null, billingZipCode: '04420', billingNeighborhood: null, billingMunicipality: null, billingCity: 'CDMX', billingState: null },
    },
  },
  addresses: [address],
  pets: [{ id: 'p-1', name: 'Luna', species: 'DOG', speciesOther: null, breed: 'Labrador', size: 'LARGE', birthDate: '2021-03-01', birthDatePrecision: 'MONTH', allergies: null, notes: 'Muerde' }],
}

describe('buildPrefillRows', () => {
  it('offers empty fields as additions and different ones as a choice; equal and empty ones are skipped', () => {
    const rows = buildPrefillRows(prefill, here())
    expect(rows.map((row) => [row.kind, row.key])).toEqual([
      ['conflict', 'lastName'],
      ['conflict', 'email'],
      ['add', 'rfc'],
      ['add', 'fiscalRegime'],
      ['add', 'billingAddress'],
      ['add', 'comments'],
    ])
    const lastName = rows.find((row) => row.key === 'lastName')!
    expect(lastName).toMatchObject({ label: 'Apellido', here: 'Pérez', there: 'Pérez Gómez' })
  })

  it('a phone it cannot read is said, never guessed', () => {
    const rows = buildPrefillRows({ ...prefill, fields: { phone: { kind: 'redacted' } } }, here({ phone: null, phoneCountryCode: null }))
    expect(rows).toEqual([{ kind: 'redacted', key: 'phone', label: 'Teléfono' }])
  })
})

describe('payloads', () => {
  it('patches only the chosen fields, phone and billing as whole blocks', () => {
    expect(
      prefillPatch([
        { key: 'lastName', value: 'Pérez Gómez' },
        { key: 'phone', value: { phoneCountryCode: '52', phone: '5512345678' } },
        { key: 'billingAddress', value: { billingStreet: 'Calz. de Tlalpan', billingCity: 'CDMX' } },
      ]),
    ).toEqual({
      lastName: 'Pérez Gómez',
      phoneCountryCode: '52',
      phone: '5512345678',
      billingStreet: 'Calz. de Tlalpan',
      billingExteriorNumber: null,
      billingInteriorNumber: null,
      billingZipCode: null,
      billingNeighborhood: null,
      billingMunicipality: null,
      billingCity: 'CDMX',
      billingState: null,
    })
  })

  it('an address becomes a new one here, with its pin only when both coordinates exist', () => {
    expect(prefillAddressPayload(address)).toEqual({
      street: 'Av. Universidad', exteriorNumber: '1450', interiorNumber: '3', zipCode: '03310', neighborhood: 'Santa Cruz Atoyac',
      municipality: 'Benito Juárez', city: 'CDMX', state: 'CDMX', latitude: 19.37, longitude: -99.16,
    })
    expect(prefillAddressPayload({ ...address, latitude: null, visualReferences: 'Portón negro' })).not.toHaveProperty('latitude')
    expect(prefillAddressPayload({ ...address, visualReferences: 'Portón negro' }).visualReferences).toBe('Portón negro')
  })

  it('knows an address that is already here', () => {
    const existing = { ...address, id: 'a-1', customerId: 'c-1', street: ' av. universidad ', createdAt: '', updatedAt: '' }
    expect(addressAlreadyHere(address, [existing])).toBe(true)
    expect(addressAlreadyHere({ ...address, exteriorNumber: '9' }, [existing])).toBe(false)
  })

  it('a pet keeps what describes it', () => {
    expect(prefillPetPayload(prefill.pets[0]!)).toEqual({
      name: 'Luna', species: 'DOG', breed: 'Labrador', size: 'LARGE', birthDate: '2021-03-01', birthDatePrecision: 'MONTH', notes: 'Muerde',
    })
  })
})
