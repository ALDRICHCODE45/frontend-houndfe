/** T4c (pos-sale-ux-redesign S6/S12, handoff 43): lenient readers for the discount attribution fields. */
import { describe, expect, it } from 'vitest'
import {
  buildDiscountBreakdown,
  describeOrderPromotionChange,
  priceFallbackNote,
  promotionMethodOf,
  readLineDiscount,
  readOrderPromotion,
} from '../saleDiscounts'

// Handoff 43 §1 example: 200 + 500 + 260 + 0 = 960.
const exampleSale = {
  subtotalCents: 3300,
  discountCents: 960,
  totalCents: 2340,
  appliedOrderPromotion: {
    promotionId: 'promo-order',
    discountType: 'percentage',
    discountValue: 10,
    discountAmountCents: 260,
    discountTitle: 'Buen Fin 10%',
  },
  unattributedDiscountCents: 0,
  items: [
    {
      productName: 'Croqueta',
      quantity: 2,
      appliedPromotion: { promotionId: 'p1', title: '10% en croquetas', discountCents: 200 },
    },
    {
      productName: 'Juguete',
      quantity: 2,
      rewardKind: 'buy_x_get_y',
      appliedPromotion: { promotionId: 'p2', title: '2x1 en juguetes', discountCents: 500 },
    },
    { productName: 'Arena', quantity: 1, appliedPromotion: null },
  ],
}

describe('readLineDiscount', () => {
  it('reads a product promotion with its title and whole-line amount', () => {
    expect(readLineDiscount(exampleSale.items[0])).toMatchObject({
      kind: 'promotion',
      title: '10% en croquetas',
      cents: 200,
      promotionId: 'p1',
    })
  })

  it('reads a «compra X lleva Y» line as the reward', () => {
    expect(readLineDiscount(exampleSale.items[1])).toMatchObject({ kind: 'reward', title: '2x1 en juguetes', cents: 500 })
  })

  it('reads a cashier discount (promotionId null) as manual, never as a promotion', () => {
    const manual = readLineDiscount({ appliedPromotion: { promotionId: null, title: 'Cortesía', discountCents: 300 } })
    expect(manual).toMatchObject({ kind: 'manual', title: 'Cortesía', cents: 300 })
    expect(readLineDiscount({ appliedPromotion: { promotionId: null, title: null, discountCents: 300 } })).toMatchObject({
      kind: 'manual',
      title: 'Descuento manual',
    })
  })

  it('null = no discount; absent = old draft (undefined); junk never yields an empty badge', () => {
    expect(readLineDiscount({ appliedPromotion: null })).toBeNull()
    expect(readLineDiscount({})).toBeUndefined()
    expect(readLineDiscount({ appliedPromotion: { promotionId: 'p', title: 'X', discountCents: 0 } })).toBeNull()
    expect(readLineDiscount({ appliedPromotion: 'oops' })).toBeNull()
    expect(readLineDiscount(null)).toBeUndefined()
  })

  it('an untitled promotion reads «Promoción sin nombre»', () => {
    expect(readLineDiscount({ appliedPromotion: { promotionId: 'p', title: '  ', discountCents: 100 } })?.title).toBe(
      'Promoción sin nombre',
    )
  })
})

