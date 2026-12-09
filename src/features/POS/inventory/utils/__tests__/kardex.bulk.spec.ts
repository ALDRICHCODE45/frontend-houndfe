/**
 * bulk-selling T1 (handoff 73 §3.2): every movement carries `quantityScale`; the kardex is the one
 * place that divides: `delta ÷ quantityScale` with 3 decimals when the scale is 1000. A
 * UNIT_CONVERSION reads «Cambio de unidad» and its new balance, not its delta.
 */
import { describe, expect, it } from 'vitest'
import { buildKardexRows, kardexFigure, kardexSigned } from '../kardex'
import type { StockMovement } from '../../interfaces/inventory.types'

function movement(over: Partial<StockMovement>): StockMovement {
  return {
    id: 'm1',
    type: 'SALE',
    bucket: 'PRODUCT_UNTRACKED',
    productId: 'p1',
    variantId: null,
    lotId: null,
    labels: { product: 'Croqueta', variant: null, lot: null },
    delta: -400,
    balanceAfter: 11600,
    productBalanceAfter: 11600,
    reason: null,
    note: null,
    removalCause: null,
    group: null,
    actor: { displayName: 'Ana' },
    createdAt: '2026-12-09T10:00:00.000Z',
    ...over,
  }
}

describe('kardex figures by scale', () => {
  it('a movement at scale 1000 reads kg with 3 decimals', () => {
    expect(kardexSigned(-400, 1000)).toBe('−0.400')
    expect(kardexFigure(11600, 1000)).toBe('11.600')
  })

  it('a movement at scale 1 (or an older one without the field) reads its integer', () => {
    expect(kardexSigned(-2, 1)).toBe('−2')
    expect(kardexSigned(3, undefined)).toBe('+3')
  })

  // L7: one format for every kardex figure — the server's display format (no thousands grouping).
  it('every kardex figure uses the server format, without thousands grouping', () => {
    expect(kardexFigure(1200, undefined)).toBe('1200')
    expect(kardexFigure(1234500, 1000)).toBe('1234.500')
    expect(kardexSigned(-1234500, 1000)).toBe('−1234.500')
  })

  it('rows keep the scale of their own movement', () => {
    const rows = buildKardexRows([movement({ quantityScale: 1000 }), movement({ id: 'm2', delta: -2, quantityScale: 1 })], new Set())
    expect(rows.map((row) => row.scale)).toEqual([1000, 1])
  })

  it('UNIT_CONVERSION reads «Cambio de unidad» and is flagged so the delta is not shown', () => {
    const [row] = buildKardexRows(
      [movement({ type: 'UNIT_CONVERSION', delta: 6993, balanceAfter: 7000, quantityScale: 1000, group: { type: 'PRODUCT', id: 'p1' } })],
      new Set(),
    )
    expect(row!.typeLabel).toBe('Cambio de unidad')
    expect(row!.unitConversion).toBe(true)
    expect(kardexFigure(row!.balanceAfter!, row!.scale)).toBe('7.000')
  })
})

// Handoff 73 §3.2: every movement carries balanceAfterDisplay / productBalanceAfterDisplay (by its
// own scale); the row reads them instead of dividing. The delta has no text: the shared helper.
describe('kardex rows read the server balance texts', () => {
  it('uses balanceAfterDisplay and productBalanceAfterDisplay when present', () => {
    const [row] = buildKardexRows(
      [movement({ quantityScale: 1000, balanceAfter: 11600, productBalanceAfter: 11600, balanceAfterDisplay: '11.600', productBalanceAfterDisplay: '11.600' })],
      new Set(),
    )
    expect(row!.balanceText).toBe('11.600')
    expect(row!.productBalanceText).toBe('11.600')
    expect(row!.deltaText).toBe('−0.400')
  })

  it('without the texts (older backend) the shared helper scales by the movement scale', () => {
    const [row] = buildKardexRows([movement({ quantityScale: 1000 })], new Set())
    expect(row!.balanceText).toBe('11.600')
    expect(row!.productBalanceText).toBe('11.600')
  })

  it('a grouped sale sums the deltas and has no bucket balance', () => {
    const sale = { type: 'SALE' as const, id: 'sale-1' }
    const rows = buildKardexRows(
      [movement({ id: 'a', group: sale, quantityScale: 1000, productBalanceAfterDisplay: '11.600' }), movement({ id: 'b', group: sale, quantityScale: 1000, delta: -200 })],
      new Set(),
    )
    expect(rows[0]!.deltaText).toBe('−0.600')
    expect(rows[0]!.balanceText).toBeNull()
  })

  it('a UNIT_CONVERSION shows «—» as its delta', () => {
    const [row] = buildKardexRows([movement({ type: 'UNIT_CONVERSION', delta: 6993, quantityScale: 1000, balanceAfterDisplay: '7.000' })], new Set())
    expect(row!.deltaText).toBe('—')
    expect(row!.balanceText).toBe('7.000')
  })
})

// Live bulk audit M7: kardex figures of a scale-1000 movement carry the unit.
describe('kardex rows with the unit (audit M7)', () => {
  it('appends the unit to a bulk movement and leaves scale-1 movements bare', () => {
    const rows = buildKardexRows(
      [
        movement({ quantityScale: 1000, delta: 250, balanceAfterDisplay: '5.250', productBalanceAfterDisplay: '5.250' }),
        movement({ id: 'm2', quantityScale: 1, delta: 5, balanceAfter: 5, productBalanceAfter: 5, balanceAfterDisplay: '5', productBalanceAfterDisplay: '5' }),
      ],
      new Set(),
      undefined,
      'kg',
    )
    expect([rows[0]!.deltaText, rows[0]!.balanceText, rows[0]!.productBalanceText]).toEqual(['+0.250 kg', '5.250 kg', '5.250 kg'])
    expect([rows[1]!.deltaText, rows[1]!.balanceText]).toEqual(['+5', '5'])
  })
})
