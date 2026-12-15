// ODD move-sale T4 Part A (L10 M1 + L1; doc 79 §3.1, §4, §11 «Variante elegida a mano»): the destination
// row the person sees is exactly what the move uses. A variant line links to a VARIANT of the destination
// (sent as `targetVariantId` with LINK_EXISTING); a plain line to a plain product. Every refusal of that
// pairing, and every other known RESOLUTION_INVALID reason, is said in its own words.
import { describe, expect, it } from 'vitest'
import type { SaleMovePreview, SaleMoveTargetProduct } from '../../interfaces/sale-move.types'
import { SaleMoveRequestError } from '../../api/saleMove.api'
import { buildMoveRequest, moveFailureOf } from '../saleMoveCommit.utils'
import { isVariantLine, reconcileMoveChoices, targetRowFitsLine, type MoveChoices } from '../saleMove.utils'

const preview: SaleMovePreview = {
  token: 'tok-1',
  expiresAt: null,
  saleId: 's1',
  folio: 'A-1',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-31',
  warnings: [],
  lines: [
    { lineId: 'plain', name: 'Collar', variantName: null, quantity: 1, totalCents: 100, target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [] } },
    {
      lineId: 'var',
      name: 'Arnés',
      variantName: 'Chico',
      quantity: 1,
      totalCents: 100,
      target: {
        status: 'NOT_LINKED',
        options: ['COPY', 'LINK_EXISTING'],
        candidates: [
          { productId: 'pa', variantId: 'va-s', name: 'Arnés Norte · Chico', sku: 'AR-S', barcode: null, matchedBy: ['SKU'], linked: false },
          { productId: 'pa', variantId: 'va-m', name: 'Arnés Norte · Mediano', sku: 'AR-S', barcode: null, matchedBy: ['SKU'], linked: false },
        ],
      },
    },
  ],
  customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] },
  payments: [],
  originTill: null,
  targetTills: [{ cashSessionId: 'n1', registerName: 'Caja 1', openedBy: 'Ana' }],
  totals: { subtotalCents: 0, discountCents: 0, totalCents: 200, paidCents: 200, changeDueCents: 0 },
}

const ctx = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', preview }

