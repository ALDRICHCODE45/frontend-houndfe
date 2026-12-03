// Shipping support policy T3 (S3, S4, S7, S8; handoff 41 §1, §4): the `support` block decoder,
// its Spanish labels and the client-side preview of a manager preset (owner option B).
import { describe, expect, it } from 'vitest'
import {
  chargePresetLabel,
  freeShippingUpsellText,
  presetChargePreview,
  readShippingSupport,
  supportCapText,
  supportRuleLabel,
  supportRuleNote,
  supportRowLabel,
} from '../shippingSupport'

describe('readShippingSupport (lenient)', () => {
  it('reads the block as the backend sends it', () => {
    expect(
      readShippingSupport({
        policyVersion: 3,
        breakdown: [
          { type: 'PER_PIECE', amountCents: 24000, applies: true },
          { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: false },
        ],
        winningRule: 'PER_PIECE',
        cappedBy: 'COST',
        freeShippingRemainingCents: 30000,
      }),
    ).toEqual({
      policyVersion: 3,
      breakdown: [
        { type: 'PER_PIECE', amountCents: 24000, applies: true },
        { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: false },
      ],
      winningRule: 'PER_PIECE',
      cappedBy: 'COST',
      freeShippingRemainingCents: 30000,
    })
  })

  it('is null for a pre-policy quote (null / absent / not an object)', () => {
    expect(readShippingSupport(null)).toBeNull()
    expect(readShippingSupport(undefined)).toBeNull()
    expect(readShippingSupport('x')).toBeNull()
    expect(readShippingSupport([])).toBeNull()
  })

  it('fills missing keys with null / [] and drops malformed breakdown rows', () => {
    expect(
      readShippingSupport({
        breakdown: [{ type: 'PER_PIECE', amountCents: 12000 }, { type: 7 }, 'x', { type: 'FIXED_PER_ORDER', amountCents: '5' }],
        winningRule: 'PER_PIECE',
      }),
    ).toEqual({
      policyVersion: null,
      breakdown: [{ type: 'PER_PIECE', amountCents: 12000, applies: true }],
      winningRule: 'PER_PIECE',
      cappedBy: null,
      freeShippingRemainingCents: null,
    })
  })
})

describe('support labels', () => {
  it('names every rule type in Spanish and keeps an unknown one readable', () => {
    expect(supportRuleLabel('PER_PIECE')).toBe('Por pieza')
    expect(supportRuleLabel('FREE_FROM_TOTAL')).toBe('Envío gratis por total del pedido')
    expect(supportRuleLabel('PERCENT_OF_COST')).toBe('% del envío')
    expect(supportRuleLabel('FIXED_PER_ORDER')).toBe('Monto fijo')
    expect(supportRuleLabel('NONE')).toBe('Sin apoyo')
    expect(supportRuleLabel('LOYALTY')).toBe('Otra regla')
  })

  it('says why the support was capped', () => {
    expect(supportCapText('COST')).toBe('limitado al costo del envío')
    expect(supportCapText('MAX_PER_ORDER')).toBe('limitado por el tope por pedido')
    expect(supportCapText(null)).toBeNull()
    expect(supportCapText('OTHER')).toBeNull()
  })

  it('upsell only when something is missing for free shipping', () => {
    expect(freeShippingUpsellText(47400)).toBe('Te faltan $474.00 para envío gratis')
    expect(freeShippingUpsellText(0)).toBeNull()
    expect(freeShippingUpsellText(null)).toBeNull()
    expect(freeShippingUpsellText(undefined)).toBeNull()
  })

  it('labels a preset adjustment', () => {
    expect(chargePresetLabel('FREE', null)).toBe('Envío gratis')
    expect(chargePresetLabel('PERCENT', 50)).toBe('50 % de apoyo')
    expect(chargePresetLabel('AMOUNT', 10000)).toBe('Apoyo de $100.00')
    expect(chargePresetLabel('DEFAULT', null)).toBe('Volver al predeterminado')
    expect(chargePresetLabel('MAGIC', null)).toBeNull()
    expect(chargePresetLabel(null, null)).toBeNull()
  })
})

