/**
 * Shipping support policy («apoyo de envío», handoff 41): the lenient decoder of the `support`
 * block, its Spanish labels (México, tú) and the client-side preview of a manager preset.
 * The preview follows owner option B (presets apply only to the shipping cost; the insurance
 * charged to the customer stays on top); after saving, the backend's value is what shows. Pure.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatMoneyShort } from '@/features/shipping/support-policy/utils/policyDraft'
import type { ShippingChargePreset, ShippingSupport, SupportBreakdownItem, SupportRuleParams } from '../interfaces/pos-order.types'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

const numberOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const stringOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

const RULE_PARAM_KEYS = ['amountCents', 'minUnitPriceCents', 'qualifyingUnits', 'minOrderTotalCents', 'percent'] as const

/** Lenient: keeps only finite numeric parameters; `null` when there is none (old quotes). */
function readRuleParams(value: unknown): SupportRuleParams | null {
  const record = asRecord(value)
  if (!record) return null
  const params: SupportRuleParams = {}
  for (const key of RULE_PARAM_KEYS) {
    const number = numberOrNull(record[key])
    if (number !== null) params[key] = number
  }
  return Object.keys(params).length ? params : null
}

function readBreakdownItem(value: unknown): SupportBreakdownItem[] {
  const record = asRecord(value)
  const amountCents = numberOrNull(record?.amountCents)
  if (!record || typeof record.type !== 'string' || amountCents === null) return []
  const rule = readRuleParams(record.rule)
  return [{ type: record.type, amountCents, applies: record.applies !== false, ...(rule ? { rule } : {}) }]
}

/**
 * The `support` block as the screens read it, or `null` for a pre-policy quote (absent, `null`
 * or not an object). Missing keys read as `null` / `[]`; a malformed rule row is dropped.
 */
export function readShippingSupport(value: unknown): ShippingSupport | null {
  const record = asRecord(value)
  if (!record) return null
  return {
    policyVersion: numberOrNull(record.policyVersion),
    breakdown: Array.isArray(record.breakdown) ? record.breakdown.flatMap(readBreakdownItem) : [],
    winningRule: stringOrNull(record.winningRule),
    cappedBy: stringOrNull(record.cappedBy),
    freeShippingRemainingCents: numberOrNull(record.freeShippingRemainingCents),
  }
}

const RULE_LABELS: Record<string, string> = {
  NONE: 'Sin apoyo',
  PER_PIECE: 'Por pieza',
  // The breakdown has no rule parameters (no threshold), so never «Envío gratis desde» + an amount.
  FREE_FROM_TOTAL: 'Envío gratis por total del pedido',
  PERCENT_OF_COST: '% del envío',
  FIXED_PER_ORDER: 'Monto fijo',
}

export function supportRuleLabel(type: string): string {
  return RULE_LABELS[type] ?? 'Otra regla'
}

/**
 * The rule as the owner wrote it («Envío gratis desde $1,500») when the row carries its parameters;
 * otherwise the generic label (quotes stored before handoff 41 §1 bring `rule: null`).
 */
export function supportRowLabel(row: Pick<SupportBreakdownItem, 'type' | 'rule'>): string {
  const rule = row.rule
  if (row.type === 'PER_PIECE' && rule?.amountCents != null && rule.minUnitPriceCents != null) {
    return `${formatMoneyShort(rule.amountCents)} por pieza de más de ${formatMoneyShort(rule.minUnitPriceCents)}`
  }
  if (row.type === 'FREE_FROM_TOTAL' && rule?.minOrderTotalCents != null) {
    return `Envío gratis desde ${formatMoneyShort(rule.minOrderTotalCents)}`
  }
  if (row.type === 'PERCENT_OF_COST' && rule?.percent != null) return `${rule.percent} % del envío`
  if (row.type === 'FIXED_PER_ORDER' && rule?.amountCents != null) return `Monto fijo de ${formatMoneyShort(rule.amountCents)}`
  return supportRuleLabel(row.type)
}

