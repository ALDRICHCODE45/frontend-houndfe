// policyDates — «18 nov 2026, 18:05» in the browser's time zone, the way the
// version line, the history and the conflict dialog name a publication.

const dateFormat = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })

export function formatPublishedAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `${dateFormat.format(date).replace(/\./g, '')}, ${timeFormat.format(date)}`
}
