// catalogSettingsMappers.spec.ts — PURE mapper boundary tests (zero mocks).

import { describe, it, expect } from 'vitest'
import {
  parseCatalogSettingsResponse, fromCatalogSettingsResponse,
  toPatchCatalogSettingsBody, validateCatalogSettingsDraft,
  isCatalogSettingsDirty, isPublishRisingEdge, isPublishedOnlyRisingEdge,
  serializeStockPresentationDefault, mapCatalogSettingsWarning,
  mapCatalogSettingsError, STOCK_QUANTITY_ERROR,
  WHATSAPP_NUMBER_ERROR, normalizeWhatsappNumber,
} from '../catalogSettingsMappers'
import type { CatalogSettingsDraft, CatalogSettingsResponseDto }
  from '../../interfaces/catalog-settings.types'

const D = (o: Partial<CatalogSettingsDraft> = {}): CatalogSettingsDraft => ({
  catalogPublished: true,
  catalogRequiresPublishedEditorial: false,
  publicPriceListIds: ['pl_a'],
  catalogDefaultPriceListId: 'pl_a',
  stockPresentationDefault: { mode: 'SYSTEM_STATUS', customQuantity: null },
  ...o,
})

const R = (o: Partial<CatalogSettingsResponseDto> = {}): CatalogSettingsResponseDto => ({
  catalogPublished: true, catalogRequiresPublishedEditorial: false,
  effectivePublication: true, priceContexts: [],
  stockPresentationDefault: { mode: 'SYSTEM_STATUS', customQuantity: null },
  warnings: [], updatedAt: '2026-01-01T00:00:00.000Z',
  ...o,
})

describe('parseCatalogSettingsResponse', () => {
  it.each([
    ['parses a complete response into the typed DTO',
      R({ priceContexts: [{ priceListId: 'pl_a', name: 'Retail', isCatalogDefault: true }] }),
      (o: CatalogSettingsResponseDto) => o.priceContexts[0]?.priceListId === 'pl_a'],
    ['drops unknown warning codes silently',
      R({ warnings: ['SOME_FUTURE_CODE'] }),
      (o: CatalogSettingsResponseDto) => o.warnings.length === 0],
    ['keeps DEFAULT_CONTEXT_HAS_NO_VALID_PRICES',
      R({ warnings: ['DEFAULT_CONTEXT_HAS_NO_VALID_PRICES'] }),
      (o: CatalogSettingsResponseDto) => o.warnings[0] === 'DEFAULT_CONTEXT_HAS_NO_VALID_PRICES'],
  ])('%s', (_n, input, check) => {
    expect(check(parseCatalogSettingsResponse(input))).toBe(true)
  })
  it('throws on a malformed payload', () => {
    expect(() => parseCatalogSettingsResponse({ catalogPublished: true })).toThrow()
  })
})

describe('fromCatalogSettingsResponse', () => {
  it.each([
    ['derives publicPriceListIds in server order and picks isCatalogDefault',
      R({ priceContexts: [
        { priceListId: 'pl_a', name: 'Retail', isCatalogDefault: true },
        { priceListId: 'pl_b', name: 'Wholesale', isCatalogDefault: false },
      ]}),
      (d: CatalogSettingsDraft) =>
        d.publicPriceListIds[0] === 'pl_a' &&
        d.publicPriceListIds[1] === 'pl_b' &&
        d.catalogDefaultPriceListId === 'pl_a'],
    ['empty priceContexts ⇒ [] allowlist + null default',
      R({ priceContexts: [] }),
      (d: CatalogSettingsDraft) =>
        d.publicPriceListIds.length === 0 && d.catalogDefaultPriceListId === null],
    ['preserves catalogPublished=false and CUSTOM_QUANTITY 0',
      R({ catalogPublished: false, priceContexts: [],
         stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity: 0 } }),
      (d: CatalogSettingsDraft) =>
        d.catalogPublished === false &&
        d.stockPresentationDefault.mode === 'CUSTOM_QUANTITY' &&
        d.stockPresentationDefault.customQuantity === 0],
  ])('%s', (_n, input, check) => {
    expect(check(fromCatalogSettingsResponse(input))).toBe(true)
  })
})

