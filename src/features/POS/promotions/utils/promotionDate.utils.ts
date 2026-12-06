import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { fromAbsolute, toCalendarDate } from '@internationalized/date'
import {
  MEXICO_CITY_TIME_ZONE,
  parseMexicoCityCalendarDate,
} from '@/core/shared/utils/mexicoCityCalendar'

/**
 * Resolve a promotion window boundary to its `YYYY-MM-DD` calendar day in the
 * branch zone (America/Mexico_City). COT-01.
 *
 * The API stores a whole-day window as instants: the start at 00:00 local
 * (`…T06:00:00.000Z`) and the end at 23:59:59.999 local, which is the NEXT UTC
 * day (`2027-01-01T05:59:59.999Z` = 31 dic local). Reading the UTC date part
 * shows the end one day late, and saving it back pushes the promotion one more
 * day each time. A bare `YYYY-MM-DD` value is already a calendar day and is
 * returned as is. Anything unreadable returns `''`.
 */
export function promotionInstantToCalendarDay(value: string | null | undefined): string {
  if (!value) return ''
  if (parseMexicoCityCalendarDate(value)) return value
  const ms = Date.parse(value)
  if (Number.isNaN(ms)) return ''
  return toCalendarDate(fromAbsolute(ms, MEXICO_CITY_TIME_ZONE)).toString()
}

/**
 * Format a promotion date (stored instant or bare calendar date) as its Mexico
 * City calendar day.
 *
 * @param isoString - ISO instant, `YYYY-MM-DD`, or null
 * @returns Short date ("1 abr"; the year only when it is not the current one) or "—" if null
 */
export function formatPromotionDate(isoString: string | null): string {
  const day = promotionInstantToCalendarDay(isoString)
  if (!day) return '—'
  const [year, month, dayOfMonth] = day.split('-').map(Number)
  if (!year || !month || !dayOfMonth) return '—'
  // Noon keeps the formatter on the same calendar day in any browser zone.
  const date = new Date(year, month - 1, dayOfMonth, 12, 0, 0)
  return format(date, year === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy', { locale: es })
}

/**
 * Format a promotion window for the list (COT-15): «1 jul – 24 jul» when both
 * ends exist, «Desde 1 jul» without an end, «Hasta 24 jul» without a start and
 * «—» without a window. Each end is its Mexico City calendar day (COT-01).
 */
export function formatPromotionWindow(
  startDate: string | null,
  endDate: string | null,
): string {
  const start = startDate ? formatPromotionDate(startDate) : '—'
  const end = endDate ? formatPromotionDate(endDate) : '—'
  if (start !== '—' && end !== '—') return `${start} – ${end}`
  if (start !== '—') return `Desde ${start}`
  if (end !== '—') return `Hasta ${end}`
  return '—'
}