// T4g (L20, handoff 43 §method): how the promotion got onto the draft decides the ✕.
describe('promotion `method`', () => {
  it('reads MANUAL / AUTOMATIC / null on a line and on the order promotion', () => {
    expect(
      readLineDiscount({ appliedPromotion: { promotionId: 'p', title: 'X', discountCents: 100, method: 'MANUAL' } })?.method,
    ).toBe('MANUAL')
    expect(
      readLineDiscount({ appliedPromotion: { promotionId: 'p', title: 'X', discountCents: 100, method: 'AUTOMATIC' } })
        ?.method,
    ).toBe('AUTOMATIC')
    expect(
      readLineDiscount({ appliedPromotion: { promotionId: null, title: 'Cortesía', discountCents: 100, method: null } })
        ?.method,
    ).toBeNull()
    expect(readOrderPromotion({ appliedOrderPromotion: { promotionId: 'o', method: 'MANUAL' } })?.method).toBe('MANUAL')
  })

  it('an old draft without `method` (or junk) reads undefined, so the old rule applies', () => {
    expect(readLineDiscount({ appliedPromotion: { promotionId: 'p', title: 'X', discountCents: 100 } })?.method).toBeUndefined()
    expect(
      readLineDiscount({ appliedPromotion: { promotionId: 'p', title: 'X', discountCents: 100, method: 'oops' } })?.method,
    ).toBeUndefined()
    expect(readOrderPromotion({ appliedOrderPromotion: { promotionId: 'o' } })?.method).toBeUndefined()
  })

  it('the breakdown order row carries the method', () => {
    const { rows } = buildDiscountBreakdown({
      discountCents: 500,
      unattributedDiscountCents: 0,
      appliedOrderPromotion: { promotionId: 'o', discountAmountCents: 500, discountTitle: 'Bienvenida', method: 'AUTOMATIC' },
      items: [],
    })
    expect(rows[0]).toMatchObject({ kind: 'order', promotionId: 'o', method: 'AUTOMATIC' })
  })

  it('promotionMethodOf finds the method of an applied promotion on the order or a line', () => {
    const sale = {
      appliedOrderPromotion: { promotionId: 'o', method: 'AUTOMATIC' },
      items: [
        { appliedPromotion: { promotionId: 'm', title: 'Manual', discountCents: 100, method: 'MANUAL' } },
        { promotionId: 'legacy', discountTitle: 'Vieja' },
      ],
    }
    expect(promotionMethodOf(sale, 'o')).toBe('AUTOMATIC')
    expect(promotionMethodOf(sale, 'm')).toBe('MANUAL')
    expect(promotionMethodOf(sale, 'legacy')).toBeUndefined()
    expect(promotionMethodOf(sale, 'missing')).toBeUndefined()
    expect(promotionMethodOf(null, 'o')).toBeUndefined()
  })
})

describe('priceFallbackNote', () => {
  it('says which list had no price and which one priced the line', () => {
    expect(
      priceFallbackNote({
        priceFallback: { requestedPriceListId: 'l1', requestedPriceListName: 'Mayoreo', usedPriceListName: 'PUBLICO' },
      }),
    ).toBe('Sin precio en Mayoreo: se usa PUBLICO')
  })

  it('no note without the field, with null, or with missing names', () => {
    expect(priceFallbackNote({})).toBeNull()
    expect(priceFallbackNote({ priceFallback: null })).toBeNull()
    expect(priceFallbackNote({ priceFallback: { requestedPriceListName: '', usedPriceListName: 'PUBLICO' } })).toBeNull()
  })
})

