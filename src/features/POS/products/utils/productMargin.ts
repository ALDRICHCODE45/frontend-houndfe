/**
 * Margin and gain of a sale price over the purchase cost — D7 (owner, PRODUCTOS-02):
 * «Calcularlos sin IVA», and since 2026-12-06 «Sacar el IEPS del margen, igual que el IVA»
 * (handoff 61 §S6). The captured sale price includes taxes, which are paid to the SAT, so
 * they are taken out before comparing with the net cost (same additive model as the server):
 *
 *   price without taxes = price / (1 + IVA rate + IEPS rate)   (only when the product charges taxes)
 *   gain                = price without taxes − net cost
 *   margin %            = gain / price without taxes
 *
 * Example: net cost $100.00, price $199.90 with 16 % IVA → $172.33 → gain $72.33, 42 %;
 * with 16 % IVA + 8 % IEPS → $161.21 → gain $61.21, 38 %.
 */

export interface MarginTaxes {
  chargeProductTaxes: boolean
  ivaRate: string
  iepsRate: string
}

export interface ProductMargin {
  amountCents: number
  percent: number
}

const IVA_FRACTION: Record<string, number> = { IVA_16: 0.16, IVA_8: 0.08 }

/** `IEPS_30_4` → 0.304; `NO_APLICA` and unknown codes → 0. */
function iepsFraction(code: string): number {
  const match = /^IEPS_(\d+)(?:_(\d+))?$/.exec(code)
  if (!match) return 0
  return Number(`${match[1]}.${match[2] ?? '0'}`) / 100
}

function ivaFraction(code: string): number {
  return IVA_FRACTION[code] ?? 0
}

export function priceWithoutIvaCents(priceCents: number, taxes: MarginTaxes): number {
  if (!taxes.chargeProductTaxes) return priceCents
  return Math.round(priceCents / (1 + ivaFraction(taxes.ivaRate) + iepsFraction(taxes.iepsRate)))
}

/**
 * Net purchase cost the way the server stores it (PurchaseCost value object):
 * a gross cost is divided by 1 + IVA + IEPS (the supplier's taxes, whatever the sale charges).
 */
export function netPurchaseCostCents(input: { mode: 'NET' | 'GROSS'; valueCents: number; taxes: MarginTaxes }): number {
  if (input.mode === 'NET') return Math.round(input.valueCents)
  const multiplier = 1 + ivaFraction(input.taxes.ivaRate) + iepsFraction(input.taxes.iepsRate)
  return Math.round(input.valueCents / multiplier)
}

/** `null` while the price or the cost is unknown: without a cost there is no margin to show. */
export function computeProductMargin(input: { priceCents: number; netCostCents: number; taxes: MarginTaxes }): ProductMargin | null {
  if (input.priceCents <= 0 || input.netCostCents <= 0) return null
  const netPrice = priceWithoutIvaCents(input.priceCents, input.taxes)
  if (netPrice <= 0) return null
  const amountCents = netPrice - input.netCostCents
  return { amountCents, percent: Math.round((amountCents / netPrice) * 100) }
}
