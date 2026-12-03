// previewSample — the editable «Prueba con un pedido» and the reading of its
// result. A line is a net unit price (what the customer pays per piece, with
// discounts) and a quantity; the sample is sent only when complete.

import type {
  SupportPolicyBody,
  SupportPreviewBody,
  SupportPreviewResult,
  SupportRuleType,
  SupportZoneType,
} from '../interfaces/support-policy.types'
import { formatMoneyShort, ruleHeading } from './policyDraft'

export interface SampleLine {
  id: string
  priceCents: number | null
  quantity: number | null
}

export interface SampleDraft {
  lines: SampleLine[]
  shippingCostCents: number | null
  zoneType: SupportZoneType
}

export interface PreviewRow {
  type: SupportRuleType
  label: string
  why: string
  amountCents: number
  applies: boolean
  winner: boolean
}

let nextLineId = 0
export function newSampleLine(): SampleLine {
  nextLineId += 1
  return { id: `line-${nextLineId}`, priceCents: null, quantity: 1 }
}

/** One big item over $500, two mid-price items and an accessory, shipped by carrier. */
export function defaultSample(): SampleDraft {
  return {
    lines: [
      { id: 'sample-1', priceCents: 128900, quantity: 1 },
      { id: 'sample-2', priceCents: 28900, quantity: 2 },
      { id: 'sample-3', priceCents: 15900, quantity: 1 },
    ],
    shippingCostCents: 17680,
    zoneType: 'CARRIER_ONLY',
  }
}

/** Handoff 40 §6: 1–10,000 pieces per line. */
export const MAX_SAMPLE_QUANTITY = 10_000
const validQuantity = (quantity: number | null): quantity is number =>
  quantity != null && Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_SAMPLE_QUANTITY

export function sampleTotalCents(sample: SampleDraft): number {
  return sample.lines.reduce((sum, line) => sum + (line.priceCents ?? 0) * (validQuantity(line.quantity) ? line.quantity : 0), 0)
}

/**
 * The POST body, or `null` while the sample is incomplete. An order without lines is
 * allowed (only the cost is tested). Without `policy` the active version is evaluated.
 */
export function sampleToPreviewBody(sample: SampleDraft, policy: SupportPolicyBody | undefined): SupportPreviewBody | null {
  if (sample.shippingCostCents == null) return null
  const lines = []
  for (const line of sample.lines) {
    if (line.priceCents == null || !validQuantity(line.quantity)) return null
    lines.push({ netUnitPriceCents: line.priceCents, quantity: line.quantity })
  }
  return { ...(policy ? { policy } : {}), lines, shippingCostCents: sample.shippingCostCents, zoneType: sample.zoneType }
}

function rowLabel(type: SupportRuleType, policy: SupportPolicyBody | null): string {
  const rule = policy?.rules.find((candidate) => candidate.type === type)
  if (type === 'PERCENT_OF_COST' && rule?.type === 'PERCENT_OF_COST') return `${rule.percent} % del costo`
  if (rule) return ruleHeading(rule)
  return ruleHeading({ type } as never)
}

function why(row: SupportPreviewResult['breakdown'][number], result: SupportPreviewResult, policy: SupportPolicyBody | null, sample: SampleDraft): string {
  if (!row.applies) return 'No aplica a este tipo de envío'
  const rule = policy?.rules.find((candidate) => candidate.type === row.type)
  switch (rule?.type) {
    case 'PER_PIECE': {
      const pieces = sample.lines
        .filter((line) => (line.priceCents ?? 0) > rule.minUnitPriceCents)
        .reduce((sum, line) => sum + (validQuantity(line.quantity) ? line.quantity : 0), 0)
      if (pieces === 0) return `Ninguna pieza de más de ${formatMoneyShort(rule.minUnitPriceCents)}`
      return `${pieces} ${pieces === 1 ? 'pieza' : 'piezas'} de más de ${formatMoneyShort(rule.minUnitPriceCents)} × ${formatMoneyShort(rule.amountCents)}`
    }
    case 'FREE_FROM_TOTAL':
      if (row.amountCents === 0 && result.freeShippingRemainingCents != null && result.freeShippingRemainingCents > 0) {
        return `No aplica: te faltan ${formatMoneyShort(result.freeShippingRemainingCents)}`
      }
      return 'El pedido llega al monto: la tienda paga todo el envío'
    case 'PERCENT_OF_COST':
      return `${rule.percent} % de ${formatMoneyShort(sample.shippingCostCents ?? 0)}`
    case 'FIXED_PER_ORDER':
      return 'Monto fijo por pedido'
    default:
      return row.type === 'NONE' ? 'El cliente paga el envío completo' : ''
  }
}

/** One row per rule of the result, with its label, why and the winner («Gana») when there is support. */
export function previewRows(result: SupportPreviewResult, policy: SupportPolicyBody | null, sample: SampleDraft): PreviewRow[] {
  return result.breakdown.map((row) => ({
    type: row.type,
    label: rowLabel(row.type, policy),
    why: why(row, result, policy, sample),
    amountCents: row.amountCents,
    applies: row.applies,
    winner: result.supportCents > 0 && result.winningRule === row.type,
  }))
}