describe('presetChargePreview (owner B: presets apply only to the shipping cost)', () => {
  const fedex = { costCents: 30000, insuranceCents: 0, computedCents: 6000 }
  const estafeta = { costCents: 15000, insuranceCents: 2500, computedCents: 2500 }

  it('matches the handoff examples without insurance', () => {
    expect(presetChargePreview({ ...fedex, preset: 'PERCENT', value: 50 })).toBe(15000)
    expect(presetChargePreview({ ...fedex, preset: 'AMOUNT', value: 10000 })).toBe(20000)
    expect(presetChargePreview({ ...fedex, preset: 'FREE', value: null })).toBe(0)
    expect(presetChargePreview({ ...fedex, preset: 'DEFAULT', value: null })).toBe(6000)
  })

  it('keeps the insurance charged to the customer on top', () => {
    expect(presetChargePreview({ ...estafeta, preset: 'PERCENT', value: 50 })).toBe(10000)
    expect(presetChargePreview({ ...estafeta, preset: 'AMOUNT', value: 20000 })).toBe(2500)
    expect(presetChargePreview({ ...estafeta, preset: 'FREE', value: null })).toBe(2500)
  })

  it('rounds half up and is null without a valid value', () => {
    // 17680 × 25 / 100 = 4420; 101 × 50 / 100 = 50.5 → 51
    expect(presetChargePreview({ costCents: 17680, insuranceCents: 0, computedCents: 0, preset: 'PERCENT', value: 75 })).toBe(4420)
    expect(presetChargePreview({ costCents: 101, insuranceCents: 0, computedCents: 0, preset: 'PERCENT', value: 50 })).toBe(51)
    expect(presetChargePreview({ ...fedex, preset: 'PERCENT', value: null })).toBeNull()
    expect(presetChargePreview({ ...fedex, preset: 'PERCENT', value: 0 })).toBeNull()
    expect(presetChargePreview({ ...fedex, preset: 'PERCENT', value: 101 })).toBeNull()
    expect(presetChargePreview({ ...fedex, preset: 'AMOUNT', value: -1 })).toBeNull()
  })
})

// Owner live test: «Envío gratis desde $0.00» read as if the threshold were $0. The breakdown has no
// rule parameters, so a rule that gives nothing must say why instead of showing a bare $0.00.
describe('supportRuleNote', () => {
  it('free-shipping rule that did not apply says how much is missing', () => {
    expect(supportRuleNote({ type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true }, 64500)).toBe('No aplica: te faltan $645.00')
  })
  it('a rule that gives nothing for this order says so', () => {
    expect(supportRuleNote({ type: 'PER_PIECE', amountCents: 0, applies: true }, null)).toBe('No aplica a este pedido')
  })
  it('out of scope keeps its own wording and a rule with support has no note', () => {
    expect(supportRuleNote({ type: 'PER_PIECE', amountCents: 0, applies: false }, null)).toBe('No aplica a esta entrega')
    expect(supportRuleNote({ type: 'PER_PIECE', amountCents: 12000, applies: true }, 64500)).toBeNull()
  })
})

// Backend handoff 41 §1: each breakdown row now carries `rule` with the version's parameters
// (null for quotes stored before). With it the POS names the rule as the owner wrote it.
describe('breakdown rule parameters', () => {
  const support = (rule: unknown, type = 'FREE_FROM_TOTAL', amountCents = 0) =>
    readShippingSupport({ policyVersion: 2, breakdown: [{ type, amountCents, applies: true, rule }], winningRule: null })!.breakdown[0]!

  it('decodes the rule and labels each type with its parameters', () => {
    expect(supportRowLabel(support({ minOrderTotalCents: 150000 }))).toBe('Envío gratis desde $1,500')
    expect(supportRowLabel(support({ amountCents: 12000, minUnitPriceCents: 50000, qualifyingUnits: 1 }, 'PER_PIECE', 12000))).toBe(
      '$120 por pieza de más de $500',
    )
    expect(supportRowLabel(support({ percent: 50 }, 'PERCENT_OF_COST'))).toBe('50 % del envío')
    expect(supportRowLabel(support({ amountCents: 5000 }, 'FIXED_PER_ORDER'))).toBe('Monto fijo de $50')
  })

  it('a quote without rule parameters keeps the generic label', () => {
    expect(support(null).rule).toBeUndefined()
    expect(supportRowLabel(support(null))).toBe('Envío gratis por total del pedido')
    expect(supportRowLabel(support({ minOrderTotalCents: 'x' }))).toBe('Envío gratis por total del pedido')
  })

  it('per piece says how many pieces qualified', () => {
    const row = support({ amountCents: 12000, minUnitPriceCents: 50000, qualifyingUnits: 2 }, 'PER_PIECE', 24000)
    expect(supportRuleNote(row, null)).toBe('2 piezas × $120')
    const none = support({ amountCents: 12000, minUnitPriceCents: 50000, qualifyingUnits: 0 }, 'PER_PIECE', 0)
    expect(supportRuleNote(none, null)).toBe('No aplica: ninguna pieza de más de $500')
  })
})
