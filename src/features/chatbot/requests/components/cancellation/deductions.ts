/**
 * Refund deductions — pure rules shared by {@link ./DeductionsEditor.vue} (handoff 74 §1, §5.4, L2).
 *
 * Gross = what was paid; deductions = shipping paid, a percent of the paid amount, or a manual
 * adjustment; net = gross − deductions, never below 0. A change to the expected list (an amount, a
 * removal, an addition) needs `update:RefundDeduction` and a reason per changed or added item.
 *
 * Deliberately free of chatbot imports: the refunds screen and the POS cancel dialog will reuse it
 * (and may move it to `core`). Only `core` money helpers are used.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { centsToMoneyInput, parseDecimalInput, parseMoneyInput } from '@/core/shared/utils/money-input.utils'

export type DeductionKind = 'SHIPPING' | 'PERCENT' | 'MANUAL'

/** One deduction as the API shapes it (`expectedDeductions[]` in, `deductions[]` out). */
export interface Deduction {
  kind: DeductionKind
  amountCents: number
  /** Only meaningful with `PERCENT` (0.01–100). */
  percent?: number | null
  /** Only on a changed or added item. */
  reason?: string | null
}

/** What the editor emits on every edit. */
export interface DeductionsEditResult {
  /** The list as edited, in order; `reason` only on changed or added items. */
  deductions: Deduction[]
  /** It differs from the initial list (an amount, a removal or an addition). */
  changed: boolean
  /** Initial items the user removed (they carry no reason of their own). */
  removedCount: number
  valid: boolean
  totalCents: number
  /** Gross − total, clamped at 0. */
  netCents: number
}

export const DEDUCTIONS_MAX = 5
export const DEDUCTION_REASON_MAX = 500
export const PERCENT_MIN_SCALED = 1 // 0.01 %
export const PERCENT_MAX_SCALED = 10_000 // 100 %

/** «−$99.00» with the typographic minus (U+2212). */
export function minusMoney(cents: number): string {
  return `−${formatCentsMXN(cents)}`
}

/** «10 %», «5.5 %» (no trailing zeros). */
export function percentText(percent: number): string {
  return `${Number(percent.toFixed(2))} %`
}

export function deductionLabel(deduction: Pick<Deduction, 'kind' | 'percent'>): string {
  switch (deduction.kind) {
    case 'SHIPPING':
      return 'Envío pagado'
    case 'PERCENT':
      return typeof deduction.percent === 'number'
        ? `Cargo por cancelación (${percentText(deduction.percent)})`
        : 'Cargo por cancelación'
    default:
      return 'Ajuste manual'
  }
}

/** `percent` % of `grossCents`, rounded to the cent half up (handoff 74 §2). `scaledPercent` = percent × 100. */
export function percentAmountCents(grossCents: number, scaledPercent: number): number {
  return Math.floor((grossCents * scaledPercent + 5_000) / 10_000)
}

export function sumDeductions(list: readonly Pick<Deduction, 'amountCents'>[]): number {
  return list.reduce((total, item) => total + (Number.isFinite(item.amountCents) ? item.amountCents : 0), 0)
}

// ─── Editable rows ────────────────────────────────────────────────────────────

/** One editable line. `original` is the initial item (null for an added one). */
export interface DeductionRow {
  key: number
  kind: DeductionKind
  original: { amountCents: number; percent: number | null } | null
  /** Pesos as typed (SHIPPING, MANUAL). */
  amountText: string
  /** Percent as typed (PERCENT). */
  percentText: string
  reason: string
}

export interface DeductionRowErrors {
  amount?: string
  percent?: string
  reason?: string
}

export interface DeductionsEvaluation {
  result: DeductionsEditResult
  rowErrors: Record<number, DeductionRowErrors>
  totalError: string | null
}

let nextKey = 1

const validCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function rowsFrom(list: readonly Deduction[]): DeductionRow[] {
  return list.map((item) => {
    const amountCents = validCents(item.amountCents) ? item.amountCents : 0
    const percent = typeof item.percent === 'number' && Number.isFinite(item.percent) ? item.percent : null
    return {
      key: nextKey++,
      kind: item.kind,
      original: { amountCents, percent },
      amountText: centsToMoneyInput(amountCents),
      percentText: percent === null ? '' : String(Number(percent.toFixed(2))),
      reason: '',
    }
  })
}

