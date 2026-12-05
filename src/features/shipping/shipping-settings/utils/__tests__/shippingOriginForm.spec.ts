import { describe, expect, it } from 'vitest'
import {
  draftToOriginBody,
  mapOriginError,
  originToDraft,
  validateOriginDraft,
} from '../shippingOriginForm'

const origin = {
  addressLine1: 'Av. Insurgentes Sur 1458',
  addressLine2: 'Local 3, planta baja',
  neighborhood: 'Del Valle Centro',
  municipality: 'Benito Juárez',
  state: 'Ciudad de México',
  postalCode: '03100',
  contactPhone: '5555432100',
  updatedAt: 'x',
}

describe('shippingOriginForm — draft and body (handoff §6)', () => {
  it('an unconfigured origin starts blank', () => {
    expect(originToDraft(null)).toEqual({
      addressLine1: '',
      addressLine2: '',
      neighborhood: '',
      municipality: '',
      state: '',
      postalCode: '',
      contactPhone: '',
      contactName: '',
      contactEmail: '',
      rfc: '',
      defaultSatProductCode: '',
      defaultSatUnitCode: '',
      defaultSkydropxPackageType: '',
      latitude: null,
      longitude: null,
    })
  })

  it('trims, sends a blank addressLine2 as null and drops spaces from the phone', () => {
    const draft = { ...originToDraft(origin), addressLine1: ' Av. Juárez 123 ', addressLine2: '  ', contactPhone: '55 1234-5678' }
    expect(draftToOriginBody(draft)).toEqual({
      addressLine1: 'Av. Juárez 123',
      addressLine2: null,
      neighborhood: 'Del Valle Centro',
      municipality: 'Benito Juárez',
      state: 'Ciudad de México',
      postalCode: '03100',
      contactPhone: '5512345678',
    })
  })
})

// Audit S3 (branch pin): latitude/longitude go as a pair; omitted keeps the pin, both null clears it.
describe('shippingOriginForm — map pin (S3)', () => {
  const pinned = { ...origin, latitude: 19.374212, longitude: -99.177801 }

  it('the draft carries the saved pin, or null when there is none', () => {
    expect(originToDraft(pinned)).toMatchObject({ latitude: 19.374212, longitude: -99.177801 })
    expect(originToDraft(origin)).toMatchObject({ latitude: null, longitude: null })
  })

  it('an untouched pin is omitted so the backend keeps it', () => {
    const initial = originToDraft(pinned)
    const body = draftToOriginBody({ ...initial, state: 'CDMX' }, initial)
    expect(body).not.toHaveProperty('latitude')
    expect(body).not.toHaveProperty('longitude')
  })

  it('a new or moved pin sends both coordinates', () => {
    const initial = originToDraft(origin)
    expect(draftToOriginBody({ ...initial, latitude: 19.43, longitude: -99.13 }, initial)).toMatchObject({
      latitude: 19.43,
      longitude: -99.13,
    })
  })

  it('a removed pin sends both as null', () => {
    const initial = originToDraft(pinned)
    expect(draftToOriginBody({ ...initial, latitude: null, longitude: null }, initial)).toMatchObject({
      latitude: null,
      longitude: null,
    })
  })

  it('a backend 400 on latitude or longitude lands on the location field in Spanish', () => {
    const err = {
      response: {
        status: 400,
        data: { statusCode: 400, message: [{ property: 'latitude', children: [], constraints: { max: 'latitude must not be greater than 90' } }] },
      },
    }
    expect(mapOriginError(err).fields.location).toBe('Revisa el pin del mapa: vuelve a ponerlo y guarda.')
  })
})

describe('shippingOriginForm — validation', () => {
  it('requires every field but addressLine2', () => {
    expect(validateOriginDraft(originToDraft(null))).toEqual({
      addressLine1: 'Escribe la calle y el número.',
      neighborhood: 'Escribe la colonia.',
      municipality: 'Escribe la alcaldía o el municipio.',
      state: 'Escribe el estado.',
      postalCode: 'El código postal tiene 5 dígitos.',
      contactPhone: 'Escribe un teléfono de 10 a 15 dígitos; puede empezar con +.',
    })
  })

  it('postalCode is exactly 5 digits and the phone matches ^\\+?\\d{10,15}$', () => {
    const valid = originToDraft(origin)
    expect(validateOriginDraft(valid)).toEqual({})
    expect(validateOriginDraft({ ...valid, contactPhone: '+525512345678' })).toEqual({})
    expect(validateOriginDraft({ ...valid, postalCode: '6000' }).postalCode).toBeDefined()
    expect(validateOriginDraft({ ...valid, postalCode: '06A00' }).postalCode).toBeDefined()
    expect(validateOriginDraft({ ...valid, contactPhone: '12345' }).contactPhone).toBeDefined()
    expect(validateOriginDraft({ ...valid, contactPhone: '+52+5512345678' }).contactPhone).toBeDefined()
  })

  it('caps the lengths at 200 and 120', () => {
    const valid = originToDraft(origin)
    expect(validateOriginDraft({ ...valid, addressLine2: 'x'.repeat(201), state: 'x'.repeat(121) })).toEqual({
      addressLine2: 'Puede tener hasta 200 caracteres.',
      state: 'Puede tener hasta 120 caracteres.',
    })
  })
})