describe('toPatchCatalogSettingsBody', () => {
  it.each([
    ['sends only changed whitelisted keys (no response-only / tenantId)',
      D(),
      D({ stockPresentationDefault: { mode: 'HIDDEN', customQuantity: null } }),
      { stockPresentationDefault: { mode: 'HIDDEN', customQuantity: null } },
      ['effectivePublication', 'priceContexts', 'warnings', 'updatedAt', 'tenantId',
       'catalogPublished', 'publicPriceListIds', 'catalogDefaultPriceListId']],
    ['atomic clear: published + cleared last allowlist → false / [] / null triple',
      D({ catalogPublished: true, publicPriceListIds: ['pl_a'], catalogDefaultPriceListId: 'pl_a' }),
      D({ catalogPublished: true, publicPriceListIds: [], catalogDefaultPriceListId: null }),
      { catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null }, []],
    ['atomic clear preserves a simultaneous stock presentation change',
      D({ catalogPublished: true, publicPriceListIds: ['pl_a'], catalogDefaultPriceListId: 'pl_a' }),
      D({ publicPriceListIds: [], catalogDefaultPriceListId: null,
        stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity: 0 } }),
      { catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null,
        stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity: 0 } }, []],
    ['ordinary unpublish (allowlist intact) → only {catalogPublished:false}',
      D({ catalogPublished: true, publicPriceListIds: ['pl_a', 'pl_b'], catalogDefaultPriceListId: 'pl_a' }),
      D({ catalogPublished: false, publicPriceListIds: ['pl_a', 'pl_b'], catalogDefaultPriceListId: 'pl_a' }),
      { catalogPublished: false }, ['publicPriceListIds', 'catalogDefaultPriceListId']],
    ['no changes ⇒ empty patch body', D(), D(), {}, []],
    ['CUSTOM_QUANTITY 0 preserved literally ("Mostrar 0")',
      D({ stockPresentationDefault: { mode: 'SYSTEM_STATUS', customQuantity: null } }),
      D({ stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity: 0 } }),
      { stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity: 0 } }, []],
    ['switching default emits only catalogDefaultPriceListId',
      D({ publicPriceListIds: ['pl_a', 'pl_b'], catalogDefaultPriceListId: 'pl_a' }),
      D({ publicPriceListIds: ['pl_a', 'pl_b'], catalogDefaultPriceListId: 'pl_b' }),
      { catalogDefaultPriceListId: 'pl_b' }, ['publicPriceListIds', 'catalogPublished']],
    ['atomic clear does NOT trigger when pristine allowlist was already empty',
      D({ catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null }),
      D({ catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null }),
      {}, []],
  ])('%s', (_n, pristine, draft, expected, forbidden) => {
    const out = toPatchCatalogSettingsBody(draft, pristine)
    expect(out).toEqual(expected)
    for (const k of forbidden) expect(Object.keys(out)).not.toContain(k)
  })
})

describe('validateCatalogSettingsDraft', () => {
  it.each([
    ['published + non-empty allowlist + default ⇒ valid', D(), 0],
    ['published + empty allowlist ⇒ blocks', D({ publicPriceListIds: [], catalogDefaultPriceListId: null }), 1],
    ['published + non-empty + no default ⇒ blocks', D({ publicPriceListIds: ['pl_a'], catalogDefaultPriceListId: null }), 1],
    ['unpublished + empty + null default ⇒ valid', D({ catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null }), 0],
    ['default outside allowlist ⇒ blocks', D({ publicPriceListIds: ['pl_a'], catalogDefaultPriceListId: 'pl_ghost' }), 1],
    ['duplicate ids ⇒ blocks', D({ publicPriceListIds: ['pl_a', 'pl_a'], catalogDefaultPriceListId: 'pl_a' }), 1],
  ])('%s', (_n, draft, expectErrors) => {
    const errors = validateCatalogSettingsDraft(draft)
    if (expectErrors === 0) expect(errors).toEqual([])
    else expect(errors.length).toBeGreaterThan(0)
  })
})

describe('validateCatalogSettingsDraft — one cause, one message', () => {
  it('says only that a list is missing when publishing with no lists (the default follows from it)', () => {
    const errors = validateCatalogSettingsDraft(
      D({ publicPriceListIds: [], catalogDefaultPriceListId: null }),
    )
    expect(errors).toEqual(['Publicar el catálogo requiere al menos una lista de precios pública'])
  })

  it('asks for the default only once there are lists to choose from', () => {
    const errors = validateCatalogSettingsDraft(
      D({ publicPriceListIds: ['pl_a'], catalogDefaultPriceListId: null }),
    )
    expect(errors).toEqual(['Publicar el catálogo requiere una lista de precios predeterminada'])
  })
})

describe('isCatalogSettingsDirty', () => {
  it.each([
    ['identical ⇒ not dirty', D(), D(), false],
    ['catalogPublished differs ⇒ dirty', D(), D({ catalogPublished: false }), true],
    ['stockPresentationDefault mode changes ⇒ dirty',
      D(), D({ stockPresentationDefault: { mode: 'HIDDEN', customQuantity: null } }), true],
  ])('%s', (_n, pristine, draft, expected) => {
    expect(isCatalogSettingsDirty(draft, pristine)).toBe(expected)
  })
})

