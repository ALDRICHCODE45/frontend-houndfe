import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type {
  RefundDeductionEntry,
  RefundDeductionInput,
  RefundDeductionKind,
  RefundDeductionsPatch,
  RefundUser,
} from '@/features/POS/sales/interfaces/pending-refund.types'

/**
 * The deductions editor model (handoff 74 §5.4, Log L2). Each item remembers what it was when the
 * editor opened (`original`, `null` for an added one) so the screen knows what changed: a changed
 * or added item needs its own reason, the whole change needs a general reason.
 *
 * Shared shape with the chatbot cancellation editor (same idea: `{gross, deductions, editable}`,
 * emits the edited list) so the parent can unify them later.
 */
export interface EditableDeduction {
  /** Stable key for the list. */
  key: string
  kind: RefundDeductionKind
  /** Cents. SHIPPING: computed by the server; PERCENT: derived from `percent`; MANUAL: typed. */
  amountCents: number
  percent: number | null
  /** MANUAL note (≤ 200). */
  note: string
  /** The reason of THIS change (asked when the item changed or was added). */
  reason: string
  /** Who applied it and when, with its reason (read only). */
  applied: { reason: string | null; byUser: RefundUser | null; at: string } | null
  original: { amountCents: number; percent: number | null; note: string } | null
}

export const MAX_DEDUCTIONS = 5
export const REASON_MAX = 500
export const NOTE_MAX = 200

let keySeed = 0
const nextKey = () => `deduction-${++keySeed}`

export function toEditableDeductions(entries: readonly RefundDeductionEntry[]): EditableDeduction[] {
  return entries.map((entry) => ({
    key: nextKey(),
    kind: entry.kind,
    amountCents: entry.amountCents,
    percent: entry.percent,
    note: entry.note ?? '',
    reason: '',
    applied: { reason: entry.reason, byUser: entry.byUser, at: entry.at },
    original: { amountCents: entry.amountCents, percent: entry.percent, note: entry.note ?? '' },
  }))
}

export function addManualDeduction(items: readonly EditableDeduction[]): EditableDeduction[] {
  return [
    ...items,
    {
      key: nextKey(),
      kind: 'MANUAL',
      amountCents: 0,
      percent: null,
      note: '',
      reason: '',
      applied: null,
      original: null,
    },
  ]
}

/** `percent` % of the gross, rounded half up to the cent (§2), in integer arithmetic. */
export function percentAmountCents(grossCents: number, percent: number): number {
  const basisPoints = Math.round(percent * 100)
  return Math.floor((grossCents * basisPoints + 5000) / 10000)
}

/** The amount an item takes from the gross as the editor shows it. */
export function deductionAmountCents(item: EditableDeduction, grossCents: number): number {
  if (item.kind === 'PERCENT' && item.percent !== null) {
    // An untouched percent keeps the server amount; an edited one is previewed.
    if (item.original && item.original.percent === item.percent) return item.original.amountCents
    return percentAmountCents(grossCents, item.percent)
  }
  return item.amountCents
}

export function deductionsTotalCents(items: readonly EditableDeduction[], grossCents: number): number {
  return items.reduce((sum, item) => sum + deductionAmountCents(item, grossCents), 0)
}

/** The item differs from what it was (an added item always does). SHIPPING cannot change. */
export function isDeductionChanged(item: EditableDeduction): boolean {
  if (!item.original) return true
  if (item.kind === 'PERCENT') return item.percent !== item.original.percent
  if (item.kind === 'MANUAL') {
    return item.amountCents !== item.original.amountCents || item.note.trim() !== item.original.note.trim()
  }
  return false
}

/** Something to send: a changed or added item, or one removed from `original`. */
export function hasDeductionChanges(
  items: readonly EditableDeduction[],
  original?: readonly RefundDeductionEntry[],
): boolean {
  const kept = items.filter((item) => item.original !== null).length
  const before = original ? original.length : kept
  return kept !== before || items.some(isDeductionChanged)
}

