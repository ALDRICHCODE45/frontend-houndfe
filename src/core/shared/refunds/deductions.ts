/**
 * Refund deductions — the pure rules of the one deductions editor
 * (`@/core/shared/components/refunds/DeductionsEditor.vue`), shared by the POS cancel dialog, the
 * chatbot CANCELLATION approval and the refunds detail (handoff 74 §1, §3.2, §4.2, §5.4, Log L2/L3).
 *
 * Gross = what was paid; deductions = shipping paid, a percent of the paid amount, or a manual
 * adjustment; net = gross − deductions. Rules (reconciled from the two wave-1 editors):
 *   - A change to the expected list needs `update:RefundDeduction` (the caller passes `editable`).
 *   - Each changed or added item carries its own reason (1–500); unchanged items repeat none (L3).
 *   - Removing an expected item asks for its reason too: it travels as `removedDeductions[]
 *     {kind, reason}` (L3). An added item that is removed simply disappears.
 *   - At most 5 deductions; the total can never pass the gross (net never below 0), nor leave less
 *     than what was already returned (`settledCents`, refunds only).
 *   - SHIPPING and PERCENT amounts are always computed by the server (doc 74 «Diferencias (T2)» #2):
 *     a sent amount is ignored, so none is sent. SHIPPING can only be kept or removed; PERCENT
 *     edits its percent (previewed half up to the cent; an untouched one keeps the server's amount).
 *   - MANUAL carries its amount (≥ 1) and an optional note (≤ 200), on every body (§5.4, T2 #2).
 *   - An applied deduction with `byUser: null` is the branch policy (T2 #4: `reason: null` too).
 *
 * Free of feature imports: only `core` money helpers. The wire bodies are built at the end: one
 * item shape for the cancel (§3.2), the approval (§4.2) and the refund PATCH (§5.4).
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { centsToMoneyInput, parseDecimalInput, parseMoneyInput } from '@/core/shared/utils/money-input.utils'

export type DeductionKind = 'SHIPPING' | 'PERCENT' | 'MANUAL'

export interface DeductionActor {
  id: string
  name: string
}

/**
 * One deduction as the API shapes it: `expectedDeductions[]` (kind, amountCents, percent) or the
 * applied `deductions[]` of a refund, which also bring their reason, who and when (read only).
 */
export interface Deduction {
  kind: DeductionKind
  amountCents: number
  /** Only meaningful with `PERCENT` (0.01–100). */
  percent?: number | null
  /** In the editor's output: only on a changed or added item. On an applied one: its reason. */
  reason?: string | null
  /** MANUAL note (§5.4). */
  note?: string | null
  /** Applied deductions: who (null = the branch policy) and when. */
  byUser?: DeductionActor | null
  at?: string | null
}

/** An expected (initial) deduction the user removed, with the reason (L3 `removedDeductions[]`). */
export interface RemovedDeduction {
  kind: DeductionKind
  reason: string
}

/** What the editor emits on every edit. */
export interface DeductionsEditResult {
  /** The list as edited, in order; `reason` only on changed or added items, `note` only on MANUAL. */
  deductions: Deduction[]
  /** Initial items the user removed, each with its (trimmed) reason. */
  removed: RemovedDeduction[]
  /** It differs from the initial list (an amount, a percent, a note, a removal or an addition). */
  changed: boolean
  removedCount: number
  valid: boolean
  totalCents: number
  /** Gross − total, clamped at 0. */
  netCents: number
}

export interface DeductionsOptions {
  /** Already returned: the net can never go below it (refunds, `REFUND_NET_BELOW_SETTLED`). */
  settledCents?: number
}

export const DEDUCTIONS_MAX = 5
export const DEDUCTION_REASON_MAX = 500
export const DEDUCTION_NOTE_MAX = 200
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

/**
 * `REFUND_DEDUCTION_INVALID` (doc 74 «Diferencias (T2)» #3: a MANUAL without an amount ≥ 1 or an
 * invalid percent), for the cancel, the refund PATCH and the approval (there as `VALIDATION_ERROR`).
 */
export const DEDUCTION_INVALID_MESSAGE =
  'Revisa las deducciones: un ajuste manual necesita un monto de al menos $0.01 y el porcentaje va de 0.01 a 100.'

/** T2 #4: what a deduction applied by the branch policy (`byUser: null`) says instead of who. */
export const POLICY_DEDUCTION_TEXT = 'Automática · Según la configuración de la sucursal'

/**
 * Who applied a deduction and when, for every place that lists applied deductions: the branch policy
 * (`byUser: null`) reads {@link POLICY_DEDUCTION_TEXT}; a changed one «Laura · 11 dic 09:10».
 * Its reason is shown apart, and only for a changed one ({@link appliedDeductionReason}).
 */
export function appliedDeductionLine(
  deduction: Pick<Deduction, 'byUser' | 'at'>,
  formatWhen: (iso: string) => string,
): string {
  if (!deduction.byUser) return POLICY_DEDUCTION_TEXT
  const when = deduction.at ? formatWhen(deduction.at) : ''
  return when ? `${deduction.byUser.name} · ${when}` : deduction.byUser.name
}