describe('buildDiscountBreakdown', () => {
  it('one row per line promotion, the order promotion with its value, adding up to discountCents', () => {
    const breakdown = buildDiscountBreakdown(exampleSale)
    expect(breakdown.rows.map((row) => [row.title, row.cents])).toEqual([
      ['10% en croquetas', 200],
      ['2x1 en juguetes', 500],
      ['Buen Fin 10% · 10 %', 260],
    ])
    expect(breakdown.rows.reduce((sum, row) => sum + row.cents, 0)).toBe(960)
    expect(breakdown.totalCents).toBe(960)
    expect(breakdown.summary).toBe('Descuentos · 3 promociones')
    expect(breakdown.rows[2]).toMatchObject({ kind: 'order', detail: 'Promoción de la venta', promotionId: 'promo-order' })
  })

  it('groups lines of the same promotion by title and sums them', () => {
    const sale = {
      discountCents: 500,
      unattributedDiscountCents: 0,
      items: [
        { productName: 'A', appliedPromotion: { promotionId: 'p', title: 'Premios', discountCents: 200 } },
        { productName: 'B', appliedPromotion: { promotionId: 'p', title: 'Premios', discountCents: 300 } },
      ],
    }
    const { rows, summary } = buildDiscountBreakdown(sale)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ title: 'Premios', cents: 500, detail: 'Promoción de producto · A, B' })
    expect(summary).toBe('Descuentos · Premios')
  })

  it('a fixed order promotion shows its amount; manual discounts read as manual', () => {
    const { rows } = buildDiscountBreakdown({
      discountCents: 15300,
      unattributedDiscountCents: 0,
      appliedOrderPromotion: {
        promotionId: 'o',
        discountType: 'amount',
        discountValue: 15000,
        discountAmountCents: 15000,
        discountTitle: 'Buen Fin en alimento',
      },
      items: [{ productName: 'Lata', appliedPromotion: { promotionId: null, title: 'Cortesía', discountCents: 300 } }],
    })
    expect(rows.map((row) => row.title)).toEqual(['Cortesía', 'Buen Fin en alimento · $150.00'])
    expect(rows[0]).toMatchObject({ kind: 'manual', detail: 'Descuento manual · Lata' })
  })

  it('«Otros descuentos» only when unattributedDiscountCents > 0', () => {
    const base = {
      discountCents: 2100,
      items: [{ productName: 'A', appliedPromotion: { promotionId: 'p', title: 'Premios', discountCents: 2000 } }],
    }
    const withOther = buildDiscountBreakdown({ ...base, unattributedDiscountCents: 100 })
    expect(withOther.rows[withOther.rows.length - 1]).toMatchObject({ kind: 'other', title: 'Otros descuentos', cents: 100 })
    expect(withOther.summary).toBe('Descuentos · Premios y otros')

    const without = buildDiscountBreakdown({ ...base, discountCents: 2000, unattributedDiscountCents: 0 })
    expect(without.rows.some((row) => row.kind === 'other')).toBe(false)
  })

  it('an old draft without the fields still explains the whole amount as «Otros descuentos»', () => {
    const { rows, totalCents } = buildDiscountBreakdown({ discountCents: 1500, items: [{ productName: 'A' }] })
    expect(totalCents).toBe(1500)
    expect(rows).toEqual([expect.objectContaining({ kind: 'other', title: 'Otros descuentos', cents: 1500 })])
  })

  it('no discount → no rows; junk input does not throw', () => {
    expect(buildDiscountBreakdown({ discountCents: 0, items: [] }).rows).toEqual([])
    expect(() => buildDiscountBreakdown(null)).not.toThrow()
    expect(() => buildDiscountBreakdown({ items: 'x' })).not.toThrow()
  })
})

describe('describeOrderPromotionChange', () => {
  const welcome = readOrderPromotion({
    appliedOrderPromotion: {
      promotionId: 'w',
      discountType: 'percentage',
      discountValue: 5,
      discountAmountCents: 9830,
      discountTitle: 'Regalo de bienvenida para clientes registrados',
    },
  })

  it('assigning a customer that brings a promotion', () => {
    expect(describeOrderPromotionChange(null, welcome, 'assign')).toEqual({
      title: 'Se aplicó una promoción',
      description: 'Se aplicó "Regalo de bienvenida para clientes registrados" (5 %) por el cliente: −$98.30.',
    })
  })

  it('removing the customer that had the promotion', () => {
    expect(describeOrderPromotionChange(welcome, null, 'remove')).toEqual({
      title: 'Se quitó una promoción',
      description: 'Se quitó "Regalo de bienvenida para clientes registrados" (5 %) al quitar el cliente.',
    })
  })

  it('no note when the order promotion did not change', () => {
    expect(describeOrderPromotionChange(null, null, 'assign')).toBeNull()
    expect(describeOrderPromotionChange(welcome, { ...welcome!, amountCents: 100 }, 'assign')).toBeNull()
  })
})