export function newManualRow(): DeductionRow {
  return { key: nextKey++, kind: 'MANUAL', original: null, amountText: '', percentText: '', reason: '' }
}

type RowValue = { amountCents: number; percent: number | null } | { error: DeductionRowErrors }

function rowValue(row: DeductionRow, grossCents: number): RowValue {
  if (row.kind === 'PERCENT') {
    const parsed = parseDecimalInput(row.percentText, { maxFractionDigits: 2 })
    if ('error' in parsed) return { error: { percent: row.percentText.trim() === '' ? 'Escribe el porcentaje.' : parsed.error } }
    if (parsed.scaled < PERCENT_MIN_SCALED || parsed.scaled > PERCENT_MAX_SCALED) {
      return { error: { percent: 'Escribe un porcentaje entre 0.01 y 100.' } }
    }
    const percent = parsed.scaled / 100
    // An untouched percent keeps the server's amount (its rounding wins).
    if (row.original && row.original.percent === percent) return { amountCents: row.original.amountCents, percent }
    return { amountCents: percentAmountCents(grossCents, parsed.scaled), percent }
  }
  const parsed = parseMoneyInput(row.amountText, { minCents: 1 })
  if ('error' in parsed) return { error: { amount: parsed.error } }
  return { amountCents: parsed.cents, percent: null }
}

function isRowChanged(row: DeductionRow, value: { amountCents: number; percent: number | null }): boolean {
  if (!row.original) return true
  if (row.kind === 'PERCENT') return row.original.percent !== value.percent
  return row.original.amountCents !== value.amountCents
}

/** The row's amount as typed now, or `null` while the entry is invalid. */
export function rowAmountCents(row: DeductionRow, grossCents: number): number | null {
  const value = rowValue(row, grossCents)
  return 'error' in value ? null : value.amountCents
}

/** Whether the row differs from its initial value as typed (an invalid entry counts as a change). */
export function rowNeedsReason(row: DeductionRow, grossCents: number): boolean {
  const value = rowValue(row, grossCents)
  return 'error' in value ? true : isRowChanged(row, value)
}

export function evaluateRows(
  grossCents: number,
  rows: readonly DeductionRow[],
  initialCount: number,
): DeductionsEvaluation {
  const gross = validCents(grossCents) ? grossCents : 0
  const rowErrors: Record<number, DeductionRowErrors> = {}
  const deductions: Deduction[] = []
  let anyChanged = false

  for (const row of rows) {
    const value = rowValue(row, gross)
    const errors: DeductionRowErrors = 'error' in value ? { ...value.error } : {}
    const changed = 'error' in value ? true : isRowChanged(row, value)
    if (changed) anyChanged = true
    const reason = row.reason.trim()
    if (changed && reason === '') {
      errors.reason = row.original ? 'Escribe el motivo del cambio.' : 'Escribe el motivo del ajuste.'
    } else if (reason.length > DEDUCTION_REASON_MAX) {
      errors.reason = `Máximo ${DEDUCTION_REASON_MAX} caracteres.`
    }
    if (Object.keys(errors).length > 0) rowErrors[row.key] = errors
    if (!('error' in value)) {
      const item: Deduction = { kind: row.kind, amountCents: value.amountCents, percent: value.percent }
      if (changed && reason !== '') item.reason = reason
      deductions.push(item)
    }
  }

  const keptOriginals = rows.filter((row) => row.original).length
  const removedCount = Math.max(0, initialCount - keptOriginals)
  const totalCents = sumDeductions(deductions)
  const totalError =
    totalCents > gross ? `Las deducciones no pueden pasar de lo pagado (${formatCentsMXN(gross)}).` : null

  return {
    result: {
      deductions,
      changed: anyChanged || removedCount > 0,
      removedCount,
      valid: Object.keys(rowErrors).length === 0 && totalError === null,
      totalCents,
      netCents: Math.max(0, gross - totalCents),
    },
    rowErrors,
    totalError,
  }
}
