// policyDraft — the editable copy of a support policy and everything derived
// from it: the PUT body, client validation, the sentences shown for each rule,
// the client diff against the active version and the rebase after a 409.
//
// The draft never holds the NONE rule: «Sin apoyo» is an empty list, sent as
// the canonical [{ type: 'NONE' }] (the backend answers 400 EMPTY to []).
// Each rule type appears at most once (DUPLICATE_TYPE), so a rule is keyed by
// its type everywhere in this module.

import type {
  PublishSupportPolicyBody,
  SupportAppliesTo,
  SupportPolicyBody,
  SupportPolicyView,
  SupportRule,
  SupportRuleKind,
} from '../interfaces/support-policy.types'

export type DraftRule =
  | { type: 'PER_PIECE'; amountCents: number | null; minUnitPriceCents: number | null }
  | { type: 'FREE_FROM_TOTAL'; minOrderTotalCents: number | null }
  | { type: 'PERCENT_OF_COST'; percent: number | null }
  | { type: 'FIXED_PER_ORDER'; amountCents: number | null }

export interface PolicyDraft {
  rules: DraftRule[]
  appliesTo: SupportAppliesTo
  maxPerOrderCents: number | null
  botEscalation: { orderTotalAboveCents: number | null; supportAboveCents: number | null }
}

export interface DraftIssue {
  /** `rule:<TYPE>:<field>`, `maxPerOrderCents` or `botEscalation.<field>`. */
  key: string
  /** Shown under the field. */
  message: string
  /** Shown in the checklist next to the save bar. */
  label: string
}

export interface DraftChange {
  key: string
  op: 'add' | 'remove' | 'change'
  label: string
  from?: string
  to: string
}

/** Order of the «Agregar regla» menu and of a rebased list's new rules. */
export const RULE_KINDS: readonly SupportRuleKind[] = ['PER_PIECE', 'FREE_FROM_TOTAL', 'PERCENT_OF_COST', 'FIXED_PER_ORDER']

export const RULE_TITLES: Record<SupportRuleKind, string> = {
  PER_PIECE: 'Por pieza',
  FREE_FROM_TOTAL: 'Envío gratis desde un monto',
  PERCENT_OF_COST: 'Porcentaje del costo de envío',
  FIXED_PER_ORDER: 'Monto fijo por pedido',
}

export const RULE_DESCRIPTIONS: Record<SupportRuleKind, string> = {
  PER_PIECE: 'Un monto por cada pieza arriba de un precio',
  FREE_FROM_TOTAL: 'La tienda paga todo el envío si el pedido llega al monto',
  PERCENT_OF_COST: 'La tienda paga una parte, p. ej. 50 %',
  FIXED_PER_ORDER: 'La misma cantidad en cada pedido con envío',
}

export const RULE_ICONS: Record<SupportRuleKind, string> = {
  PER_PIECE: 'i-lucide-tag',
  FREE_FROM_TOTAL: 'i-lucide-gift',
  PERCENT_OF_COST: 'i-lucide-percent',
  FIXED_PER_ORDER: 'i-lucide-coins',
}

/** The editable fields of each rule type (the inputs on screen). */
export const RULE_FIELDS: Record<SupportRuleKind, readonly string[]> = {
  PER_PIECE: ['amountCents', 'minUnitPriceCents'],
  FREE_FROM_TOTAL: ['minOrderTotalCents'],
  PERCENT_OF_COST: ['percent'],
  FIXED_PER_ORDER: ['amountCents'],
}

const shortMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const fullMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** `$1,500` for whole pesos, `$176.80` otherwise: the way the owner writes a rule. */
export function formatMoneyShort(cents: number): string {
  return cents % 100 === 0 ? shortMoney.format(cents / 100) : fullMoney.format(cents / 100)
}

const money = (cents: number | null) => (cents == null ? '$—' : formatMoneyShort(cents))

function copyRule(rule: DraftRule): DraftRule {
  return { ...rule }
}