describe('M1 · variant-aware destination rows', () => {
  const plainRow: SaleMoveTargetProduct = { productId: 'p1', name: 'Collar', variantId: null, variantName: null, sku: null, barcode: null, linked: false, stock: 1 }
  const variantRow: SaleMoveTargetProduct = { ...plainRow, productId: 'p2', name: 'Arnés', variantId: 'v2', variantName: 'Chico' }

  it('a line with a variant is a variant line', () => {
    expect(isVariantLine(preview.lines[0]!)).toBe(false)
    expect(isVariantLine(preview.lines[1]!)).toBe(true)
  })

  it('plain rows for a plain line, variant rows for a variant line', () => {
    expect(targetRowFitsLine(plainRow, false)).toBe(true)
    expect(targetRowFitsLine(variantRow, false)).toBe(false)
    expect(targetRowFitsLine(plainRow, true)).toBe(false)
    expect(targetRowFitsLine(variantRow, true)).toBe(true)
  })

  it('a variant pick sends targetVariantId with LINK_EXISTING; a plain pick sends none', () => {
    const choices: MoveChoices = {
      lines: {
        plain: { mode: 'LINK_EXISTING', targetProductId: 'p1' },
        var: { mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' },
      },
      customer: null,
      methods: {},
      tillId: 'n1',
    }
    expect(buildMoveRequest(preview, choices, 'abc', 'norte').productResolutions).toEqual([
      { lineId: 'plain', mode: 'LINK_EXISTING', targetProductId: 'p1' },
      { lineId: 'var', mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' },
    ])
  })

  it('COPY never carries targetVariantId (ONLY_WITH_LINK_EXISTING)', () => {
    const choices: MoveChoices = { lines: { var: { mode: 'COPY', targetProductId: null, targetVariantId: 'va-m' } }, customer: null, methods: {}, tillId: 'n1' }
    expect(buildMoveRequest(preview, choices, 'abc', 'norte').productResolutions).toEqual([{ lineId: 'var', mode: 'COPY' }])
  })

  it('a review again keeps the exact variant picked (candidate or found)', () => {
    const kept = reconcileMoveChoices(preview, {
      lines: { var: { mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' } },
      customer: null,
      methods: {},
      tillId: null,
    })
    expect(kept.lines.var).toEqual({ mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' })
    const found = reconcileMoveChoices(preview, {
      lines: { var: { mode: 'LINK_EXISTING', targetProductId: 'px', targetVariantId: 'vx', targetName: 'Arnés Otro · Chico' } },
      customer: null,
      methods: {},
      tillId: null,
    })
    expect(found.lines.var).toEqual({ mode: 'LINK_EXISTING', targetProductId: 'px', targetVariantId: 'vx', targetName: 'Arnés Otro · Chico' })
  })

  it('a variant that is no longer a candidate (and was not found by search) is dropped', () => {
    const dropped = reconcileMoveChoices(preview, {
      lines: { var: { mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-gone' } },
      customer: null,
      methods: {},
      tillId: null,
    })
    expect(dropped.lines.var).toEqual({ mode: 'LINK_EXISTING', targetProductId: null })
  })
})

describe('M1 + L1 · every pairing and resolution refusal in words', () => {
  const invalid = (field: string, reason: string) => moveFailureOf(new SaleMoveRequestError(400, 'RESOLUTION_INVALID', 'x', { field, reason }), ctx)
  const generic = invalid('productResolutions', 'SOMETHING_NEW').text

  it.each([
    'ONLY_WITH_LINK_EXISTING',
    'NOT_A_VARIANT_LINE',
    'INVALID',
    'NOT_A_VARIANT_OF_TARGET',
    'VARIANT_ALREADY_LINKED_ELSEWHERE',
    'CONFLICTING',
    'NO_PERMISSION',
    'NOT_LINKED',
    'INVALID_PAIRING',
  ])('targetVariantId %s: its own sentence, focused on the products', (reason) => {
    const failure = invalid('targetVariantId', reason)
    expect(failure.title).toBe('No se pudo usar la variante que elegiste')
    expect(failure.focus).toBe('products')
    expect(failure.text).not.toBe(generic)
    expect(failure.text).toContain('No se movió nada.')
    expect(failure.text).not.toMatch(/[A-Z]{2,}_[A-Z]/)
  })

  it('the variant sentences say what happened', () => {
    expect(invalid('targetVariantId', 'NOT_A_VARIANT_OF_TARGET').text).toBe(
      'Esa variante no es del producto de Sucursal Norte que elegiste: elige otra de la lista. No se movió nada.',
    )
    expect(invalid('targetVariantId', 'VARIANT_ALREADY_LINKED_ELSEWHERE').text).toBe(
      'Esa variante de Sucursal Norte ya está emparejada con otra variante: elige otra o copia el producto. No se movió nada.',
    )
    expect(invalid('targetVariantId', 'NO_PERMISSION').text).toBe(
      'Emparejar variantes pide el permiso «Editar productos» en las dos sucursales. No se movió nada.',
    )
  })

  it.each([
    ['HAS_VARIANTS', 'Ese producto de Sucursal Norte tiene variantes y esta línea no: elige un producto sin variantes o cópialo. No se movió nada.'],
    ['BARCODE_TAKEN', 'Sucursal Norte ya tiene un producto con ese código de barras: vincúlalo en lugar de copiarlo. No se movió nada.'],
    ['NOT_FOUND', 'El producto que elegiste ya no está en Sucursal Norte: elige otro. No se movió nada.'],
    ['VARIANT_NOT_COPIED', 'No se pudo copiar su variante a Sucursal Norte: vincúlalo con uno existente. No se movió nada.'],
  ])('productResolutions %s has specific wording', (reason, text) => {
    const failure = invalid('productResolutions', reason)
    expect(failure.text).toBe(text)
    expect(failure.text).not.toBe(generic)
  })

  it.each(['NO_PERMISSION', 'SKU_TAKEN', 'BARCODE_TAKEN', 'GROUP_CONFLICT', 'ALREADY_LINKED', 'TARGET_ARCHIVED', 'TARGET_LOTS', 'TARGET_BULK', 'VARIANT_NOT_LINKED', 'MATCH_TOKEN_EXPIRED', 'HAS_VARIANTS', 'NOT_FOUND', 'VARIANT_NOT_COPIED', 'NOT_A_MEMBER', 'TENANT_INACTIVE', 'NOT_SUPPORTED'])(
    'known reason %s is never the generic sentence',
    (reason) => {
      expect(invalid('productResolutions', reason).text).not.toBe(generic)
    },
  )
})
