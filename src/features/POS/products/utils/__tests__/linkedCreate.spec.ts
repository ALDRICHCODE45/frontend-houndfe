/** linked-products T2 (handoff 75 §4.1, §4.3): the «También crear en» drafts → `alsoCreateIn`, and the result copy. */
import { describe, expect, it } from 'vitest'
import {
  buildLinkedTargets,
  emptyLinkedDraft,
  linkedResultView,
  matchCreatedVariantIds,
  type LinkedSourceContext,
} from '../linkedCreate'

const plain: LinkedSourceContext = { useStock: true, hasVariants: false, variantCount: 0, useLots: false, bulk: false, sellInPos: true, includeInOnlineCatalog: true }

describe('buildLinkedTargets', () => {
  it('SAME with an initial stock; an empty stock sends no initialStock (= 0)', () => {
    const norte = { ...emptyLinkedDraft('t-norte'), stock: '12' }
    const sur = emptyLinkedDraft('t-sur')
    const { targets, errors } = buildLinkedTargets([norte, sur], plain)
    expect(errors).toEqual({})
    expect(targets).toEqual([
      { tenantId: 't-norte', mode: 'SAME', initialStock: 12 },
      { tenantId: 't-sur', mode: 'SAME' },
    ])
    expect(targets[1]).not.toHaveProperty('initialStock')
  })

  it('CUSTOM sends only the fields with their own value', () => {
    const sur = {
      ...emptyLinkedDraft('t-sur'),
      mode: 'CUSTOM' as const,
      fields: ['priceCents', 'minQuantity', 'includeInOnlineCatalog', 'sku', 'sellInPos'] as const,
      values: { ...emptyLinkedDraft('t-sur').values, priceCents: 71900, minQuantity: '', includeInOnlineCatalog: false, sku: '  SUR-1 ', sellInPos: true },
    }
    const { targets } = buildLinkedTargets([{ ...sur, fields: [...sur.fields] }], plain)
    // minQuantity empty = inherits; sellInPos equal to here = inherits.
    expect(targets).toEqual([
      { tenantId: 't-sur', mode: 'CUSTOM', overrides: { priceCents: 71900, includeInOnlineCatalog: false, sku: 'SUR-1' } },
    ])
  })

  it('CUSTOM without any own value is sent as SAME', () => {
    const { targets } = buildLinkedTargets([{ ...emptyLinkedDraft('t'), mode: 'CUSTOM', fields: ['name'] }], plain)
    expect(targets).toEqual([{ tenantId: 't', mode: 'SAME' }])
  })

  it('a bulk product converts the typed display quantity to base units', () => {
    const { targets } = buildLinkedTargets([{ ...emptyLinkedDraft('t'), stock: '12.4' }], { ...plain, bulk: true })
    expect(targets).toEqual([{ tenantId: 't', mode: 'SAME', initialStock: 12400 }])
  })

  it('rejects a negative, decimal or non-numeric stock with a per-branch message', () => {
    const { targets, errors } = buildLinkedTargets(
      [
        { ...emptyLinkedDraft('a'), stock: '2.5' },
        { ...emptyLinkedDraft('b'), stock: '-1' },
        { ...emptyLinkedDraft('c'), stock: '1.2345' },
      ],
      { ...plain, bulk: false },
    )
    expect(Object.keys(errors)).toEqual(['a', 'b', 'c'])
    expect(errors.a).toBe('Escribe un número entero, 0 o más.')
    expect(targets).toEqual([])
    const bulk = buildLinkedTargets([{ ...emptyLinkedDraft('c'), stock: '1.2345' }], { ...plain, bulk: true })
    expect(bulk.errors.c).toBe('Escribe la cantidad con hasta 3 decimales.')
  })

  it('a product with variants sends the stock per variant by body position, never a product initialStock', () => {
    const draft = { ...emptyLinkedDraft('t'), stock: '9', variantStock: ['3', '', '0'] }
    const { targets } = buildLinkedTargets([draft], { ...plain, hasVariants: true, variantCount: 3 })
    expect(targets).toEqual([
      { tenantId: 't', mode: 'SAME', variants: [{ ref: { index: 0 }, initialStock: 3 }] },
    ])
  })

  it('maps variants to source ids when given (copies after creation)', () => {
    const draft = { ...emptyLinkedDraft('t'), variantStock: ['', '5'] }
    const { targets } = buildLinkedTargets([draft], { ...plain, hasVariants: true, variantCount: 2 }, {
      variantRef: (index) => ({ sourceVariantId: `v${index}` }),
    })
    expect(targets[0]?.variants).toEqual([{ ref: { sourceVariantId: 'v1' }, initialStock: 5 }])
  })

  it('no stock without stock tracking or with lots; no minimum override on variants', () => {
    const draft = { ...emptyLinkedDraft('t'), stock: '4', mode: 'CUSTOM' as const, fields: ['minQuantity' as const], values: { ...emptyLinkedDraft('t').values, minQuantity: '2' } }
    expect(buildLinkedTargets([draft], { ...plain, useStock: false }).targets).toEqual([
      { tenantId: 't', mode: 'CUSTOM', overrides: { minQuantity: 2 } },
    ])
    expect(buildLinkedTargets([draft], { ...plain, useLots: true }).targets).toEqual([
      { tenantId: 't', mode: 'CUSTOM', overrides: { minQuantity: 2 } },
    ])
    expect(buildLinkedTargets([draft], { ...plain, hasVariants: true, variantCount: 1 }).targets).toEqual([
      { tenantId: 't', mode: 'SAME' },
    ])
  })
})

