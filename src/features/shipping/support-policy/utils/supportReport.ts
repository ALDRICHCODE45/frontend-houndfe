// supportReport — the period and the figures of «Reporte · Apoyo de envío otorgado»
// (ODD shipping-support-policy T4, handoff 40 §8, design 05).
//
// Dates are `YYYY-MM-DD` in America/Mexico_City, half-open `[from, to)`: one day is
// from=D&to=D+1, at most 366 days. People read the LAST INCLUDED day, so labels subtract one
// day from `to`. Pure calendar arithmetic, no JS `Date`, so no time zone shifts a day.
//
// Money: «apoyo otorgado» = supportCents (policy) + manualAdjustmentCents (manager), from
// `totals`. By rule, the first six groups split the orders; MANUAL_ADJUSTMENT repeats the
// adjusted orders and is shown apart, never added.

import { getDayOfWeek, type CalendarDate } from '@internationalized/date'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import {
  MAX_MEXICO_CITY_RANGE_DAYS,
  mexicoCityPreviousMonthRange,
  mexicoCityThisMonthRange,
  mexicoCityToday,
  parseMexicoCityCalendarDate,
  type MexicoCityDateRange,
} from '@/core/shared/utils/mexicoCityCalendar'
import type { SupportReport, SupportReportGroupBy } from '../interfaces/support-policy.types'

export type SupportReportPresetId = 'thisMonth' | 'previousMonth' | 'last30Days'
export type SupportReportRange = MexicoCityDateRange

export const SUPPORT_REPORT_PRESETS: ReadonlyArray<{ id: SupportReportPresetId; label: string }> = [
  { id: 'thisMonth', label: 'Este mes' },
  { id: 'previousMonth', label: 'Mes anterior' },
  { id: 'last30Days', label: 'Últimos 30 días' },
]
export const SUPPORT_REPORT_DEFAULT_PRESET: SupportReportPresetId = 'last30Days'

export const SUPPORT_REPORT_GROUP_BY: ReadonlyArray<{ value: SupportReportGroupBy; label: string }> = [
  { value: 'day', label: 'Día' },
  { value: 'channel', label: 'Canal' },
  { value: 'rule', label: 'Regla' },
]

