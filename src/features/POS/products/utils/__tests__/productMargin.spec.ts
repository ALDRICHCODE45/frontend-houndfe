import { describe, expect, it } from 'vitest'
import { computeProductMargin, netPurchaseCostCents, priceWithoutIvaCents } from '../productMargin'

// D7 (owner, PRODUCTOS-02): margin and gain are computed WITHOUT IVA. The captured sale
// price includes taxes; IVA goes to the SAT, so it never counts as gain.
const IVA_16 = { chargeProductTaxes: true, ivaRate: 'IVA_16', iepsRate: 'NO_APLICA' }

describe('priceWithoutIvaCents', () => {
  it('takes the 16 % IVA out of a price that includes it', () => {
    expect(priceWithoutIvaCents(19990, IVA_16)).toBe(17233)
  })

  it('leaves the price as is when the product does not charge taxes', () => {
    expect(priceWithoutIvaCents(19990, { ...IVA_16, chargeProductTaxes: false })).toBe(19990)
  })

  it('leaves the price as is for 0 % and exempt IVA', () => {
    expect(priceWithoutIvaCents(19990, { ...IVA_16, ivaRate: 'IVA_0' })).toBe(19990)
    expect(priceWithoutIvaCents(19990, { ...IVA_16, ivaRate: 'IVA_EXENTO' })).toBe(19990)
  })

  it('uses 8 % for the border IVA', () => {
    expect(priceWithoutIvaCents(10800, { ...IVA_16, ivaRate: 'IVA_8' })).toBe(10000)
  })
})

describe('computeProductMargin', () => {
  it('compares the price without IVA with the net cost (audit example)', () => {
    // $100.00 net cost, $199.90 with 16 % IVA → $172.33 without IVA → gain $72.33, 42 %.
    expect(computeProductMargin({ priceCents: 19990, netCostCents: 10000, taxes: IVA_16 }))
      .toEqual({ amountCents: 7233, percent: 42 })
  })

  it('gives a negative gain when the price without IVA does not cover the cost', () => {
    expect(computeProductMargin({ priceCents: 11000, netCostCents: 10000, taxes: IVA_16 }))
      .toEqual({ amountCents: -517, percent: -5 })
  })

  it('is unknown without a cost (PRODUCTOS-16: never «100 %»)', () => {
    expect(computeProductMargin({ priceCents: 12000, netCostCents: 0, taxes: IVA_16 })).toBeNull()
  })

  it('is unknown without a price', () => {
    expect(computeProductMargin({ priceCents: 0, netCostCents: 10000, taxes: IVA_16 })).toBeNull()
  })
})

// Handoff 50 §8: the server margin now follows the same formula (netPrice = round(price / (1 + IVA)),
// amount = netPrice − net cost, percent = round(amount / netPrice × 100)); both must give the same figures.
describe('computeProductMargin agrees with the server margin (handoff 50 §8, 61 §S6)', () => {
  it.each([
    ['Público $199.90, IVA 16 %', 19990, IVA_16, { amountCents: 7233, percent: 42 }],
    ['Mayoreo $180.00, IVA 16 %', 18000, IVA_16, { amountCents: 5517, percent: 36 }],
    ['IVA 0 %: unchanged', 19990, { ...IVA_16, ivaRate: 'IVA_0' }, { amountCents: 9990, percent: 50 }],
    ['no product taxes: price is already net', 19990, { ...IVA_16, chargeProductTaxes: false }, { amountCents: 9990, percent: 50 }],
    // Handoff 61 §S6 (owner 2026-12-06): IEPS leaves the margin like IVA: price / (1 + IVA + IEPS).
    ['IVA 16 % + IEPS 8 %', 19990, { ...IVA_16, iepsRate: 'IEPS_8' }, { amountCents: 6121, percent: 38 }],
    ['Mayoreo $180.00, IVA 16 % + IEPS 8 %', 18000, { ...IVA_16, iepsRate: 'IEPS_8' }, { amountCents: 4516, percent: 31 }],
    ['IVA 0 % + IEPS 8 %', 19990, { ...IVA_16, ivaRate: 'IVA_0', iepsRate: 'IEPS_8' }, { amountCents: 8509, percent: 46 }],
    ['IEPS 0 % keeps the IVA-only figures', 19990, { ...IVA_16, iepsRate: 'IEPS_0' }, { amountCents: 7233, percent: 42 }],
    ['no product taxes ignores IEPS too', 19990, { ...IVA_16, chargeProductTaxes: false, iepsRate: 'IEPS_8' }, { amountCents: 9990, percent: 50 }],
  ])('%s', (_label, priceCents, taxes, expected) => {
    expect(computeProductMargin({ priceCents, netCostCents: 10000, taxes })).toEqual(expected)
  })
})

describe('netPurchaseCostCents', () => {
  it('keeps a net cost', () => {
    expect(netPurchaseCostCents({ mode: 'NET', valueCents: 10000, taxes: IVA_16 })).toBe(10000)
  })

  it('takes IVA and IEPS out of a gross cost, the way the server stores it', () => {
    expect(netPurchaseCostCents({ mode: 'GROSS', valueCents: 11600, taxes: IVA_16 })).toBe(10000)
    expect(netPurchaseCostCents({ mode: 'GROSS', valueCents: 12400, taxes: { ...IVA_16, iepsRate: 'IEPS_8' } })).toBe(10000)
  })

  it('takes the supplier taxes out of a gross cost even when the sale does not charge taxes (server rule)', () => {
    expect(netPurchaseCostCents({ mode: 'GROSS', valueCents: 11600, taxes: { ...IVA_16, chargeProductTaxes: false } })).toBe(10000)
  })
})