describe('linkedResultView (§4.3 reasons in words)', () => {
  const name = 'Sucursal Norte'
  it('CREATED, with and without images', () => {
    expect(linkedResultView({ tenantId: 't', status: 'CREATED', productId: 'p', warnings: [] }, name)).toMatchObject({
      tone: 'success',
      badge: 'Creado',
      retry: 'none',
      note: null,
    })
    expect(linkedResultView({ tenantId: 't', status: 'CREATED', productId: 'p', warnings: ['IMAGES_NOT_COPIED'] }, name).note).toBe(
      'Se creó en Sucursal Norte sin imágenes. Súbelas allí.',
    )
  })

  it('every skip reason reads as a human sentence', () => {
    const skipped = (reason: string, extra: Record<string, unknown> = {}) =>
      linkedResultView(
        { tenantId: 't', status: 'SKIPPED', reason, productId: null, conflictProductId: null, code: null, message: null, ...extra } as never,
        name,
        { sku: 'HIL-GA-18', barcode: '0527' },
      )
    expect(skipped('ALREADY_LINKED')).toMatchObject({ tone: 'success', badge: 'Ya estaba', retry: 'none' })
    expect(skipped('NO_PERMISSION')).toMatchObject({
      tone: 'neutral',
      badge: 'Omitido',
      text: 'Te falta el permiso «Crear productos» en Sucursal Norte.',
      retry: 'none',
    })
    expect(skipped('NOT_A_MEMBER').text).toBe('Ya no perteneces a Sucursal Norte.')
    expect(skipped('TENANT_INACTIVE').text).toBe('Sucursal Norte está desactivada.')
    expect(skipped('SKU_TAKEN')).toMatchObject({
      tone: 'warning',
      badge: 'SKU ya usado',
      text: 'Otro producto de Sucursal Norte ya usa el SKU HIL-GA-18. Dale a Sucursal Norte otro SKU y vuelve a intentarlo.',
      retry: 'sku',
    })
    expect(skipped('BARCODE_TAKEN')).toMatchObject({ badge: 'Código ya usado', retry: 'barcode' })
    expect(skipped('VALIDATION', { message: 'Catalog price list selection is invalid' })).toMatchObject({
      tone: 'warning',
      badge: 'Omitido',
      text: 'Sucursal Norte no tiene habilitadas en su catálogo las listas de precios que elegiste. Habilítalas allí y vuelve a intentarlo.',
      retry: 'plain',
    })
    expect(skipped('VALIDATION', { message: 'something odd' }).text).toBe(
      'Sucursal Norte no aceptó los datos del producto. Revísalos y vuelve a intentarlo.',
    )
  })

  it('FAILED offers a retry that never duplicates', () => {
    expect(linkedResultView({ tenantId: 't', status: 'FAILED', reason: 'UNEXPECTED' }, name)).toMatchObject({
      tone: 'danger',
      badge: 'Falló',
      text: 'No se pudo crear en Sucursal Norte. Reintentar no duplica el producto.',
      retry: 'plain',
    })
  })
})

describe('matchCreatedVariantIds (copies after the alta: ref.sourceVariantId)', () => {
  it('matches by SKU, then by axis values (case and accents ignored), then by option / value or name', () => {
    const body = [
      { options: [{ axis: 'Talla', value: 'Chico' }, { axis: 'Color', value: 'Azúl' }] },
      { sku: 'ARN-G', options: [{ axis: 'Talla', value: 'Grande' }, { axis: 'Color', value: 'Rojo' }] },
      { option: 'Sabor', value: 'Pollo' },
      { name: 'Edición especial' },
      { name: 'No existe' },
    ]
    const raw = [
      { id: 'v-name', name: 'Edición especial', option: null, value: null, options: [] },
      { id: 'v-g', sku: 'arn-g', options: [{ axis: 'Talla', value: 'Grande' }, { axis: 'Color', value: 'Rojo' }] },
      { id: 'v-c', options: [{ axis: 'Color', value: 'azul' }, { axis: 'Talla', value: 'chico' }] },
      { id: 'v-pollo', option: 'Sabor', value: 'Pollo' },
      null,
    ]
    expect(matchCreatedVariantIds(body, raw)).toEqual(['v-c', 'v-g', 'v-pollo', 'v-name', null])
  })
})