export function emptyRule(type: SupportRuleKind): DraftRule {
  switch (type) {
    case 'PER_PIECE': return { type, amountCents: null, minUnitPriceCents: null }
    case 'FREE_FROM_TOTAL': return { type, minOrderTotalCents: null }
    case 'PERCENT_OF_COST': return { type, percent: null }
    case 'FIXED_PER_ORDER': return { type, amountCents: null }
  }
}

export function policyToDraft(view: Pick<SupportPolicyView, 'rules' | 'appliesTo' | 'maxPerOrderCents' | 'botEscalation'>): PolicyDraft {
  return {
    rules: view.rules.filter((rule): rule is Exclude<SupportRule, { type: 'NONE' }> => rule.type !== 'NONE').map((rule) => ({ ...rule })),
    appliesTo: { carrier: view.appliesTo.carrier, ownRouteSurcharge: view.appliesTo.ownRouteSurcharge },
    maxPerOrderCents: view.maxPerOrderCents ?? null,
    botEscalation: {
      orderTotalAboveCents: view.botEscalation?.orderTotalAboveCents ?? null,
      supportAboveCents: view.botEscalation?.supportAboveCents ?? null,
    },
  }
}

export function cloneDraft(draft: PolicyDraft): PolicyDraft {
  return {
    rules: draft.rules.map(copyRule),
    appliesTo: { ...draft.appliesTo },
    maxPerOrderCents: draft.maxPerOrderCents,
    botEscalation: { ...draft.botEscalation },
  }
}

/** The policy body of a VALID draft (see {@link validateDraft}); an empty list becomes «Sin apoyo». */
export function draftToPolicyBody(draft: PolicyDraft): SupportPolicyBody {
  const rules = draft.rules.map((rule) => ({ ...rule }) as SupportRule)
  return {
    rules: rules.length > 0 ? rules : [{ type: 'NONE' }],
    appliesTo: { ...draft.appliesTo },
    maxPerOrderCents: draft.maxPerOrderCents,
    botEscalation: { ...draft.botEscalation },
  }
}

export function toPublishBody(draft: PolicyDraft, expectedVersion: number, note: string): PublishSupportPolicyBody {
  const trimmed = note.trim()
  return { expectedVersion, ...(trimmed ? { note: trimmed } : {}), ...draftToPolicyBody(draft) }
}

/** Amounts are integer cents up to $1,000,000 (handoff 40 §2). */
export const MAX_AMOUNT_CENTS = 100_000_000
const TOO_BIG = 'El monto máximo es $1,000,000.'

const positive = (value: number | null) => value != null && Number.isInteger(value) && value > 0
const tooBig = (value: number | null) => value != null && value > MAX_AMOUNT_CENTS

