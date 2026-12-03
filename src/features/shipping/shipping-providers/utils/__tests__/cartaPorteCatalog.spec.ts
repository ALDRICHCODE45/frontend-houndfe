// T9 (S9; handoff 37 §10): Carta Porte catalog failures and the labels of their codes.
import { describe, expect, it } from 'vitest'
import {
  CARTA_PORTE_UNIT_CODES,
  cartaPorteCatalogFailure,
  cartaPorteNotice,
  isProductCodeQuery,
} from '../cartaPorteCatalog'

const http = (status: number, data?: unknown) => ({ response: { status, data } })

describe('cartaPorteCatalogFailure', () => {
  it('503 CARTA_PORTE_CATALOG_UNAVAILABLE is «unavailable» with its reason', () => {
    expect(
      cartaPorteCatalogFailure(http(503, { code: 'CARTA_PORTE_CATALOG_UNAVAILABLE', details: { provider: 'SKYDROPX', reason: 'PROVIDER_NOT_CONNECTED' } })),
    ).toEqual({ kind: 'unavailable', reason: 'PROVIDER_NOT_CONNECTED' })
    expect(cartaPorteCatalogFailure(http(503, { code: 'CARTA_PORTE_CATALOG_UNAVAILABLE' }))).toEqual({ kind: 'unavailable', reason: null })
  })

  it('anything else (network, 500, 403) is a plain error', () => {
    expect(cartaPorteCatalogFailure(new Error('boom'))).toEqual({ kind: 'error', reason: null })
    expect(cartaPorteCatalogFailure(http(500, {}))).toEqual({ kind: 'error', reason: null })
    expect(cartaPorteCatalogFailure(http(403, { error: 'INSUFFICIENT_PERMISSIONS' }))).toEqual({ kind: 'error', reason: null })
  })
})

describe('cartaPorteNotice', () => {
  it('says why there is no list and what to type, per field', () => {
    expect(cartaPorteNotice('product', { kind: 'unavailable', reason: 'PROVIDER_NOT_CONNECTED' })).toBe(
      'Catálogo de claves no disponible: Skydropx no está conectado. Escribe la clave de 8 dígitos.',
    )
    expect(cartaPorteNotice('packaging', { kind: 'unavailable', reason: 'PROVIDER_TIMEOUT' })).toBe(
      'El catálogo de Skydropx no respondió. Escribe la clave de empaque (por ejemplo 4G).',
    )
    expect(cartaPorteNotice('product', { kind: 'error', reason: null })).toBe(
      'No se pudo cargar el catálogo de claves. Escribe la clave de 8 dígitos.',
    )
  })
})

describe('isProductCodeQuery', () => {
  it('searches from 2 characters (QUERY_TOO_SHORT is never sent)', () => {
    expect(isProductCodeQuery('')).toBe(false)
    expect(isProductCodeQuery(' p ')).toBe(false)
    expect(isProductCodeQuery('pe')).toBe(true)
    expect(isProductCodeQuery('10121800')).toBe(true)
  })
})

describe('CARTA_PORTE_UNIT_CODES', () => {
  it('is the static SAT list of handoff 37 §10 (used when unit-codes cannot be read)', () => {
    expect(CARTA_PORTE_UNIT_CODES.map((unit) => unit.code)).toEqual(['H87', 'XBX', 'XPK', 'XBG', 'XSA', 'XUN', 'SET', 'KT', 'PR', 'KGM', 'GRM', 'LTR'])
    expect(CARTA_PORTE_UNIT_CODES[0]).toEqual({ code: 'H87', name: 'Pieza' })
  })
})