/**
 * Why a rule gives nothing, so a bare «$0.00» is never read as a threshold (owner live test).
 * `null` when the rule gives support.
 */
export function supportRuleNote(
  row: { type: string; amountCents: number; applies: boolean; rule?: SupportRuleParams | null },
  freeShippingRemainingCents: number | null | undefined,
): string | null {
  if (!row.applies) return 'No aplica a esta entrega'
  const rule = row.rule
  if (row.type === 'PER_PIECE' && rule?.qualifyingUnits != null && rule.amountCents != null && rule.minUnitPriceCents != null) {
    if (rule.qualifyingUnits > 0) {
      return `${rule.qualifyingUnits} ${rule.qualifyingUnits === 1 ? 'pieza' : 'piezas'} × ${formatMoneyShort(rule.amountCents)}`
    }
    return `No aplica: ninguna pieza de más de ${formatMoneyShort(rule.minUnitPriceCents)}`
  }
  if (row.amountCents > 0) return null
  if (row.type === 'FREE_FROM_TOTAL' && freeShippingRemainingCents != null && freeShippingRemainingCents > 0) {
    return `No aplica: te faltan ${formatCentsMXN(freeShippingRemainingCents)}`
  }
  return 'No aplica a este pedido'
}

const CAP_TEXT: Record<string, string> = {
  COST: 'limitado al costo del envío',
  MAX_PER_ORDER: 'limitado por el tope por pedido',
}

export function supportCapText(cappedBy: string | null | undefined): string | null {
  return (cappedBy && CAP_TEXT[cappedBy]) || null
}

/** Owner Q8 upsell; only when merchandise is still missing for a free-shipping rule. */
export function freeShippingUpsellText(remainingCents: number | null | undefined): string | null {
  return remainingCents != null && remainingCents > 0 ? `Te faltan ${formatCentsMXN(remainingCents)} para envío gratis` : null
}

/**
 * The smallest `FREE_FROM_TOTAL` threshold that is still unmet, for «(desde $1,500.00)»; `null` when
 * the rows carry no parameters (quotes stored before handoff 41 §1) or nothing is missing.
 */
export function freeShippingThresholdCents(support: Pick<ShippingSupport, 'breakdown' | 'freeShippingRemainingCents'> | null | undefined): number | null {
  if (!support || support.freeShippingRemainingCents == null || support.freeShippingRemainingCents <= 0) return null
  const thresholds = support.breakdown
    .filter((row) => row.type === 'FREE_FROM_TOTAL' && row.applies && row.rule?.minOrderTotalCents != null)
    .map((row) => row.rule!.minOrderTotalCents!)
  return thresholds.length ? Math.min(...thresholds) : null
}

/**
 * Board 07 notice: «Te faltan $855.90 en productos para envío gratis (desde $1,500.00)»; the threshold
 * part only when it is known. `null` when nothing is missing.
 */
export function freeShippingNoticeText(remainingCents: number | null | undefined, thresholdCents: number | null | undefined): string | null {
  if (remainingCents == null || remainingCents <= 0) return null
  const base = `Te faltan ${formatCentsMXN(remainingCents)} en productos para envío gratis`
  return thresholdCents != null && thresholdCents > 0 ? `${base} (desde ${formatCentsMXN(thresholdCents)})` : base
}

/** Why one rule gives what it gives, as a sentence (board 07 «Por qué este cobro»). */
function chargeWhyRuleText(row: SupportBreakdownItem, winner: boolean, remainingCents: number | null): string {
  const label = supportRowLabel(row)
  if (!row.applies) return `${label} — no aplica a esta entrega.`
  if (row.amountCents > 0) return `${label} — da ${formatCentsMXN(row.amountCents)}${winner ? ' y es el que se aplica' : ''}.`
  const rule = row.rule
  if (row.type === 'PER_PIECE' && rule?.minUnitPriceCents != null) {
    return `${label} — no aplica: ninguna pieza pasa de ${formatMoneyShort(rule.minUnitPriceCents)}.`
  }
  if (row.type === 'FREE_FROM_TOTAL' && remainingCents != null && remainingCents > 0) {
    return `${label} — no aplica: te faltan ${formatCentsMXN(remainingCents)}.`
  }
  return `${label} — no aplica a este pedido.`
}