export function validateDraft(draft: PolicyDraft): DraftIssue[] {
  const issues: DraftIssue[] = []
  const add = (key: string, message: string, label: string) => issues.push({ key, message, label })
  const checkMax = (key: string, value: number | null, label: string) => {
    if (tooBig(value) && !issues.some((issue) => issue.key === key)) add(key, TOO_BIG, `${label}: hasta $1,000,000`)
  }
  for (const rule of draft.rules) {
    const key = (field: string) => `rule:${rule.type}:${field}`
    const values = rule as unknown as Record<string, number | null>
    for (const field of RULE_FIELDS[rule.type]) {
      if (field !== 'percent') checkMax(key(field), values[field] ?? null, RULE_TITLES[rule.type])
    }
    switch (rule.type) {
      case 'PER_PIECE':
        if (!positive(rule.amountCents)) add(key('amountCents'), 'Escribe un monto por pieza mayor a $0.', 'Por pieza: monto mayor a $0')
        if (rule.minUnitPriceCents == null || rule.minUnitPriceCents < 0) {
          add(key('minUnitPriceCents'), 'Escribe el precio mínimo por pieza (puede ser $0).', 'Por pieza: precio mínimo')
        }
        break
      case 'FREE_FROM_TOTAL':
        if (!positive(rule.minOrderTotalCents)) add(key('minOrderTotalCents'), 'Escribe un monto del pedido mayor a $0.', 'Envío gratis: monto mayor a $0')
        break
      case 'PERCENT_OF_COST':
        if (rule.percent == null || !Number.isInteger(rule.percent) || rule.percent < 1 || rule.percent > 100) {
          add(key('percent'), 'Escribe un porcentaje de 1 a 100.', 'Porcentaje: de 1 a 100')
        }
        break
      case 'FIXED_PER_ORDER':
        if (!positive(rule.amountCents)) add(key('amountCents'), 'Escribe un monto por pedido mayor a $0.', 'Monto fijo: mayor a $0')
        break
    }
  }
  checkMax('maxPerOrderCents', draft.maxPerOrderCents, 'Tope por pedido')
  checkMax('botEscalation.orderTotalAboveCents', draft.botEscalation.orderTotalAboveCents, 'Chatbot, pedido')
  checkMax('botEscalation.supportAboveCents', draft.botEscalation.supportAboveCents, 'Chatbot, apoyo')
  if (draft.maxPerOrderCents != null && !positive(draft.maxPerOrderCents)) {
    add('maxPerOrderCents', 'El tope debe ser mayor a $0, o déjalo vacío para no tener tope.', 'Tope por pedido: mayor a $0 o vacío')
  }
  const bot = 'Escribe un monto mayor a $0, o déjalo vacío para que nunca pase.'
  if (draft.botEscalation.orderTotalAboveCents != null && !positive(draft.botEscalation.orderTotalAboveCents)) {
    add('botEscalation.orderTotalAboveCents', bot, 'Chatbot, pedido: mayor a $0 o vacío')
  }
  if (draft.botEscalation.supportAboveCents != null && !positive(draft.botEscalation.supportAboveCents)) {
    add('botEscalation.supportAboveCents', bot, 'Chatbot, apoyo: mayor a $0 o vacío')
  }
  return issues
}

type AnyRule = DraftRule | SupportRule

/** The rule as the owner says it: «$120 por cada pieza con precio final mayor a $500». */
export function ruleSentence(rule: AnyRule): string {
  switch (rule.type) {
    case 'PER_PIECE': return `${money(rule.amountCents)} por cada pieza con precio final mayor a ${money(rule.minUnitPriceCents)}`
    case 'FREE_FROM_TOTAL': return `Envío gratis si el pedido llega a ${money(rule.minOrderTotalCents)}`
    case 'PERCENT_OF_COST': return `La tienda paga el ${rule.percent ?? '—'} % del costo del envío`
    case 'FIXED_PER_ORDER': return `${money(rule.amountCents)} por pedido con envío`
    case 'NONE': return 'Sin apoyo'
  }
}

/** Row title: the type, except free shipping which names its amount. */
export function ruleHeading(rule: AnyRule): string {
  if (rule.type === 'NONE') return 'Sin apoyo'
  if (rule.type === 'FREE_FROM_TOTAL' && rule.minOrderTotalCents != null) return `Envío gratis desde ${formatMoneyShort(rule.minOrderTotalCents)}`
  return RULE_TITLES[rule.type]
}

function sameRule(a: DraftRule, b: DraftRule): boolean {
  if (a.type !== b.type) return false
  const left = a as unknown as Record<string, unknown>
  const right = b as unknown as Record<string, unknown>
  return RULE_FIELDS[a.type].every((field) => Object.is(left[field] ?? null, right[field] ?? null))
}

const yesNo = (value: boolean) => (value ? 'Sí' : 'No')
const limit = (cents: number | null, empty: string) => (cents == null ? empty : formatMoneyShort(cents))

