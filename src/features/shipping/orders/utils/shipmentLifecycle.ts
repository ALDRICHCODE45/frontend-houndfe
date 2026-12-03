/**
 * Display helpers of a label after the purchase (handoff 39, backend slice 6; design 05 frame 3):
 * the cancel with its refund to the provider balance, and the carrier pickup request with its rules.
 * Pure. Dates are Mexico City calendar dates (`YYYY-MM-DD`), as the backend reads them.
 */
import type { StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { PickupRules, PickupWindow, Shipment, ShipmentCancellation, ShipmentPickup, ShipmentRefund } from '../interfaces/shipments.types'
import { businessToday, calendarDateText, providerLabel } from './orderFormat'
import { trackingDateTime } from './shipmentFormat'

type Tone = Extract<StatusBadgeTone, 'info' | 'warning' | 'danger' | 'success' | 'neutral'>

/** Handoff 39 §1: `reason` 3–200 characters (else 422 CANCEL_REASON_REQUIRED). */
export const CANCEL_REASON_MIN = 3
export const CANCEL_REASON_MAX = 200

// ─── Refund / cancellation ────────────────────────────────────────────────────

export interface RefundSummary {
  tone: Tone
  title: string
  note: string | null
}

/** Handoff 39 §1.1: Envíos Perros stays PENDING (no endpoint reports it); Skydropx may report REFUNDED. */
export function refundSummary(shipment: { provider: string | null; status: string; refund?: ShipmentRefund | null }): RefundSummary | null {
  const refund = shipment.refund
  if (!refund) return null
  const name = providerLabel(shipment.provider) ?? 'la paquetería'
  switch (refund.status) {
    case 'REFUNDED':
      return {
        tone: 'success',
        title: refund.refundedCents != null ? `Reembolsado al saldo de ${name}: ${formatCentsMXN(refund.refundedCents)}` : `Reembolsado al saldo de ${name}`,
        note: null,
      }
    case 'REJECTED':
      return { tone: 'danger', title: `${name} rechazó el reembolso. Revísalo con la paquetería.`, note: null }
    default: {
      let note: string | null = null
      const days = refund.daysRemaining
      if (typeof days === 'number' && days >= 0) {
        // EP audit: the provider said when the refund reaches the balance (already counted down).
        note = days === 0 ? 'El reembolso debería llegar hoy.' : `El reembolso llega en ~${days} ${days === 1 ? 'día' : 'días'}.`
      } else if (shipment.provider === 'ENVIOS_PERROS') {
        note = 'Envíos Perros lo acredita en tu saldo después de un periodo de gracia y no avisa cuándo: aquí seguirá como pendiente.'
      } else if (shipment.status === 'CANCEL_REQUESTED') {
        note = `${name} está revisando la cancelación.`
      }
      return { tone: 'warning', title: `Reembolso al saldo de ${name} pendiente`, note }
    }
  }
}

export interface CancellationSummary {
  title: string
  reason: string | null
  when: string | null
  note: string | null
}

export function cancellationSummary(
  shipment: { status: string; cancellation?: ShipmentCancellation | null },
  now: Date = new Date(),
): CancellationSummary | null {
  const cancellation = shipment.cancellation ?? null
  if (shipment.status === 'CANCEL_REQUESTED') {
    return {
      title: 'Cancelación en proceso con la paquetería',
      reason: cancellation?.reason ?? null,
      when: trackingDateTime(cancellation?.requestedAt, now),
      note: 'La solicitud ya se envió o está por confirmarse: no la vuelvas a pedir. Usa «Actualizar rastreo» para confirmar el resultado.',
    }
  }
  if (shipment.status === 'CANCELLED') {
    return {
      title: 'Guía cancelada',
      reason: cancellation?.reason ?? null,
      when: trackingDateTime(cancellation?.cancelledAt, now),
      note: null,
    }
  }
  return null
}

// ─── Pickup status ────────────────────────────────────────────────────────────

const ASKED: ReadonlySet<string> = new Set(['REQUESTING', 'REQUESTED', 'UNKNOWN'])

/** A pickup was already asked (even uncertain): never asked again from the POS (handoff 39 §2). */
export function pickupAlreadyAsked(pickup: ShipmentPickup | null | undefined): boolean {
  return !!pickup?.status && ASKED.has(pickup.status)
}

export function pickupWindowText(from: string | null | undefined, to: string | null | undefined): string | null {
  if (from && to) return `${from} a ${to}`
  if (from) return `desde las ${from}`
  if (to) return `hasta las ${to}`
  return null
}

export interface PickupSummary {
  tone: Tone
  text: string
}

export function pickupSummary(shipment: { provider: string | null; pickup?: ShipmentPickup | null }): PickupSummary | null {
  const pickup = shipment.pickup
  if (!pickup?.status) return null
  const name = providerLabel(shipment.provider) ?? 'la paquetería'
  switch (pickup.status) {
    case 'REQUESTED': {
      const date = pickup.date ? calendarDateText(pickup.date) : null
      const window = pickupWindowText(pickup.windowFrom, pickup.windowTo)
      const when = [date, window].filter(Boolean).join(', ')
      return {
        tone: 'info',
        text: `Recolección pedida${when ? `: ${when}` : ''}.${pickup.ref ? ` Folio ${pickup.ref}.` : ''}`,
      }
    }
    case 'REQUESTING':
      return { tone: 'info', text: `Pidiendo la recolección a ${name}…` }
    case 'UNKNOWN':
      return { tone: 'warning', text: `No pudimos confirmar la recolección; revísala en el panel de ${name}.` }
    default:
      return null
  }
}

// ─── Pickup rules (contract §10.6, handoff 39 §2) ──────────────────────────────

export interface PickupRulesView {
  available: boolean
  earliestDate: string
  /** `null`: the provider decides (Skydropx coverage is checked by the backend). */
  latestDate: string | null
  weekdaysOnly: boolean
  windows: PickupWindow[]
  /**
   * Why no pickup can be asked: `expired` (the service had pickup but its window passed),
   * `not_offered` (the service never takes one after the label: Estafeta / J&T, «Económica con
   * Recolección»), `null` / absent when a request is possible.
   */
  closed?: 'expired' | 'not_offered' | null
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
/**
 * Envíos Perros documented rules (EP audit 2026-12-02): day after the label (never before today) …
 * the earlier of label + 4 and today + 3, Mon–Fri, one of four windows (the request must fit one).
 */
const EP_WINDOWS: PickupWindow[] = [
  { from: '11:00', to: '16:00' },
  { from: '12:00', to: '17:00' },
  { from: '13:00', to: '18:00' },
  { from: '14:00', to: '19:00' },
]
const EP_MAX_DAYS_AFTER_LABEL = 4
const EP_MAX_DAYS_AHEAD = 3
/** Never list more chips than this (a provider range is days, not weeks). */
const MAX_LISTED_DAYS = 31

function addDays(isoDate: string, days: number): string {
  const date = new Date(Date.UTC(Number(isoDate.slice(0, 4)), Number(isoDate.slice(5, 7)) - 1, Number(isoDate.slice(8, 10)) + days))
  return date.toISOString().slice(0, 10)
}

function maxDate(a: string, b: string): string {
  return a > b ? a : b
}

function minDate(a: string, b: string): string {
  return a < b ? a : b
}

/** A closed range with no day left (handoff 39 §6.1: `earliestDate > latestDate` once it passed). */
function rangeExpired(earliest: string, latest: string | null): boolean {
  return latest !== null && earliest > latest
}

function isoDate(value: string | null | undefined): string | null {
  const day = value?.slice(0, 10)
  return day && ISO_DATE.test(day) ? day : null
}

function windowsOf(value: PickupWindow[] | null | undefined): PickupWindow[] | null {
  return Array.isArray(value) ? value.filter((w) => typeof w?.from === 'string' && typeof w?.to === 'string') : null
}

/** The label day in Mexico City, from the purchase (else creation) time. */
function labelDay(shipment: Pick<Shipment, 'purchasedAt' | 'createdAt'>): string | null {
  const value = shipment.purchasedAt ?? shipment.createdAt
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : businessToday(date)
}

/**
 * The dates and windows the dialog may offer. Order: the shipment's `pickup.rules` (dates already
 * recomputed from the real label date) → the selected option's rules (`order.shipping.pickup`, whose
 * dates were relative to the quote, so only availability / weekdays / windows are kept) → the
 * documented provider rules (Envíos Perros, from the label date) → only «not in the past»
 * (Skydropx: the backend checks the coverage before the paid call). Never before today.
 */
export function pickupRulesFor(
  shipment: Pick<Shipment, 'provider' | 'purchasedAt' | 'createdAt'> & { pickup?: ShipmentPickup | null },
  shipping: { pickup?: PickupRules | null } | null | undefined,
  today: string,
): PickupRulesView {
  const own = shipment.pickup?.rules ?? null
  const option = shipping?.pickup ?? null
  if (own) {
    const available = own.available !== false
    const earliestDate = maxDate(isoDate(own.earliestDate) ?? today, today)
    const latestDate = isoDate(own.latestDate)
    const windows = windowsOf(own.windows) ?? []
    return { available, earliestDate, latestDate, weekdaysOnly: own.weekdaysOnly === true, windows, closed: ownClosed(own, option, available, earliestDate, latestDate, windows) }
  }
  const available = option?.available !== false
  if (shipment.provider === 'ENVIOS_PERROS') {
    const day = labelDay(shipment)
    const earliestDate = day ? maxDate(addDays(day, 1), today) : today
    const latestDate = day ? minDate(addDays(day, EP_MAX_DAYS_AFTER_LABEL), addDays(today, EP_MAX_DAYS_AHEAD)) : null
    return {
      available,
      earliestDate,
      latestDate,
      weekdaysOnly: option?.weekdaysOnly ?? true,
      windows: windowsOf(option?.windows) ?? EP_WINDOWS,
      closed: !available ? 'not_offered' : rangeExpired(earliestDate, latestDate) ? 'expired' : null,
    }
  }
  return {
    available,
    earliestDate: today,
    latestDate: null,
    weekdaysOnly: option?.weekdaysOnly === true,
    windows: windowsOf(option?.windows) ?? [],
    closed: available ? null : 'not_offered',
  }
}

/**
 * The label's own rules. `available: false` means either «the window passed» (L26) or «this service
 * has no pickup» (Estafeta / J&T: dates and windows `null`; «Económica con Recolección»:
 * `requiredAtPurchase`). It reads as expired when the quoted option had pickup or the rules still
 * carry dates / windows.
 */
function ownClosed(
  own: PickupRules,
  option: PickupRules | null,
  available: boolean,
  earliestDate: string,
  latestDate: string | null,
  windows: PickupWindow[],
): 'expired' | 'not_offered' | null {
  if (available) return rangeExpired(earliestDate, latestDate) ? 'expired' : null
  if (own.requiredAtPurchase === true) return 'not_offered'
  const hadPickup = (option?.available === true && option.requiredAtPurchase !== true) || windows.length > 0 || isoDate(own.earliestDate) !== null
  return hadPickup ? 'expired' : 'not_offered'
}

/** `422 PICKUP_DATE_OUT_OF_RANGE { earliestDate, latestDate, windows }`: what the provider offers. */
export function rulesFromOutOfRange(base: PickupRulesView, details: Record<string, unknown> | null, today: string): PickupRulesView {
  const earliest = isoDate(typeof details?.earliestDate === 'string' ? details.earliestDate : null)
  const latest = isoDate(typeof details?.latestDate === 'string' ? details.latestDate : null)
  const windows = windowsOf(Array.isArray(details?.windows) ? (details.windows as PickupWindow[]) : null)
  const earliestDate = maxDate(earliest ?? base.earliestDate, today)
  const latestDate = earliest || latest ? latest : base.latestDate
  return {
    ...base,
    earliestDate,
    latestDate,
    windows: windows ?? base.windows,
    closed: base.closed ?? (rangeExpired(earliestDate, latestDate) ? 'expired' : null),
  }
}

function isWeekend(isoDay: string): boolean {
  const weekday = new Date(`${isoDay}T12:00:00Z`).getUTCDay()
  return weekday === 0 || weekday === 6
}

/** The allowed days when the range is closed; `[]` when the provider decides (no latest date). */
export function pickupDates(rules: PickupRulesView): string[] {
  if (!rules.latestDate || rules.latestDate < rules.earliestDate) return []
  const days: string[] = []
  for (let day = rules.earliestDate; day <= rules.latestDate && days.length < MAX_LISTED_DAYS; day = addDays(day, 1)) {
    if (!rules.weekdaysOnly || !isWeekend(day)) days.push(day)
  }
  return days
}

export function isPickupDateAllowed(rules: PickupRulesView, day: string): boolean {
  if (!ISO_DATE.test(day) || Number.isNaN(new Date(`${day}T12:00:00Z`).getTime())) return false
  if (day < rules.earliestDate) return false
  if (rules.latestDate && day > rules.latestDate) return false
  return !(rules.weekdaysOnly && isWeekend(day))
}

const WEEKDAY_DATE = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** `2026-12-03` → «jue 3 dic». */
export function pickupDayLabel(isoDay: string): string {
  const date = new Date(`${isoDay}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? isoDay : WEEKDAY_DATE.format(date).replace(/\./g, '').replace(',', '')
}

/** «Disponible del 2 dic al 5 dic (lunes a viernes).» / «Desde el 2 dic.» */
export function pickupRangeText(rules: PickupRulesView): string {
  const from = calendarDateText(rules.earliestDate)
  const range = rules.latestDate ? `Disponible del ${from} al ${calendarDateText(rules.latestDate)}` : `Desde el ${from}`
  return `${range}${rules.weekdaysOnly ? ' (lunes a viernes)' : ''}.`
}
