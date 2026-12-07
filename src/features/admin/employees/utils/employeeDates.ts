/**
 * employeeDates.ts — pure HR calendar rules, resolved in America/Mexico_City.
 *
 * Every date here is an exact `YYYY-MM-DD` calendar day (the backend may echo a
 * UTC-midnight timestamp; only its first ten characters are the day). "Today"
 * comes from an injected instant resolved in Mexico City, so a UTC instant
 * whose Mexico City day differs stays observable in tests.
 */
import { CalendarDate, getDayOfWeek } from '@internationalized/date'
import {
  mexicoCityToday,
  parseMexicoCityCalendarDate,
} from '@/core/shared/utils/mexicoCityCalendar'
import type { Employee, PositionChange, VacationBalance } from '../interfaces/employee.types'
import type { WorkCalendarRules } from '../interfaces/workCalendar.types'
import { DEFAULT_WORK_CALENDAR, isCompanyRestDay, isWorkingWeekday } from './workCalendar'

/** Today in Mexico City as `YYYY-MM-DD`. */
export function mexicoCityTodayIso(nowMs: number = Date.now()): string {
  return mexicoCityToday(nowMs).toString()
}

/** The calendar day of a `YYYY-MM-DD` or UTC-midnight ISO value, or null. */
export function toCalendarDay(value: string | null | undefined): CalendarDate | null {
  if (typeof value !== 'string') return null
  return parseMexicoCityCalendarDate(value.slice(0, 10))
}

// ─── Mexican mandatory rest days (LFT art. 74) ───────────────────────────────

function nthMonday(year: number, month: number, nth: number): CalendarDate {
  let date = new CalendarDate(year, month, 1)
  // getDayOfWeek with 'en-US' locale: 0 = Sunday, 1 = Monday.
  while (getDayOfWeek(date, 'en-US') !== 1) date = date.add({ days: 1 })
  return date.add({ weeks: nth - 1 })
}

/**
 * Federal mandatory rest days of a year: 1 Jan, first Monday of February,
 * third Monday of March, 1 May, 16 Sep, 1 Oct every six years from 2024
 * (presidential transition), third Monday of November and 25 Dec.
 */
export function mexicanRestDays(year: number): string[] {
  const days = [
    new CalendarDate(year, 1, 1),
    nthMonday(year, 2, 1),
    nthMonday(year, 3, 3),
    new CalendarDate(year, 5, 1),
    new CalendarDate(year, 9, 16),
    nthMonday(year, 11, 3),
    new CalendarDate(year, 12, 25),
  ]
  if (year >= 2024 && (year - 2024) % 6 === 0) days.push(new CalendarDate(year, 10, 1))
  return days.map((day) => day.toString())
}

/**
 * D21 + handoff 62 — vacation days are business days: the working days of the
 * branch calendar, without the federal mandatory rest days (LFT art. 74) and
 * without the company rest days. Without a calendar (not loaded, not readable)
 * the branch default applies: Monday to Friday, no rest days of its own. Both
 * ends are included; an invalid or inverted range counts 0. The backend applies
 * the same rule; this copy only previews the count while the user picks dates.
 */
export function countVacationBusinessDays(
  startIso: string,
  endIso: string,
  calendar?: WorkCalendarRules | null,
): number {
  const start = toCalendarDay(startIso)
  const end = toCalendarDay(endIso)
  if (!start || !end || start.compare(end) > 0) return 0
  const rules = calendar ?? DEFAULT_WORK_CALENDAR
  const restDays = new Map<number, Set<string>>()
  let count = 0
  for (let day = start; day.compare(end) <= 0; day = day.add({ days: 1 })) {
    if (!isWorkingWeekday(day, rules)) continue
    if (!restDays.has(day.year)) restDays.set(day.year, new Set(mexicanRestDays(day.year)))
    if (restDays.get(day.year)!.has(day.toString())) continue
    if (isCompanyRestDay(day, rules.companyRestDays)) continue
    count += 1
  }
  return count
}

/** Natural (calendar) days between two days, both included; 0 when invalid. */
export function countNaturalDays(startIso: string, endIso: string): number {
  const start = toCalendarDay(startIso)
  const end = toCalendarDay(endIso)
  if (!start || !end || start.compare(end) > 0) return 0
  let count = 0
  for (let day = start; day.compare(end) <= 0; day = day.add({ days: 1 })) count += 1
  return count
}

/**
 * Days a vacation request may still use. The server sends `available`
 * (entitlement − used − pending, never below 0); an older payload without it
 * falls back to remaining − pending, the same figure.
 */
export function availableVacationDays(balance: VacationBalance): number {
  if (typeof balance.available === 'number') return balance.available
  return Math.max(0, balance.remaining - balance.pending)
}