/** The reason of a changed deduction; the policy's has none worth showing (T2 #4). */
export function appliedDeductionReason(deduction: Pick<Deduction, 'byUser' | 'reason'>): string | null {
  const reason = deduction.byUser ? deduction.reason?.trim() : ''
  return reason ? reason : null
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

/** `percent` % of `grossCents`, rounded to the cent half up (§2). `scaledPercent` = percent × 100. */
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
  original: { amountCents: number; percent: number | null; note: string } | null
  /** Who applied it and when, with its reason (read only). */
  applied: { reason: string | null; byUser: DeductionActor | null; at: string | null } | null
  /** Pesos as typed (SHIPPING, MANUAL). */
  amountText: string
  /** Percent as typed (PERCENT). */
  percentText: string
  /** MANUAL note as typed. */
  noteText: string
  /** The reason of this change (changed or added item). */
  reason: string
  /** An initial item the user removed (kept to ask why and to undo). */
  removed: boolean
  removalReason: string
}

export interface DeductionRowErrors {
  amount?: string
  percent?: string
  note?: string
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
    const note = typeof item.note === 'string' ? item.note : ''
    const hasApplied = item.byUser !== undefined || item.at !== undefined
    return {
      key: nextKey++,
      kind: item.kind,
      original: { amountCents, percent, note },
      applied: hasApplied ? { reason: item.reason ?? null, byUser: item.byUser ?? null, at: item.at ?? null } : null,
      amountText: centsToMoneyInput(amountCents),
      percentText: percent === null ? '' : String(Number(percent.toFixed(2))),
      noteText: note,
      reason: '',
      removed: false,
      removalReason: '',
    }
  })
}

export function newManualRow(): DeductionRow {
  return {
    key: nextKey++,
    kind: 'MANUAL',
    original: null,
    applied: null,
    amountText: '',
    percentText: '',
    noteText: '',
    reason: '',
    removed: false,
    removalReason: '',
  }
}

/** Rows still in the list (not removed). */
export function activeRows(rows: readonly DeductionRow[]): DeductionRow[] {
  return rows.filter((row) => !row.removed)
}

type RowValue = { amountCents: number; percent: number | null } | { error: DeductionRowErrors }

function rowValue(row: DeductionRow, grossCents: number, options: DeductionsOptions): RowValue {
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
  // T2 #2: the server always computes SHIPPING; an expected one keeps its amount (even $0).
  if (row.kind === 'SHIPPING' && row.original) return { amountCents: row.original.amountCents, percent: null }
  const parsed = parseMoneyInput(row.amountText, { minCents: 1 })
  if ('error' in parsed) return { error: { amount: parsed.error } }
  return { amountCents: parsed.cents, percent: null }
}

function isRowChanged(row: DeductionRow, value: { amountCents: number; percent: number | null }): boolean {
  if (!row.original) return true
  if (row.kind === 'PERCENT') return row.original.percent !== value.percent
  if (row.kind === 'SHIPPING') return false
  if (row.kind === 'MANUAL' && row.noteText.trim() !== row.original.note.trim()) return true
  return row.original.amountCents !== value.amountCents
}

/**
 * The percent a row names now: the typed one when it is valid (0.01–100, two decimals), else the
 * original. The row label follows the edit (live check Norte #2); `null` off PERCENT rows.
 */
export function rowPercent(row: DeductionRow): number | null {
  if (row.kind !== 'PERCENT') return null
  const parsed = parseDecimalInput(row.percentText, { maxFractionDigits: 2 })
  if ('error' in parsed || parsed.scaled < PERCENT_MIN_SCALED || parsed.scaled > PERCENT_MAX_SCALED) {
    return row.original?.percent ?? null
  }
  return parsed.scaled / 100
}

/** The row's amount as typed now, or `null` while the entry is invalid. */
export function rowAmountCents(row: DeductionRow, grossCents: number, options: DeductionsOptions = {}): number | null {
  const value = rowValue(row, grossCents, options)
  return 'error' in value ? null : value.amountCents
}

/** Whether the row differs from its initial value as typed (an invalid entry counts as a change). */
export function rowNeedsReason(row: DeductionRow, grossCents: number, options: DeductionsOptions = {}): boolean {
  const value = rowValue(row, grossCents, options)
  return 'error' in value ? true : isRowChanged(row, value)
}

/** An edited percent: the amount shown is a preview; the server recomputes it (L3). */
export function rowIsServerComputed(row: DeductionRow, grossCents: number, options: DeductionsOptions = {}): boolean {
  return row.kind === 'PERCENT' && rowNeedsReason(row, grossCents, options) && rowAmountCents(row, grossCents, options) !== null
}

function reasonError(reason: string, missing: string): string | undefined {
  if (reason === '') return missing
  if (reason.length > DEDUCTION_REASON_MAX) return `Máximo ${DEDUCTION_REASON_MAX} caracteres.`
  return undefined
}