export const SUPPORT_REPORT_LABELS: Record<string, string> = {
  POS: 'Punto de venta',
  CHATBOT: 'Chatbot',
  PER_PIECE: 'Por pieza',
  FREE_FROM_TOTAL: 'Envío gratis por monto',
  PERCENT_OF_COST: '% del envío',
  FIXED_PER_ORDER: 'Fijo por pedido',
  NO_SUPPORT: 'Sin apoyo',
  LEGACY: 'Regla anterior',
  MANUAL_ADJUSTMENT: 'Ajustes de gerente',
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const
const SHORT_DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const

const EMPTY_MESSAGE = 'Elige el primer y el último día del periodo.'
const REVERSED_MESSAGE = 'El último día no puede ser anterior al primero.'
export const TOO_LONG_MESSAGE = `El periodo puede ser de hasta ${MAX_MEXICO_CITY_RANGE_DAYS} días.`

/** Presets around today in Mexico City; `to` is the day after the last included one. */
export function supportReportPresetRange(id: SupportReportPresetId, nowMs: number = Date.now()): SupportReportRange {
  if (id === 'thisMonth') return mexicoCityThisMonthRange(nowMs)
  if (id === 'previousMonth') return mexicoCityPreviousMonthRange(nowMs)
  const today = mexicoCityToday(nowMs)
  return { from: today.subtract({ days: 29 }).toString(), to: today.add({ days: 1 }).toString() }
}

function asCalendarDate(value: CalendarDate | string | null | undefined): CalendarDate | null {
  if (!value) return null
  return typeof value === 'string' ? parseMexicoCityCalendarDate(value) : value
}

/** Inclusive picked days → half-open range; `to` stays `''` until the last day is picked. */
export function supportReportRangeFromDays(
  first: CalendarDate | string | null | undefined,
  last: CalendarDate | string | null | undefined,
): SupportReportRange {
  const start = asCalendarDate(first)
  const end = asCalendarDate(last)
  return { from: start?.toString() ?? '', to: end ? end.add({ days: 1 }).toString() : '' }
}

/** `null` when the range can be requested; otherwise the message to show. */
export function validateSupportReportRange(value: SupportReportRange): string | null {
  const from = parseMexicoCityCalendarDate(value.from)
  const to = parseMexicoCityCalendarDate(value.to)
  if (!from || !to) return EMPTY_MESSAGE
  const order = to.compare(from)
  if (order === 0) return EMPTY_MESSAGE
  if (order < 0) return REVERSED_MESSAGE
  if (to.compare(from.add({ days: MAX_MEXICO_CITY_RANGE_DAYS })) > 0) return TOO_LONG_MESSAGE
  return null
}

const month = (date: CalendarDate) => SHORT_MONTHS[date.month - 1]

/** «3 nov – 2 dic 2026» (last included day); `null` for an empty, reversed or malformed range. */
export function formatSupportReportPeriod(from: string, to: string): string | null {
  const first = parseMexicoCityCalendarDate(from)
  const end = parseMexicoCityCalendarDate(to)
  if (!first || !end || end.compare(first) <= 0) return null
  const last = end.subtract({ days: 1 })
  if (last.compare(first) === 0) return `${first.day} ${month(first)} ${first.year}`
  if (first.year !== last.year) return `${first.day} ${month(first)} ${first.year} – ${last.day} ${month(last)} ${last.year}`
  if (first.month !== last.month) return `${first.day} ${month(first)} – ${last.day} ${month(last)} ${last.year}`
  return `${first.day} – ${last.day} ${month(last)} ${last.year}`
}

/** 0 = Sunday … 6 = Saturday. */
function weekday(date: CalendarDate): number {
  return getDayOfWeek(date, 'en-US')
}

/** «mié 2 dic»; the key itself when it is not a date. */
export function formatSupportReportDay(key: string): string {
  const date = parseMexicoCityCalendarDate(key)
  return date ? `${SHORT_DAYS[weekday(date)]} ${date.day} ${month(date)}` : key
}

export interface SupportReportRow {
  key: string
  label: string
  orders: number
  costCents: number
  /** Policy support + manager adjustments of this group. */
  grantedCents: number
  chargedCents: number
  /** Share of the period's granted support, 0–100. */
  sharePercent: number
  /** Saturday or Sunday (day grouping only). */
  weekend: boolean
}

export interface SupportReportView {
  rows: SupportReportRow[]
  /** Orders with a manager adjustment (rule grouping): already inside the rows above. */
  manual: { label: string; orders: number; manualAdjustmentCents: number } | null
  totals: {
    orders: number
    costCents: number
    chargedCents: number
    grantedCents: number
    policyCents: number
    manualCents: number
    averageCents: number
  }
}

export function buildSupportReportView(report: SupportReport): SupportReportView {
  const { totals } = report
  const grantedTotal = totals.supportCents + totals.manualAdjustmentCents
  const manualGroup = report.groupBy === 'rule' ? report.groups.find((group) => group.key === 'MANUAL_ADJUSTMENT') : undefined
  const rows = report.groups
    .filter((group) => !(report.groupBy === 'rule' && group.key === 'MANUAL_ADJUSTMENT'))
    .map((group): SupportReportRow => {
      const grantedCents = group.supportCents + group.manualAdjustmentCents
      const date = report.groupBy === 'day' ? parseMexicoCityCalendarDate(group.key) : null
      const share = grantedTotal > 0 ? (grantedCents / grantedTotal) * 100 : 0
      return {
        key: group.key,
        label: report.groupBy === 'day' ? formatSupportReportDay(group.key) : (SUPPORT_REPORT_LABELS[group.key] ?? group.key),
        orders: group.orders,
        costCents: group.costCents,
        grantedCents,
        chargedCents: group.chargedCents,
        sharePercent: Math.min(100, Math.max(0, share)),
        weekend: date ? [0, 6].includes(weekday(date)) : false,
      }
    })
  return {
    rows,
    manual: manualGroup
      ? { label: SUPPORT_REPORT_LABELS.MANUAL_ADJUSTMENT!, orders: manualGroup.orders, manualAdjustmentCents: manualGroup.manualAdjustmentCents }
      : null,
    totals: {
      orders: totals.orders,
      costCents: totals.costCents,
      chargedCents: totals.chargedCents,
      grantedCents: grantedTotal,
      policyCents: totals.supportCents,
      manualCents: totals.manualAdjustmentCents,
      averageCents: totals.orders > 0 ? Math.round(grantedTotal / totals.orders) : 0,
    },
  }
}

export type SupportReportErrorOutcome =
  | { kind: 'forbidden' }
  | { kind: 'invalid'; message: string }
  | { kind: 'unknown' }

/** 403 → lock; 400 SUPPORT_REPORT_INVALID → the period message; the rest is retryable. */
export function mapSupportReportError(err: unknown): SupportReportErrorOutcome {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status === 403) return { kind: 'forbidden' }
  if (envelope.status === 400 && envelope.code === 'SUPPORT_REPORT_INVALID') {
    const data = (err as { response?: { data?: { details?: { rule?: unknown }; rule?: unknown } } }).response?.data
    const rule = data?.details?.rule ?? data?.rule
    if (rule === 'OUT_OF_RANGE') return { kind: 'invalid', message: TOO_LONG_MESSAGE }
    if (rule === 'NOT_AFTER_FROM') return { kind: 'invalid', message: REVERSED_MESSAGE }
    return { kind: 'invalid', message: 'Ese periodo no es válido. Elige otras fechas.' }
  }
  return { kind: 'unknown' }
}
