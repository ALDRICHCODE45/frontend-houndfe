/**
 * workCalendar.ts — pure rules of the branch work calendar (handoff 62).
 *
 * A day counts as a vacation day only when it is a working day of the branch,
 * is not a legal holiday (LFT art. 74) and is not a company rest day. Without a
 * saved calendar the branch works Monday to Friday with no rest days of its own.
 */
import { getDayOfWeek, type CalendarDate } from '@internationalized/date'
import { parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
import type {
  CompanyRestDay,
  SaveWorkCalendarPayload,
  WorkCalendarDraft,
  WorkCalendarDraftErrors,
  WorkCalendarRules,
} from '../interfaces/workCalendar.types'

/** Monday to Friday, the server default (`isDefault: true`). */
export const DEFAULT_WORKING_DAYS: readonly number[] = [1, 2, 3, 4, 5]

export const DEFAULT_WORK_CALENDAR: WorkCalendarRules = {
  workingDays: [...DEFAULT_WORKING_DAYS],
  companyRestDays: [],
}

/** ISO weekdays in the order the week is read in Mexico. */
export const WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'Lunes' },
  { value: 2, label: 'Martes' },
  { value: 3, label: 'Miércoles' },
  { value: 4, label: 'Jueves' },
  { value: 5, label: 'Viernes' },
  { value: 6, label: 'Sábado' },
  { value: 7, label: 'Domingo' },
]

export const REST_DAY_NAME_MAX = 80

/** ISO weekday of a calendar day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: CalendarDate): number {
  // 'en-US' starts the week on Sunday: 0 = Sunday, 1 = Monday … 6 = Saturday.
  const weekday = getDayOfWeek(day, 'en-US')
  return weekday === 0 ? 7 : weekday
}

/**
 * Whether a day is a company rest day: the same date for a one-off day, or the
 * same day and month from the rest day's year on for a recurring one (a
 * recurring 29 February falls only in leap years, which have that day).
 */
export function isCompanyRestDay(day: CalendarDate, restDays: readonly CompanyRestDay[]): boolean {
  return restDays.some((rest) => {
    const date = parseMexicoCityCalendarDate(rest.date)
    if (!date) return false
    if (!rest.recurring) return date.compare(day) === 0
    return day.year >= date.year && day.month === date.month && day.day === date.day
  })
}

/** Whether the branch works on that weekday (ignoring holidays). */
export function isWorkingWeekday(day: CalendarDate, rules: WorkCalendarRules): boolean {
  return rules.workingDays.includes(isoWeekday(day))
}

/** The PUT body: working days sorted and unique, trimmed names, boolean recurring. */
export function buildWorkCalendarPayload(draft: WorkCalendarDraft): SaveWorkCalendarPayload {
  return {
    workingDays: Array.from(new Set(draft.workingDays)).sort((a, b) => a - b),
    companyRestDays: draft.restDays.map((row) => ({
      date: row.date,
      name: row.name.trim(),
      recurring: row.recurring === true,
    })),
  }
}

/**
 * Client checks before the PUT: at least one working day, and a real date and a
 * name (1–80 characters after trimming) for every rest day. Repeated rest days
 * are left to the server, whose Spanish message names both rows. Returns null
 * when the draft may be sent.
 */
export function validateWorkCalendarDraft(draft: WorkCalendarDraft): WorkCalendarDraftErrors | null {
  const errors: WorkCalendarDraftErrors = { restDays: {} }
  let failed = false
  if (draft.workingDays.length === 0) {
    errors.workingDays = 'Elige al menos un día laboral.'
    failed = true
  }
  for (const row of draft.restDays) {
    const rowErrors: { date?: string; name?: string } = {}
    if (!parseMexicoCityCalendarDate(row.date)) rowErrors.date = 'Elige la fecha.'
    const name = row.name.trim()
    if (name.length === 0) rowErrors.name = 'Escribe el nombre del día de descanso.'
    else if (name.length > REST_DAY_NAME_MAX) rowErrors.name = `El nombre puede tener hasta ${REST_DAY_NAME_MAX} caracteres.`
    if (rowErrors.date || rowErrors.name) {
      errors.restDays[row.key] = rowErrors
      failed = true
    }
  }
  return failed ? errors : null
}

/** «Lunes a viernes», «Lunes a sábado» or the list of days, for summaries. */
export function workingDaysSummary(workingDays: readonly number[]): string {
  const sorted = Array.from(new Set(workingDays)).sort((a, b) => a - b)
  const labels = sorted.map((value) => WEEKDAYS.find((day) => day.value === value)?.label ?? String(value))
  if (labels.length === 0) return 'Ningún día'
  const consecutive = sorted.every((value, index) => index === 0 || value === sorted[index - 1]! + 1)
  if (consecutive && labels.length > 2) return `${labels[0]} a ${labels[labels.length - 1]!.toLocaleLowerCase('es-MX')}`
  if (labels.length === 1) return labels[0]!
  const lower = labels.map((label, index) => (index === 0 ? label : label.toLocaleLowerCase('es-MX')))
  return `${lower.slice(0, -1).join(', ')} y ${lower[lower.length - 1]}`
}