/** What the draft changes against the base (the active version), in the order of the screen. */
export function draftChanges(base: PolicyDraft, draft: PolicyDraft): DraftChange[] {
  const changes: DraftChange[] = []
  const baseByType = new Map(base.rules.map((rule) => [rule.type, rule]))
  const draftByType = new Map(draft.rules.map((rule) => [rule.type, rule]))
  for (const rule of base.rules) {
    const next = draftByType.get(rule.type)
    if (!next) changes.push({ key: `rule:${rule.type}`, op: 'remove', label: 'Se quita la regla', to: ruleSentence(rule) })
    else if (!sameRule(rule, next)) {
      changes.push({ key: `rule:${rule.type}`, op: 'change', label: RULE_TITLES[rule.type], from: ruleSentence(rule), to: ruleSentence(next) })
    }
  }
  for (const rule of draft.rules) {
    if (!baseByType.has(rule.type)) changes.push({ key: `rule:${rule.type}`, op: 'add', label: 'Regla nueva', to: ruleSentence(rule) })
  }
  const field = (key: string, label: string, from: string, to: string) => {
    if (from !== to) changes.push({ key, op: 'change', label, from, to })
  }
  field('appliesTo.carrier', 'Aplica a paquetería', yesNo(base.appliesTo.carrier), yesNo(draft.appliesTo.carrier))
  field('appliesTo.ownRouteSurcharge', 'Aplica al recargo de reparto propio', yesNo(base.appliesTo.ownRouteSurcharge), yesNo(draft.appliesTo.ownRouteSurcharge))
  field('maxPerOrderCents', 'Tope por pedido', limit(base.maxPerOrderCents, 'Sin tope'), limit(draft.maxPerOrderCents, 'Sin tope'))
  field(
    'botEscalation.orderTotalAboveCents',
    'Chatbot pasa a una persona si el pedido supera',
    limit(base.botEscalation.orderTotalAboveCents, 'Nunca'),
    limit(draft.botEscalation.orderTotalAboveCents, 'Nunca'),
  )
  field(
    'botEscalation.supportAboveCents',
    'Chatbot pasa a una persona si el apoyo supera',
    limit(base.botEscalation.supportAboveCents, 'Nunca'),
    limit(draft.botEscalation.supportAboveCents, 'Nunca'),
  )
  return changes
}

/** True when the rule is new or edited against the base: the «Sin publicar» marker. */
export function ruleIsUnpublished(base: PolicyDraft, rule: DraftRule): boolean {
  const previous = base.rules.find((candidate) => candidate.type === rule.type)
  return !previous || !sameRule(previous, rule)
}

/**
 * Applies my changes (base → mine) on top of a newer version (theirs): per rule
 * type and per field, what I changed wins; what I did not touch takes theirs.
 */
export function rebaseDraft(base: PolicyDraft, mine: PolicyDraft, theirs: PolicyDraft): PolicyDraft {
  const baseByType = new Map(base.rules.map((rule) => [rule.type, rule]))
  const mineByType = new Map(mine.rules.map((rule) => [rule.type, rule]))
  const theirsByType = new Map(theirs.rules.map((rule) => [rule.type, rule]))
  const touched = (type: SupportRuleKind) => {
    const before = baseByType.get(type)
    const after = mineByType.get(type)
    if (!before || !after) return before !== after
    return !sameRule(before, after)
  }
  const rules: DraftRule[] = []
  for (const rule of theirs.rules) {
    if (!touched(rule.type)) rules.push(copyRule(rule))
    else {
      const mineRule = mineByType.get(rule.type)
      if (mineRule) rules.push(copyRule(mineRule))
    }
  }
  for (const rule of mine.rules) {
    if (!theirsByType.has(rule.type) && touched(rule.type)) rules.push(copyRule(rule))
  }
  const pick = <T>(b: T, m: T, t: T): T => (m !== b ? m : t)
  return {
    rules,
    appliesTo: {
      carrier: pick(base.appliesTo.carrier, mine.appliesTo.carrier, theirs.appliesTo.carrier),
      ownRouteSurcharge: pick(base.appliesTo.ownRouteSurcharge, mine.appliesTo.ownRouteSurcharge, theirs.appliesTo.ownRouteSurcharge),
    },
    maxPerOrderCents: pick(base.maxPerOrderCents, mine.maxPerOrderCents, theirs.maxPerOrderCents),
    botEscalation: {
      orderTotalAboveCents: pick(base.botEscalation.orderTotalAboveCents, mine.botEscalation.orderTotalAboveCents, theirs.botEscalation.orderTotalAboveCents),
      supportAboveCents: pick(base.botEscalation.supportAboveCents, mine.botEscalation.supportAboveCents, theirs.botEscalation.supportAboveCents),
    },
  }
}