describe('shippingOriginForm — error mapping (S6)', () => {
  it('maps 400 constraints to their fields in Spanish', () => {
    const err = {
      response: {
        status: 400,
        data: {
          statusCode: 400,
          error: 'Bad Request',
          message: [{ property: 'postalCode', children: [], constraints: { matches: 'postalCode must be five digits' } }],
        },
      },
    }
    expect(mapOriginError(err)).toEqual({ fields: { postalCode: 'El código postal tiene 5 dígitos.' }, message: null })
  })

  it('other failures read as a Spanish sentence', () => {
    expect(mapOriginError({ response: { status: 403, data: { error: 'INSUFFICIENT_PERMISSIONS', message: 'Insufficient permissions' } } }).message)
      .toBe('No tienes permiso para cambiar el origen.')
    expect(mapOriginError(new Error('boom')).message).toBe('No se pudo guardar el origen. Intenta de nuevo.')
  })
})

// ODD pos-orders-shipping T2 (S9, S10; handoff 34 §3): contact, RFC and Carta Porte defaults.
const extended = {
  ...origin,
  contactName: 'Óscar Méndez',
  contactEmail: 'ventas@tutienda.mx',
  rfc: 'HMA190312KZ4',
  defaultSatProductCode: '10121800',
  defaultSatUnitCode: 'H87',
  defaultSkydropxPackageType: '4G',
}

describe('shippingOriginForm — contact and Carta Porte fields (handoff 34 §3)', () => {
  it('reads the six new keys into the draft; null and absent read as blank', () => {
    expect(originToDraft(extended)).toMatchObject({
      contactName: 'Óscar Méndez',
      contactEmail: 'ventas@tutienda.mx',
      rfc: 'HMA190312KZ4',
      defaultSatProductCode: '10121800',
      defaultSatUnitCode: 'H87',
      defaultSkydropxPackageType: '4G',
    })
    expect(originToDraft({ ...extended, rfc: null, contactEmail: null })).toMatchObject({ rfc: '', contactEmail: '' })
    expect(originToDraft(origin)).toMatchObject({ contactName: '', defaultSkydropxPackageType: '' })
  })

  it('omits unchanged new keys so the backend keeps them (an address-only save sends the old body)', () => {
    const initial = originToDraft(extended)
    expect(draftToOriginBody({ ...initial, state: 'CDMX' }, initial)).toEqual({
      addressLine1: 'Av. Insurgentes Sur 1458',
      addressLine2: 'Local 3, planta baja',
      neighborhood: 'Del Valle Centro',
      municipality: 'Benito Juárez',
      state: 'CDMX',
      postalCode: '03100',
      contactPhone: '5555432100',
    })
  })

  it('sends changed keys trimmed and uppercased where the backend wants uppercase; blank clears with null', () => {
    const initial = originToDraft(extended)
    const body = draftToOriginBody({
      ...initial,
      contactName: '  Ana López ',
      contactEmail: ' compras@tutienda.mx ',
      rfc: 'hma190312kz5',
      defaultSatUnitCode: ' ',
      defaultSkydropxPackageType: 'caja',
    }, initial)
    expect(body).toMatchObject({
      contactName: 'Ana López',
      contactEmail: 'compras@tutienda.mx',
      rfc: 'HMA190312KZ5',
      defaultSatUnitCode: null,
      defaultSkydropxPackageType: 'CAJA',
    })
    expect(body).not.toHaveProperty('defaultSatProductCode')
  })

  it('a new origin sends only the filled new keys', () => {
    const initial = originToDraft(null)
    const body = draftToOriginBody({ ...originToDraft(origin), contactEmail: 'ventas@tutienda.mx' }, initial)
    expect(body.contactEmail).toBe('ventas@tutienda.mx')
    expect(body).not.toHaveProperty('rfc')
    expect(body).not.toHaveProperty('contactName')
  })

  it('all six are optional; each one is validated as the DTO does', () => {
    const valid = originToDraft(extended)
    expect(validateOriginDraft(valid)).toEqual({})
    expect(validateOriginDraft(originToDraft(origin))).toEqual({})
    expect(validateOriginDraft({ ...valid, rfc: 'hma190312kz4' })).toEqual({}) // uppercased before checking
    expect(validateOriginDraft({ ...valid, rfc: 'ÑA&190312KZ4' })).toEqual({})
    expect(validateOriginDraft({
      ...valid,
      contactName: 'x'.repeat(121),
      contactEmail: 'ventas@',
      rfc: 'HMA19',
      defaultSatProductCode: '1012180',
      defaultSatUnitCode: 'H870',
      defaultSkydropxPackageType: 'CAJA-GRANDE',
    })).toEqual({
      contactName: 'Puede tener hasta 120 caracteres.',
      contactEmail: 'Escribe un correo válido, como ventas@tutienda.mx.',
      rfc: 'El RFC tiene 12 o 13 letras y números.',
      defaultSatProductCode: 'La clave de producto SAT tiene 8 dígitos.',
      defaultSatUnitCode: 'La clave de unidad SAT tiene de 1 a 3 letras o números, como H87.',
      defaultSkydropxPackageType: 'El tipo de empaque tiene de 1 a 10 letras o números, como 4G.',
    })
    expect(validateOriginDraft({ ...valid, contactEmail: `${'a'.repeat(250)}@x.mx` }).contactEmail).toBeDefined()
  })

  it('maps a 400 on a new field to its Spanish message', () => {
    const err = {
      response: {
        status: 400,
        data: { statusCode: 400, error: 'Bad Request', message: [{ property: 'rfc', children: [], constraints: { matches: 'rfc must match' } }] },
      },
    }
    expect(mapOriginError(err)).toEqual({ fields: { rfc: 'El RFC tiene 12 o 13 letras y números.' }, message: null })
  })
})