export interface DeductionItemErrors {
  amount?: string
  note?: string
  reason?: string
}

export interface DeductionErrors {
  reason?: string
  form?: string
  items: Record<number, DeductionItemErrors>
}

export function hasDeductionErrors(errors: DeductionErrors): boolean {
  return Boolean(errors.reason || errors.form || Object.keys(errors.items).length)
}

/** Local checks with the backend rules of §5.4 and Log L2, before any PATCH. */
export function validateDeductions(
  items: readonly EditableDeduction[],
  context: {
    grossCents: number
    settledCents: number
    reason: string
    original: readonly RefundDeductionEntry[]
  },
): DeductionErrors {
  const errors: DeductionErrors = { items: {} }
  const reason = context.reason.trim()
  if (!reason) errors.reason = 'Escribe el motivo del cambio.'
  else if (reason.length > REASON_MAX) errors.reason = `El motivo admite hasta ${REASON_MAX} caracteres.`

  items.forEach((item, index) => {
    const itemErrors: DeductionItemErrors = {}
    if (item.kind === 'PERCENT') {
      const percent = item.percent ?? 0
      if (!(percent >= 0.01 && percent <= 100)) itemErrors.amount = 'El porcentaje va de 0.01 a 100.'
    }
    if (item.kind === 'MANUAL' && !(item.amountCents >= 1)) {
      itemErrors.amount = 'El monto debe ser mayor que $0.00.'
    }
    if (item.note.trim().length > NOTE_MAX) itemErrors.note = `La nota admite hasta ${NOTE_MAX} caracteres.`
    if (isDeductionChanged(item)) {
      const itemReason = item.reason.trim()
      if (!itemReason) itemErrors.reason = 'Escribe el motivo de esta deducción.'
      else if (itemReason.length > REASON_MAX) itemErrors.reason = `El motivo admite hasta ${REASON_MAX} caracteres.`
    }
    if (Object.keys(itemErrors).length) errors.items[index] = itemErrors
  })

  if (items.length > MAX_DEDUCTIONS) {
    errors.form = `Puedes registrar hasta ${MAX_DEDUCTIONS} deducciones.`
    return errors
  }
  const total = deductionsTotalCents(items, context.grossCents)
  if (total > context.grossCents) {
    errors.form = `Las deducciones no pueden sumar más que lo pagado (${formatCentsMXN(context.grossCents)}).`
  } else if (context.grossCents - total < context.settledCents) {
    errors.form = `Ya se devolvieron ${formatCentsMXN(context.settledCents)}; las deducciones no pueden dejar menos que eso.`
  } else if (!hasDeductionChanges(items, context.original)) {
    errors.form = 'No hay cambios en las deducciones.'
  }
  return errors
}

/**
 * The §5.4 body: the whole list replaces the old one. SHIPPING goes without amount (the server
 * computes it), PERCENT with its percent, MANUAL with amount and note. Log L2: a reason only on the
 * changed or added items; the general reason covers removals.
 */
export function buildDeductionsPatch(
  items: readonly EditableDeduction[],
  context: { expectedVersion: number; reason: string },
): RefundDeductionsPatch {
  const deductions = items.map((item): RefundDeductionInput => {
    const reason = isDeductionChanged(item) ? item.reason.trim() : ''
    const withReason = reason ? { reason } : {}
    if (item.kind === 'PERCENT') return { kind: 'PERCENT', percent: item.percent ?? 0, ...withReason }
    if (item.kind === 'MANUAL') {
      const note = item.note.trim()
      return { kind: 'MANUAL', amountCents: item.amountCents, ...(note ? { note } : {}), ...withReason }
    }
    return { kind: 'SHIPPING', ...withReason }
  })
  return { expectedVersion: context.expectedVersion, reason: context.reason.trim(), deductions }
}
