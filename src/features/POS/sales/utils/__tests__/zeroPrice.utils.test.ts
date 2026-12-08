// zero-price-lines T2 (S3, S6): which line needs a manager or a price, and the honest cart copy.
import { describe, expect, it } from 'vitest'
import type { SaleItem } from '../../interfaces/sale.types'
import { saleLineLabel, zeroPriceBlockMessage, zeroPriceItems, zeroPriceLineState } from '../zeroPrice.utils'

function line(overrides: Partial<SaleItem> = {}): SaleItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    variantId: 'var-1',
    productName: 'Arnés Acolchado para Paseo',
    variantName: 'Mediano',
    quantity: 1,
    unitPriceCents: 0,
    unitPriceCurrency: 'MXN',
    ...overrides,
  }
}

describe('saleLineLabel', () => {
  it('joins product and variant with « · »', () => {
    expect(saleLineLabel(line())).toBe('Arnés Acolchado para Paseo · Mediano')
    expect(saleLineLabel(line({ variantName: null }))).toBe('Arnés Acolchado para Paseo')
  })
})

describe('zeroPriceLineState', () => {
  it('a catalog line at $0.00 with nothing else needs an action', () => {
    expect(zeroPriceLineState(line())).toEqual({ kind: 'unpriced' })
  })

  it('a priced line, a manual price, a reward and a 100 % manual discount are not unpriced', () => {
    expect(zeroPriceLineState(line({ unitPriceCents: 38900 }))).toEqual({ kind: 'priced' })
    expect(zeroPriceLineState(line({ priceSource: 'custom', customPriceCents: 0 }))).toEqual({ kind: 'priced' })
    expect(zeroPriceLineState(line({ rewardKind: 'buy_x_get_y' }))).toEqual({ kind: 'priced' })
    expect(zeroPriceLineState(line({ prePriceCentsBeforeDiscount: 38900, discountType: 'percentage', discountValue: 100 }))).toEqual({
      kind: 'priced',
    })
  })

  it('a line the charge reported as LINE_PRICE_MISSING is unpriced even with an old price', () => {
    expect(zeroPriceLineState(line({ unitPriceCents: 1000 }), { missing: true })).toEqual({ kind: 'unpriced' })
  })

  it('a held approval shows who approved', () => {
    expect(zeroPriceLineState(line(), { heldApproverName: 'Gerente Uno' })).toEqual({
      kind: 'unpriced-held',
      approverName: 'Gerente Uno',
    })
  })

  it('reads the backend flags: gift and unpriced_approved', () => {
    const gift = line({
      unitPriceCents: 0,
      prePriceCentsBeforeDiscount: 38900,
      zeroPriceApproval: { kind: 'gift', approverUserId: 'm', approverName: 'Gerente Uno', reason: null },
    })
    expect(zeroPriceLineState(gift)).toEqual({ kind: 'gift', approverName: 'Gerente Uno' })
    const approved = line({
      zeroPriceApproval: { kind: 'unpriced_approved', approverUserId: 'm', approverName: 'Gerente Uno', reason: null },
    })
    expect(zeroPriceLineState(approved)).toEqual({ kind: 'unpriced-approved', approverName: 'Gerente Uno' })
  })
})

describe('zeroPriceItems', () => {
  it('never lists gifted or approved lines', () => {
    const gift = line({
      id: 'g',
      zeroPriceApproval: { kind: 'gift', approverUserId: 'm', approverName: 'G', reason: null },
    })
    expect(zeroPriceItems([gift, line({ id: 'u' })]).map((item) => item.id)).toEqual(['u'])
  })
})

describe('zeroPriceBlockMessage (S6: the note never promises what the screen cannot do)', () => {
  it('names the one line and points to its actions', () => {
    expect(zeroPriceBlockMessage([line()])).toBe(
      'Arnés Acolchado para Paseo · Mediano no tiene precio. En su línea puedes pedir autorización para venderlo en $0.00 o cambiar su precio.',
    )
  })

  it('counts several lines', () => {
    expect(zeroPriceBlockMessage([line(), line({ id: 'b', productName: 'Collar', variantName: null })])).toBe(
      '2 productos no tienen precio, como Arnés Acolchado para Paseo · Mediano. En cada línea puedes pedir autorización para venderlo en $0.00 o cambiar su precio.',
    )
  })

  it('is null when nothing needs an action', () => {
    expect(zeroPriceBlockMessage([line({ unitPriceCents: 100 })])).toBeNull()
  })

  it('never mentions the old promise', () => {
    expect(zeroPriceBlockMessage([line()])).not.toContain('pide autorización de un gerente')
  })
})