describe('isPublishRisingEdge (REQ-10 gate)', () => {
  it.each([
    ['false → true ⇒ rising edge', false, true, true],
    ['true → false ⇒ declining edge', true, false, false],
    ['true → true ⇒ no change', true, true, false],
    ['false → false ⇒ no change', false, false, false],
  ])('%s', (_n, p, d, expected) => {
    expect(isPublishRisingEdge(D({ catalogPublished: p }), D({ catalogPublished: d }))).toBe(expected)
  })
})

describe('serializeStockPresentationDefault', () => {
  it.each([
    ['CUSTOM_QUANTITY 0 preserved ("Mostrar 0")',
      { mode: 'CUSTOM_QUANTITY' as const, customQuantity: 0 },
      { mode: 'CUSTOM_QUANTITY' as const, customQuantity: 0 }],
    ['CUSTOM_QUANTITY positive preserved',
      { mode: 'CUSTOM_QUANTITY' as const, customQuantity: 7 },
      { mode: 'CUSTOM_QUANTITY' as const, customQuantity: 7 }],
    ['SYSTEM_STATUS forces null quantity',
      { mode: 'SYSTEM_STATUS' as const, customQuantity: 5 },
      { mode: 'SYSTEM_STATUS' as const, customQuantity: null }],
    ['ABSTRACT_STATUS forces null quantity',
      { mode: 'ABSTRACT_STATUS' as const, customQuantity: 5 },
      { mode: 'ABSTRACT_STATUS' as const, customQuantity: null }],
    ['HIDDEN forces null quantity',
      { mode: 'HIDDEN' as const, customQuantity: 5 },
      { mode: 'HIDDEN' as const, customQuantity: null }],
  ])('%s', (_n, input, expected) => {
    expect(serializeStockPresentationDefault(input)).toEqual(expected)
  })
})

describe('mapCatalogSettingsWarning', () => {
  it.each([
    ['DEFAULT_CONTEXT_HAS_NO_VALID_PRICES ⇒ Spanish copy',
      'DEFAULT_CONTEXT_HAS_NO_VALID_PRICES',
      'El contexto de catálogo por defecto no tiene precios válidos'],
    ['unknown code ⇒ null (dropped silently)', 'SOME_FUTURE_CODE', null],
    ['empty code ⇒ null', '', null],
  ])('%s', (_n, code, expected) => {
    expect(mapCatalogSettingsWarning(code)).toBe(expected)
  })
})

describe('mapCatalogSettingsError', () => {
  it.each([
    ['TENANT_NOT_ACTIVE ⇒ catalogPublished + Spanish toast',
      { code: 'TENANT_NOT_ACTIVE' }, 'catalogPublished', 'no está activo'],
    ['status 403 ⇒ permission denied', { status: 403 }, undefined, 'permisos'],
    ['unknown code + status 500 ⇒ generic Spanish toast',
      { code: 'UNKNOWN', status: 500 }, undefined, 'No se pudo guardar'],
    ['null input ⇒ generic Spanish toast', null, undefined, 'No se pudo guardar'],
  ])('%s', (_n, input, expectedField, toastIncludes) => {
    const out = mapCatalogSettingsError(input)
    expect(out.field).toBe(expectedField)
    expect(out.toast).toContain(toastIncludes)
  })
})

describe('validateCatalogSettingsDraft — fixed stock quantity', () => {
  const custom = (customQuantity: number | null) =>
    D({ stockPresentationDefault: { mode: 'CUSTOM_QUANTITY', customQuantity } })

  it.each([0, 1, 250])('accepts the integer %s', (quantity) => {
    expect(validateCatalogSettingsDraft(custom(quantity))).toEqual([])
  })

  it.each([Number.NaN, -1, 1.5])('blocks %s with the field message', (quantity) => {
    expect(validateCatalogSettingsDraft(custom(quantity))).toEqual([STOCK_QUANTITY_ERROR])
  })

  it('ignores the quantity outside CUSTOM_QUANTITY', () => {
    expect(validateCatalogSettingsDraft(D())).toEqual([])
  })
})

