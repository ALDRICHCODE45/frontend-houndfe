/**
 * Quotation expiry in the branch zone (America/Mexico_City). COT-04.
 *
 * A quotation is valid through the WHOLE day the seller picks: «15 días» on
 * 5 dic means valid until 20 dic at 23:59:59.999 local, which is what the
 * editor and the PDF promise. The API stores an instant, so the frontend sends
 * the end of that business day; it used to send midnight UTC (20 dic 00:00Z =
 * 19 dic 18:00 local), so the quotation expired hours before the promised day.
 */
import {
  fromAbsolute,
  toCalendarDate,
  toZoned,
} from '@internationalized/date'
import {
  MEXICO_CITY_TIME_ZONE,
  mexicoCityToday,
  parseMexicoCityCalendarDate,
} from '@/core/shared/utils/mexicoCityCalendar'

/**
 * The instant a `YYYY-MM-DD` business day ends in Mexico City
 * (`23:59:59.999` local), as an ISO UTC string. `null` for an invalid date.
 */
export function mexicoCityEndOfDayIso(day: string): string | null {
  const date = parseMexicoCityCalendarDate(day)
  if (!date) return null
  const nextDayStartMs = toZoned(date.add({ days: 1 }), MEXICO_CITY_TIME_ZONE).toDate().getTime()
  return new Date(nextDayStartMs - 1).toISOString()
}

/**
 * The Mexico City calendar day (`YYYY-MM-DD`) an expiry instant falls on —
 * the day the quotation is valid through. `null` for empty/unreadable input.
 */
export function expiryCalendarDay(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null
  if (parseMexicoCityCalendarDate(expiresAt)) return expiresAt
  const ms = Date.parse(expiresAt)
  if (Number.isNaN(ms)) return null
  return toCalendarDate(fromAbsolute(ms, MEXICO_CITY_TIME_ZONE)).toString()
}

/** «Today + N days» in Mexico City, as `YYYY-MM-DD`. `nowMs` is injectable for tests. */
export function mexicoCityDayInDays(days: number, nowMs: number = Date.now()): string {
  return mexicoCityToday(nowMs).add({ days }).toString()
}