export function evaluateRows(
  grossCents: number,
  rows: readonly DeductionRow[],
  options: DeductionsOptions = {},
): DeductionsEvaluation {
  const gross = validCents(grossCents) ? grossCents : 0
  const settled = validCents(options.settledCents) ? options.settledCents : 0
  const rowErrors: Record<number, DeductionRowErrors> = {}
  const deductions: Deduction[] = []
  const removed: RemovedDeduction[] = []
  let anyChanged = false

  for (const row of rows) {
    if (row.removed) {
      const reason = row.removalReason.trim()
      removed.push({ kind: row.kind, reason })
      const error = reasonError(reason, 'Escribe por qué la quitas.')
      if (error) rowErrors[row.key] = { reason: error }
      continue
    }
    const value = rowValue(row, gross, options)
    const errors: DeductionRowErrors = 'error' in value ? { ...value.error } : {}
    const changed = 'error' in value ? true : isRowChanged(row, value)
    if (changed) anyChanged = true
    const reason = row.reason.trim()
    if (changed) {
      const error = reasonError(reason, row.original ? 'Escribe el motivo del cambio.' : 'Escribe el motivo del ajuste.')
      if (error) errors.reason = error
    }
    const note = row.noteText.trim()
    if (row.kind === 'MANUAL' && note.length > DEDUCTION_NOTE_MAX) {
      errors.note = `Máximo ${DEDUCTION_NOTE_MAX} caracteres.`
    }
    if (Object.keys(errors).length > 0) rowErrors[row.key] = errors
    if (!('error' in value)) {
      const item: Deduction = { kind: row.kind, amountCents: value.amountCents, percent: value.percent }
      if (row.kind === 'MANUAL' && note !== '') item.note = note
      if (changed && reason !== '') item.reason = reason
      deductions.push(item)
    }
  }

  const activeCount = activeRows(rows).length
  const totalCents = sumDeductions(deductions)
  let totalError: string | null = null
  if (activeCount > DEDUCTIONS_MAX) totalError = `Puedes registrar hasta ${DEDUCTIONS_MAX} deducciones.`
  else if (totalCents > gross) totalError = `Las deducciones no pueden pasar de lo pagado (${formatCentsMXN(gross)}).`
  else if (gross - totalCents < settled) {
    totalError = `Ya se devolvieron ${formatCentsMXN(settled)}; las deducciones no pueden dejar menos que eso.`
  }

  return {
    result: {
      deductions,
      removed,
      changed: anyChanged || removed.length > 0,
      removedCount: removed.length,
      valid: Object.keys(rowErrors).length === 0 && totalError === null,
      totalCents,
      netCents: Math.max(0, gross - totalCents),
    },
    rowErrors,
    totalError,
  }
}

// ─── Wire bodies ──────────────────────────────────────────────────────────────

/**
 * One deduction on the wire, the same on `POST /sales/:id/cancel` (§3.2), `APPROVE_CANCELLATION`
 * (§4.2) and `PATCH /sales/refunds/:id/deductions` (§5.4). Doc 74 «Diferencias (T2)» #2: SHIPPING
 * and PERCENT amounts are always computed by the server (a sent `amountCents` is ignored), so none
 * goes; only MANUAL carries its amount (≥ 1) and its optional note (≤ 200). `reason` only on a
 * changed or added item.
 */
export type DeductionWireItem =
  | { kind: 'SHIPPING'; reason?: string }
  | { kind: 'PERCENT'; percent: number; reason?: string }
  | { kind: 'MANUAL'; amountCents: number; note?: string; reason?: string }

/** §3.2 / §4.2 item (`POST /sales/:id/cancel`, `APPROVE_CANCELLATION`). */
export type CancellationDeductionItem = DeductionWireItem
/** §5.4 item. */
export type RefundPatchDeductionItem = DeductionWireItem

export interface DeductionsBody<Item> {
  deductions: Item[]
  /** Only when something expected was removed (L3). */
  removedDeductions?: RemovedDeduction[]
}

function toWireItem(item: Deduction): DeductionWireItem {
  const withReason = item.reason ? { reason: item.reason } : {}
  if (item.kind === 'PERCENT') return { kind: 'PERCENT', percent: item.percent ?? 0, ...withReason }
  if (item.kind === 'MANUAL') {
    return { kind: 'MANUAL', amountCents: item.amountCents, ...(item.note ? { note: item.note } : {}), ...withReason }
  }
  return { kind: 'SHIPPING', ...withReason }
}

function toBody(result: DeductionsEditResult): DeductionsBody<DeductionWireItem> {
  const deductions = result.deductions.map(toWireItem)
  return result.removed.length > 0
    ? { deductions, removedDeductions: result.removed.map(({ kind, reason }) => ({ kind, reason })) }
    : { deductions }
}

/** The whole edited list for a cancellation or an approval, each changed or added item with its reason. */
export function toCancellationDeductions(result: DeductionsEditResult): DeductionsBody<CancellationDeductionItem> {
  return toBody(result)
}

/** The whole edited list for `PATCH /sales/refunds/:id/deductions` (§5.4). */
export function toRefundPatchDeductions(result: DeductionsEditResult): DeductionsBody<RefundPatchDeductionItem> {
  return toBody(result)
}