describe('catalogRequiresPublishedEditorial (C3.3 S1)', () => {
  it('parses the boolean and rejects a payload without it or with null', () => {
    expect(parseCatalogSettingsResponse(R({ catalogRequiresPublishedEditorial: true }))
      .catalogRequiresPublishedEditorial).toBe(true)
    const { catalogRequiresPublishedEditorial: _omit, ...missing } = R()
    expect(() => parseCatalogSettingsResponse(missing)).toThrow()
    expect(() => parseCatalogSettingsResponse({ ...R(), catalogRequiresPublishedEditorial: null }))
      .toThrow()
  })

  it('copies the accepted value into the draft', () => {
    expect(fromCatalogSettingsResponse(R({ catalogRequiresPublishedEditorial: true }))
      .catalogRequiresPublishedEditorial).toBe(true)
    expect(fromCatalogSettingsResponse(R()).catalogRequiresPublishedEditorial).toBe(false)
  })

  it.each([
    ['turning it on sends only the changed key', false, true],
    ['turning it off sends only the changed key', true, false],
  ])('%s', (_n, before, after) => {
    const pristine = D({ catalogRequiresPublishedEditorial: before })
    const draft = D({ catalogRequiresPublishedEditorial: after })
    expect(toPatchCatalogSettingsBody(draft, pristine))
      .toEqual({ catalogRequiresPublishedEditorial: after })
    expect(isCatalogSettingsDirty(draft, pristine)).toBe(true)
  })

  it('keeps the key next to the atomic clear triple', () => {
    const pristine = D()
    const draft = D({ catalogPublished: true, publicPriceListIds: [], catalogDefaultPriceListId: null,
      catalogRequiresPublishedEditorial: true })
    expect(toPatchCatalogSettingsBody(draft, pristine)).toEqual({
      catalogPublished: false, publicPriceListIds: [], catalogDefaultPriceListId: null,
      catalogRequiresPublishedEditorial: true,
    })
  })

  it('an unchanged value is neither dirty nor sent', () => {
    const pristine = D({ catalogRequiresPublishedEditorial: true })
    const draft = D({ catalogRequiresPublishedEditorial: true })
    expect(isCatalogSettingsDirty(draft, pristine)).toBe(false)
    expect(toPatchCatalogSettingsBody(draft, pristine)).toEqual({})
  })

  it.each([
    ['false → true ⇒ rising edge', false, true, true],
    ['true → false ⇒ no confirm', true, false, false],
    ['true → true ⇒ no change', true, true, false],
    ['false → false ⇒ no change', false, false, false],
  ])('isPublishedOnlyRisingEdge: %s', (_n, p, d, expected) => {
    expect(isPublishedOnlyRisingEdge(
      D({ catalogRequiresPublishedEditorial: p }),
      D({ catalogRequiresPublishedEditorial: d }),
    )).toBe(expected)
  })
})


// D32 (handoff 58): «WhatsApp de la sucursal», E.164 like the backend (/^\+[1-9]\d{7,14}$/).
describe('whatsappNumber (D32)', () => {
  it.each([
    ['+52 1 55 1234 5678', '+5215512345678'],
    ['+52 (55) 1234-5678', '+525512345678'],
    ['  +1.415.555.0100 ', '+14155550100'],
    ['', null],
    ['   ', null],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeWhatsappNumber(input)).toBe(expected)
  })

  it('reads the number from the response, empty when there is none', () => {
    expect(fromCatalogSettingsResponse(R({ whatsappNumber: '+5215512345678' })).whatsappNumber).toBe('+5215512345678')
    expect(fromCatalogSettingsResponse(R({ whatsappNumber: null })).whatsappNumber).toBe('')
    expect(fromCatalogSettingsResponse(R()).whatsappNumber).toBe('')
  })

  it('keeps the number when parsing the response', () => {
    expect(parseCatalogSettingsResponse(R({ whatsappNumber: '+5215512345678' })).whatsappNumber).toBe('+5215512345678')
  })

  it.each([['5512345678'], ['+0521234567'], ['+52 123'], ['+52123456789012345'], ['+52 55 abc 5678']])(
    'blocks %j with the Spanish rule',
    (whatsappNumber) => {
      expect(validateCatalogSettingsDraft(D({ whatsappNumber }))).toContain(WHATSAPP_NUMBER_ERROR)
    },
  )

  it.each([[''], ['+52 1 55 1234 5678'], ['+14155550100']])('accepts %j', (whatsappNumber) => {
    expect(validateCatalogSettingsDraft(D({ whatsappNumber }))).not.toContain(WHATSAPP_NUMBER_ERROR)
  })

  it('sends the normalized number only when it changed', () => {
    expect(toPatchCatalogSettingsBody(D({ whatsappNumber: '+52 1 55 1234 5678' }), D({ whatsappNumber: '' }))).toEqual({
      whatsappNumber: '+5215512345678',
    })
    expect(
      toPatchCatalogSettingsBody(D({ whatsappNumber: '+52 1 55 1234 5678' }), D({ whatsappNumber: '+5215512345678' })),
    ).toEqual({})
  })

  it('sends null when the field is emptied', () => {
    expect(toPatchCatalogSettingsBody(D({ whatsappNumber: '  ' }), D({ whatsappNumber: '+5215512345678' }))).toEqual({
      whatsappNumber: null,
    })
  })

  it('is dirty only when the normalized number changes', () => {
    expect(isCatalogSettingsDirty(D({ whatsappNumber: '+52 1 55 1234 5678' }), D({ whatsappNumber: '+5215512345678' }))).toBe(false)
    expect(isCatalogSettingsDirty(D({ whatsappNumber: '+5215512345679' }), D({ whatsappNumber: '+5215512345678' }))).toBe(true)
  })
})
