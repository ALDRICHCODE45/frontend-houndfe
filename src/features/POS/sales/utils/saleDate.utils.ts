import { format, isToday, isYesterday } from 'date-fns'
import { es } from 'date-fns/locale'

/**
 * Format an instant-in-time (e.g. `confirmedAt`, `payment.paidAt`).
 * Uses the user's local timezone, which is correct for events that
 * happened at a specific moment.
 */
export function formatSaleDate(iso: string): string {
  const date = new Date(iso)

  if (isToday(date)) {
    return `Hoy a las ${format(date, 'HH:mm', { locale: es })}`
  }

  if (isYesterday(date)) {
    return `Ayer a las ${format(date, 'HH:mm', { locale: es })}`
  }

  // VENTAS-24: one format across the sale screens, without seconds.
  return format(date, 'dd/MM/yyyy HH:mm', { locale: es })
}

/**
 * Format a logical calendar date (e.g. `dueDate`). The backend stores
 * dueDate as a UTC timestamp at midnight, but semantically it's a
 * day-of-calendar, not an instant. Reading it via the local timezone
 * would shift the day backwards in negative-offset zones (e.g. UTC-6
 * shows "2026-05-30T00:00:00Z" as "29/05/2026 18:00:00").
 *
 * This helper extracts the UTC year/month/day so the rendered date
 * matches what the user picked, regardless of browser timezone, and
 * omits the time component entirely (a due date has no meaningful hour).
 */
const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Live audit M10: «19 dic 2026» from the same UTC calendar day as `formatSaleDueDate`. */
export function formatSaleDueDateLong(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

export function formatSaleDueDate(iso: string): string {
  const d = new Date(iso)
  const yyyy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy}`
}
