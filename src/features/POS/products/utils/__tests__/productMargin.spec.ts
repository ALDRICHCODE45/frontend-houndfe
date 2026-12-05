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
