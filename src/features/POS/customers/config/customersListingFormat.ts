/**
 * customers-module T6: how the customers table and its mobile card write the listing dates.
 */
import { format } from 'date-fns'
import { es } from 'date-fns/locale'

const EMPTY = '—'

/**
 * A calendar day ('YYYY-MM-DD', e.g. `oldestOverdueDueDate`) as «1 nov 2026», the same format as the
 * instants of the row (audit CLIENTES-14). Only the first 10 characters are read, as a local
 * calendar date, so the day never moves with the timezone.
 */
export function formatListingDay(value: string | null | undefined): string {
  if (!value) return EMPTY
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return EMPTY
  const [, year, month, day] = match
  return format(new Date(Number(year), Number(month) - 1, Number(day)), 'd MMM yyyy', { locale: es })
}

/** An instant (`lastPurchaseAt`, `createdAt`) as «22 nov 2026» in local time. */
export function formatListingInstant(value: string | null | undefined): string {
  if (!value) return EMPTY
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return EMPTY
  return format(date, 'd MMM yyyy', { locale: es })
}
