import { describe, expect, it } from 'vitest'
import {
  draftChanges,
  draftToPolicyBody,
  emptyRule,
  formatMoneyShort,
  policyToDraft,
  rebaseDraft,
  ruleHeading,
  ruleSentence,
  toPublishBody,
  validateDraft,
  type PolicyDraft,
} from '../policyDraft'
import type { SupportPolicyView } from '../../interfaces/support-policy.types'

const view: SupportPolicyView = {
  id: 'p-2',
  version: 2,
  active: true,
  publishedAt: '2026-11-18T00:05:00.000Z',
  actor: { id: 'u-1', name: 'Patricia Gómez' },
  note: null,
  rules: [
    { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
    { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 },
  ],
  combine: 'MAX',
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const none: SupportPolicyView = { ...view, rules: [{ type: 'NONE' }] }

describe('draft ↔ PUT body (S2, S3, S4, S5)', () => {
  it('maps a policy to an editable draft and back to the same policy body', () => {
    const draft = policyToDraft(view)
    expect(draft.rules).toEqual(view.rules)
    expect(draftToPolicyBody(draft)).toEqual({
      rules: view.rules,
      appliesTo: { carrier: true, ownRouteSurcharge: true },
      maxPerOrderCents: null,
      botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
    })
  })

  it('«Sin apoyo» is an empty list in the draft and the canonical [{ type: NONE }] in the body, never []', () => {
    const draft = policyToDraft(none)
    expect(draft.rules).toEqual([])
    expect(draftToPolicyBody(draft).rules).toEqual([{ type: 'NONE' }])
    expect(draftToPolicyBody({ ...policyToDraft(view), rules: [] }).rules).toEqual([{ type: 'NONE' }])
  })

  it('the PUT body carries expectedVersion, the limits and a trimmed note only when written', () => {
    const draft: PolicyDraft = {
      ...policyToDraft(view),
      appliesTo: { carrier: true, ownRouteSurcharge: false },
      maxPerOrderCents: 30000,
      botEscalation: { orderTotalAboveCents: 500000, supportAboveCents: null },
    }
    expect(toPublishBody(draft, 2, '  Temporada alta  ')).toEqual({
      expectedVersion: 2,
      note: 'Temporada alta',
      rules: view.rules,
      appliesTo: { carrier: true, ownRouteSurcharge: false },
      maxPerOrderCents: 30000,
      botEscalation: { orderTotalAboveCents: 500000, supportAboveCents: null },
    })
    expect(toPublishBody(draft, 2, '   ')).not.toHaveProperty('note')
  })

  it('editing the draft never mutates the policy it came from', () => {
    const draft = policyToDraft(view)
    const rule = draft.rules[0]!
    if (rule.type === 'PER_PIECE') rule.amountCents = 15000
    draft.appliesTo.carrier = false
    expect(view.rules[0]).toEqual({ type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 })
    expect(view.appliesTo.carrier).toBe(true)
  })
})

describe('client validation (S2, S3, S5)', () => {
  it('a valid draft has no issues; an empty rule list (Sin apoyo) is valid', () => {
    expect(validateDraft(policyToDraft(view))).toEqual([])
    expect(validateDraft(policyToDraft(none))).toEqual([])
  })

  it('flags each wrong value under its field with a checklist label', () => {
    const draft: PolicyDraft = {
      rules: [
        { type: 'PER_PIECE', amountCents: 0, minUnitPriceCents: null },
        { type: 'PERCENT_OF_COST', percent: 150 },
        { type: 'FREE_FROM_TOTAL', minOrderTotalCents: null },
        { type: 'FIXED_PER_ORDER', amountCents: null },
      ],
      appliesTo: { carrier: true, ownRouteSurcharge: true },
      maxPerOrderCents: 0,
      botEscalation: { orderTotalAboveCents: 0, supportAboveCents: null },
    }
    const issues = validateDraft(draft)
    expect(Object.fromEntries(issues.map((issue) => [issue.key, issue.message]))).toEqual({
      'rule:PER_PIECE:amountCents': 'Escribe un monto por pieza mayor a $0.',
      'rule:PER_PIECE:minUnitPriceCents': 'Escribe el precio mínimo por pieza (puede ser $0).',
      'rule:PERCENT_OF_COST:percent': 'Escribe un porcentaje de 1 a 100.',
      'rule:FREE_FROM_TOTAL:minOrderTotalCents': 'Escribe un monto del pedido mayor a $0.',
      'rule:FIXED_PER_ORDER:amountCents': 'Escribe un monto por pedido mayor a $0.',
      maxPerOrderCents: 'El tope debe ser mayor a $0, o déjalo vacío para no tener tope.',
      'botEscalation.orderTotalAboveCents': 'Escribe un monto mayor a $0, o déjalo vacío para que nunca pase.',
    })
    expect(issues.map((issue) => issue.label)).toContain('Porcentaje: de 1 a 100')
    expect(issues.map((issue) => issue.label)).toContain('Tope por pedido: mayor a $0 o vacío')
  })

  it('a percent must be a whole number', () => {
    const issues = validateDraft({ ...policyToDraft(view), rules: [{ type: 'PERCENT_OF_COST', percent: 12.5 }] })
    expect(issues.map((issue) => issue.key)).toEqual(['rule:PERCENT_OF_COST:percent'])
    expect(validateDraft({ ...policyToDraft(view), rules: [{ type: 'PERCENT_OF_COST', percent: Number.NaN }] })).toHaveLength(1)
    expect(validateDraft({ ...policyToDraft(view), rules: [{ type: 'PERCENT_OF_COST', percent: 100 }] })).toEqual([])
  })

  it('amounts stop at $1,000,000 (100,000,000 cents, handoff 40 §2)', () => {
    const draft: PolicyDraft = {
      ...policyToDraft(view),
      rules: [{ type: 'FIXED_PER_ORDER', amountCents: 100_000_001 }],
      maxPerOrderCents: 100_000_001,
    }
    expect(validateDraft(draft).map((issue) => [issue.key, issue.message])).toEqual([
      ['rule:FIXED_PER_ORDER:amountCents', 'El monto máximo es $1,000,000.'],
      ['maxPerOrderCents', 'El monto máximo es $1,000,000.'],
    ])
    expect(validateDraft({ ...draft, rules: [{ type: 'FIXED_PER_ORDER', amountCents: 100_000_000 }], maxPerOrderCents: null })).toEqual([])
  })

  it('a minimum price of $0 per piece is allowed (every piece counts)', () => {
    expect(validateDraft({ ...policyToDraft(view), rules: [{ type: 'PER_PIECE', amountCents: 5000, minUnitPriceCents: 0 }] })).toEqual([])
  })
})

describe('sentences and the client diff (S10)', () => {
  it('writes each rule as a sentence in pesos', () => {
    expect(ruleSentence({ type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 })).toBe('$120 por cada pieza con precio final mayor a $500')
    expect(ruleSentence({ type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 })).toBe('Envío gratis si el pedido llega a $2,500')
    expect(ruleSentence({ type: 'PERCENT_OF_COST', percent: 50 })).toBe('La tienda paga el 50 % del costo del envío')
    expect(ruleSentence({ type: 'FIXED_PER_ORDER', amountCents: 8050 })).toBe('$80.50 por pedido con envío')
    expect(ruleHeading({ type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 })).toBe('Envío gratis desde $2,500')
    expect(ruleHeading({ type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 })).toBe('Por pieza')
    expect(formatMoneyShort(17680)).toBe('$176.80')
    expect(formatMoneyShort(150000)).toBe('$1,500')
  })

  it('new rules start empty so nothing is invented', () => {
    expect(emptyRule('PER_PIECE')).toEqual({ type: 'PER_PIECE', amountCents: null, minUnitPriceCents: null })
    expect(emptyRule('PERCENT_OF_COST')).toEqual({ type: 'PERCENT_OF_COST', percent: null })
  })

  it('lists what is added, removed and changed against the active version', () => {
    const base = policyToDraft(view)
    const draft: PolicyDraft = {
      rules: [
        { type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 },
        { type: 'PERCENT_OF_COST', percent: 50 },
      ],
      appliesTo: { carrier: true, ownRouteSurcharge: false },
      maxPerOrderCents: 30000,
      botEscalation: { orderTotalAboveCents: null, supportAboveCents: 50000 },
    }
    expect(draftChanges(base, draft)).toEqual([
      { key: 'rule:PER_PIECE', op: 'change', label: 'Por pieza', from: '$120 por cada pieza con precio final mayor a $500', to: '$150 por cada pieza con precio final mayor a $500' },
      { key: 'rule:FREE_FROM_TOTAL', op: 'remove', label: 'Se quita la regla', to: 'Envío gratis si el pedido llega a $2,500' },
      { key: 'rule:PERCENT_OF_COST', op: 'add', label: 'Regla nueva', to: 'La tienda paga el 50 % del costo del envío' },
      { key: 'appliesTo.ownRouteSurcharge', op: 'change', label: 'Aplica al recargo de reparto propio', from: 'Sí', to: 'No' },
      { key: 'maxPerOrderCents', op: 'change', label: 'Tope por pedido', from: 'Sin tope', to: '$300' },
      { key: 'botEscalation.supportAboveCents', op: 'change', label: 'Chatbot pasa a una persona si el apoyo supera', from: 'Nunca', to: '$500' },
    ])
    expect(draftChanges(base, policyToDraft(view))).toEqual([])
  })
})

describe('rebase on top of a newer version (409)', () => {
  it('keeps my changes and takes theirs where I did not touch', () => {
    const base = policyToDraft(view)
    const mine: PolicyDraft = { ...policyToDraft(view), rules: [...base.rules, { type: 'PERCENT_OF_COST', percent: 50 }] }
    const theirs: PolicyDraft = {
      ...policyToDraft(view),
      rules: [base.rules[0]!, { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 300000 }],
      maxPerOrderCents: 40000,
    }
    const rebased = rebaseDraft(base, mine, theirs)
    expect(rebased.rules).toEqual([
      { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
      { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 300000 },
      { type: 'PERCENT_OF_COST', percent: 50 },
    ])
    expect(rebased.maxPerOrderCents).toBe(40000)
  })

  it('mine wins where both changed; a rule I removed stays removed', () => {
    const base = policyToDraft(view)
    const mine: PolicyDraft = { ...policyToDraft(view), rules: [{ type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 }] }
    const theirs: PolicyDraft = { ...policyToDraft(view), rules: [{ type: 'PER_PIECE', amountCents: 13000, minUnitPriceCents: 50000 }, base.rules[1]!] }
    expect(rebaseDraft(base, mine, theirs).rules).toEqual([{ type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 }])
  })
})