/**
 * D21 — the client-side block for a vacation request over the balance. Returns
 * the Spanish message to show, or null when the request may be sent. Only
 * vacations count against the balance, and only when the balance shown is the
 * one of the request's year.
 */
export function vacationRequestError(
  request: { type: string; startDate: string; endDate: string },
  balance: VacationBalance | null | undefined,
  calendar?: WorkCalendarRules | null,
): string | null {
  if (request.type !== 'VACATION') return null
  const start = toCalendarDay(request.startDate)
  if (!start || !toCalendarDay(request.endDate)) return null
  const days = countVacationBusinessDays(request.startDate, request.endDate, calendar)
  if (days === 0) {
    return 'Las fechas elegidas no tienen días hábiles. Elige al menos un día laborable.'
  }
  if (!balance || balance.year !== start.year) return null
  const available = availableVacationDays(balance)
  if (days > available) {
    const dayWord = (n: number) => (n === 1 ? 'día hábil' : 'días hábiles')
    return `La solicitud usa ${days} ${dayWord(days)} y solo quedan ${available} ${dayWord(available)} disponibles en ${balance.year}.`
  }
  return null
}

// ─── Effective position (AUTH-RRHH-08) ───────────────────────────────────────

export interface EffectivePosition {
  position: string | null
  department: string | null
  /** The next scheduled change, when one starts after today. */
  upcoming: { position: string; department: string | null; effectiveFrom: string } | null
}

/**
 * Whether a change is recorded but not applied yet. The server flag decides
 * (handoff 55); without it, a change dated after today (Mexico City) is.
 */
export function isPositionChangeScheduled(change: PositionChange, todayIso: string): boolean {
  if (typeof change.scheduled === 'boolean') return change.scheduled
  const day = toCalendarDay(change.effectiveFrom)
  const today = toCalendarDay(todayIso)
  return day !== null && today !== null && day.compare(today) > 0
}

/**
 * The position that applies today and the next scheduled change. The server
 * already resolves `currentPosition`/`currentDepartment` from the latest
 * change in effect (handoff 55), so the record is shown as it comes; the
 * history only names the earliest change still scheduled.
 */
export function resolveEffectivePosition(
  employee: Pick<Employee, 'currentPosition' | 'currentDepartment'>,
  history: PositionChange[] | null | undefined,
  todayIso: string,
): EffectivePosition {
  const next = (history ?? [])
    .map((change) => ({ change, day: toCalendarDay(change.effectiveFrom) }))
    .filter((entry): entry is { change: PositionChange; day: CalendarDate } => entry.day !== null)
    .filter((entry) => isPositionChangeScheduled(entry.change, todayIso))
    .sort((a, b) => a.day.compare(b.day))[0]
  return {
    position: employee.currentPosition,
    department: employee.currentDepartment,
    upcoming: next
      ? { position: next.change.position, department: next.change.department, effectiveFrom: next.day.toString() }
      : null,
  }
}

/** «Programado para el 6 de diciembre de 2026» — a change not applied yet. */
export function scheduledForLabel(effectiveFrom: string): string {
  return `Programado para el ${formatCalendarDayLong(effectiveFrom)}`
}

// ─── Seniority ───────────────────────────────────────────────────────────────

/**
 * Whole years since the hire date, counted on calendar days in Mexico City
 * (a UTC-midnight hire date never moves to the previous day).
 */
export function seniorityYears(hireDate: string, nowMs: number = Date.now()): number | null {
  const start = toCalendarDay(hireDate)
  if (!start) return null
  const today = mexicoCityToday(nowMs)
  let years = today.year - start.year
  if (today.month < start.month || (today.month === start.month && today.day < start.day)) years -= 1
  return years
}

/**
 * The day count of an absence as the user reads it (D21): vacations in
 * business days («3 días hábiles»), any other absence in calendar days. A saved
 * vacation shows the server `businessDays`; the local count (with the branch
 * calendar when known) is the fallback.
 */
export function timeOffDaysLabel(
  type: string,
  startIso: string,
  endIso: string,
  businessDays?: number | null,
  calendar?: WorkCalendarRules | null,
): string {
  if (type === 'VACATION') {
    const days =
      typeof businessDays === 'number' ? businessDays : countVacationBusinessDays(startIso, endIso, calendar)
    return `${days} ${days === 1 ? 'día hábil' : 'días hábiles'}`
  }
  const days = countNaturalDays(startIso, endIso)
  return `${days} ${days === 1 ? 'día' : 'días'}`
}

const LONG_DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** `2026-12-06` → «6 de diciembre de 2026» (the calendar day, never shifted). */
export function formatCalendarDayLong(value: string): string {
  const day = toCalendarDay(value)
  if (!day) return value
  const instant = new Date(Date.UTC(2000, 0, 1, 12))
  instant.setUTCFullYear(day.year, day.month - 1, day.day)
  return LONG_DAY.format(instant)
}