export interface ChargeWhyLine {
  text: string
  muted?: boolean
}

/**
 * «Por qué este cobro» of a policy charge: one sentence per rule of the version, the cap when there
 * is one and the MAX rule. Empty for a pre-policy quote (no breakdown).
 */
export function chargeWhyLines(support: ShippingSupport | null | undefined): ChargeWhyLine[] {
  if (!support || !support.breakdown.length) return []
  const winnerIndex = support.winningRule === null ? -1 : support.breakdown.findIndex((row) => row.type === support.winningRule)
  const lines: ChargeWhyLine[] = support.breakdown.map((row, index) => ({
    text: chargeWhyRuleText(row, index === winnerIndex, support.freeShippingRemainingCents),
  }))
  const cap = supportCapText(support.cappedBy)
  if (cap) lines.push({ text: `El apoyo está ${cap}.` })
  lines.push({ text: policyMaxText(support.policyVersion), muted: true })
  return lines
}

/** «Política v3 · se da el apoyo más alto, no se suman.» */
export function policyMaxText(policyVersion: number | null | undefined): string {
  return policyVersion != null ? `Política v${policyVersion} · se da el apoyo más alto, no se suman.` : 'Se da el apoyo más alto, no se suman.'
}

/** What a manager adjustment does, after «Ajuste de gerente ·» (board 07 «Estados»). */
export function adjustmentWhyText(preset: string | null | undefined, value: number | null | undefined, chargeCents: number): string {
  switch (preset) {
    case 'FREE':
      return 'el cliente no paga envío'
    case 'PERCENT':
      if (value != null) return `la tienda paga el ${value} % del envío`
      break
    case 'AMOUNT':
      if (value != null) return `la tienda paga ${formatCentsMXN(value)} del envío`
      break
  }
  return `el cliente paga ${formatCentsMXN(chargeCents)} de envío`
}

/** How a preset adjustment reads in the summary and the sale detail; `null` when there is none. */
export function chargePresetLabel(preset: string | null | undefined, value: number | null | undefined): string | null {
  switch (preset) {
    case 'FREE':
      return 'Envío gratis'
    case 'PERCENT':
      return value != null ? `${value} % de apoyo` : '% de apoyo'
    case 'AMOUNT':
      return value != null ? `Apoyo de ${formatCentsMXN(value)}` : 'Monto de apoyo'
    case 'DEFAULT':
      return 'Volver al predeterminado'
    default:
      return null
  }
}

export const PERCENT_MIN = 1
export const PERCENT_MAX = 100
export const AMOUNT_MAX_CENTS = 100_000_000

export interface PresetPreviewInput {
  preset: ShippingChargePreset
  value: number | null
  /** The selected option's provider cost, shipping only (own route: the zone surcharge). */
  costCents: number
  /** Insurance charged to the customer (0 when absent, absorbed or own route). */
  insuranceCents: number
  /** `shippingChargeComputedCents`: the policy charge DEFAULT goes back to. */
  computedCents: number
}

/**
 * The customer charge a preset would give (handoff 41 §4 table), or `null` when the value is
 * missing / out of range. PERCENT rounds half up with integer math.
 */
export function presetChargePreview(input: PresetPreviewInput): number | null {
  const { preset, value, costCents, insuranceCents, computedCents } = input
  switch (preset) {
    case 'FREE':
      return insuranceCents
    case 'DEFAULT':
      return computedCents
    case 'PERCENT':
      if (value == null || !Number.isInteger(value) || value < PERCENT_MIN || value > PERCENT_MAX) return null
      return Math.floor((costCents * (100 - value) + 50) / 100) + insuranceCents
    case 'AMOUNT':
      if (value == null || !Number.isInteger(value) || value < 0 || value > AMOUNT_MAX_CENTS) return null
      return Math.max(0, costCents - value) + insuranceCents
    default:
      return null
  }
}
