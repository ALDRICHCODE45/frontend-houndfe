import { describe, expect, it } from 'vitest'
import { defaultSample, previewRows, sampleToPreviewBody, sampleTotalCents, type SampleDraft } from '../previewSample'
import type { SupportPolicyBody, SupportPreviewResult } from '../../interfaces/support-policy.types'

const policy: SupportPolicyBody = {
  rules: [
    { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
    { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 },
    { type: 'PERCENT_OF_COST', percent: 50 },
  ],
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const sample: SampleDraft = {
  lines: [
    { id: 'a', priceCents: 128900, quantity: 1 },
    { id: 'b', priceCents: 28900, quantity: 2 },
    { id: 'c', priceCents: 15900, quantity: 1 },
  ],
  shippingCostCents: 17680,
  zoneType: 'CARRIER_ONLY',
}

describe('preview sample → POST body (S10)', () => {
  it('sends net price and quantity per line, the cost, the zone and the draft policy', () => {
    expect(sampleToPreviewBody(sample, policy)).toEqual({
      policy,
      lines: [
        { netUnitPriceCents: 128900, quantity: 1 },
        { netUnitPriceCents: 28900, quantity: 2 },
        { netUnitPriceCents: 15900, quantity: 1 },
      ],
      shippingCostCents: 17680,
      zoneType: 'CARRIER_ONLY',
    })
    expect(sampleToPreviewBody(sample, undefined)).not.toHaveProperty('policy')
    expect(sampleTotalCents(sample)).toBe(202600)
  })

  it('an order without lines is allowed (handoff 40 §6): only the shipping cost is tested', () => {
    expect(sampleToPreviewBody({ ...sample, lines: [] }, undefined)).toEqual({ lines: [], shippingCostCents: 17680, zoneType: 'CARRIER_ONLY' })
  })

  it('is not ready with a blank price, a quantity outside 1–10,000 or a blank cost', () => {
    expect(sampleToPreviewBody({ ...sample, lines: [{ id: 'a', priceCents: 100, quantity: 10001 }] }, policy)).toBeNull()
    expect(sampleToPreviewBody({ ...sample, lines: [{ id: 'a', priceCents: 100, quantity: 10000 }] }, policy)).not.toBeNull()
    expect(sampleToPreviewBody({ ...sample, lines: [{ id: 'a', priceCents: null, quantity: 1 }] }, policy)).toBeNull()
    expect(sampleToPreviewBody({ ...sample, lines: [{ id: 'a', priceCents: 100, quantity: 0 }] }, policy)).toBeNull()
    expect(sampleToPreviewBody({ ...sample, lines: [{ id: 'a', priceCents: 100, quantity: 1.5 }] }, policy)).toBeNull()
    expect(sampleToPreviewBody({ ...sample, shippingCostCents: null }, policy)).toBeNull()
  })

  it('starts with a three-line order shipped by carrier', () => {
    expect(defaultSample().lines).toHaveLength(3)
    expect(defaultSample().zoneType).toBe('CARRIER_ONLY')
    expect(sampleTotalCents(defaultSample())).toBe(202600)
  })
})

describe('previewRows', () => {
  const result: SupportPreviewResult = {
    supportCents: 12000,
    customerChargeCents: 5680,
    winningRule: 'PER_PIECE',
    breakdown: [
      { type: 'PER_PIECE', amountCents: 12000, applies: true },
      { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
      { type: 'PERCENT_OF_COST', amountCents: 8840, applies: true },
    ],
    cappedBy: null,
    freeShippingRemainingCents: 47400,
    wouldEscalateBot: { escalate: false, reasonCode: null },
    policyVersion: null,
  }

  it('names each rule, explains it and marks the winner only', () => {
    expect(previewRows(result, policy, sample)).toEqual([
      { type: 'PER_PIECE', label: 'Por pieza', why: '1 pieza de más de $500 × $120', amountCents: 12000, applies: true, winner: true },
      { type: 'FREE_FROM_TOTAL', label: 'Envío gratis desde $2,500', why: 'No aplica: te faltan $474', amountCents: 0, applies: true, winner: false },
      { type: 'PERCENT_OF_COST', label: '50 % del costo', why: '50 % de $176.80', amountCents: 8840, applies: true, winner: false },
    ])
  })

  it('a rule out of scope says so; no winner when the support is zero', () => {
    const surcharge: SupportPreviewResult = {
      ...result,
      supportCents: 0,
      customerChargeCents: 17680,
      winningRule: null,
      breakdown: [{ type: 'PER_PIECE', amountCents: 0, applies: false }],
    }
    expect(previewRows(surcharge, policy, sample)).toEqual([
      { type: 'PER_PIECE', label: 'Por pieza', why: 'No aplica a este tipo de envío', amountCents: 0, applies: false, winner: false },
    ])
  })

  it('winningRule null (support ends at 0: FREE zone or a $0 cap) marks no winner even with amounts in the breakdown', () => {
    const free: SupportPreviewResult = { ...result, supportCents: 0, customerChargeCents: 0, winningRule: null, freeShippingRemainingCents: null }
    expect(previewRows(free, policy, sample).some((row) => row.winner)).toBe(false)
  })
})
