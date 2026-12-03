/**
 * Display helpers of carrier labels and their tracking (handoffs 37 / 38; design 04 / 05 / 07). Pure,
 * except the remembered label format per branch (Q9), which lives in localStorage keyed by tenant (a
 * tenant is a «sucursal»). Tracking times are shown in the business time zone (America/Mexico_City).
 */
import type { StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { LabelFormat, RowShipment, Shipment, ShipmentEvent, ShipmentLastEvent } from '../interfaces/shipments.types'
import { LABEL_FORMATS } from '../interfaces/shipments.types'
import { BUSINESS_TIME_ZONE, calendarDateText, providerLabel } from './orderFormat'

const FORMAT_LABELS: Record<LabelFormat, string> = { thermal_4x6: 'Térmica 4 × 6', letter: 'Carta' }

export function isLabelFormat(value: unknown): value is LabelFormat {
  return typeof value === 'string' && (LABEL_FORMATS as readonly string[]).includes(value)
}

export function labelFormatLabel(format: string | null | undefined): string {
  return isLabelFormat(format) ? FORMAT_LABELS[format] : 'Formato desconocido'
}

// ─── Statuses ──────────────────────────────────────────────────────────────────

export interface ShipmentBadge {
  label: string
  tone: StatusBadgeTone
}

/** Shipment statuses that leave no active label: the order may buy again. */
const INACTIVE: ReadonlySet<string> = new Set(['FAILED', 'CANCELLED'])
/** A purchase whose outcome is not known yet. */
const UNCERTAIN: ReadonlySet<string> = new Set(['PURCHASE_UNKNOWN', 'PURCHASING'])
/** Bought: a label exists (`PURCHASED` … `RETURNED`, `DELIVERED`). */
const BOUGHT: ReadonlySet<string> = new Set([
  'PURCHASED',
  'PICKUP_REQUESTED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
  'RETURNED',
  'CANCEL_REQUESTED',
])

export function isActiveShipmentStatus(status: string | null | undefined): boolean {
  return !!status && !INACTIVE.has(status)
}

export function isUncertainShipmentStatus(status: string | null | undefined): boolean {
  return !!status && UNCERTAIN.has(status)
}

export function isBoughtShipmentStatus(status: string | null | undefined): boolean {
  return !!status && BOUGHT.has(status)
}

/**
 * The «Guía» badge (feminine: it qualifies the label). Normalized tracking statuses (handoff 38 §3)
 * read by name; a status added later still reads «Guía activa».
 */
const BADGES: Record<string, ShipmentBadge> = {
  PURCHASING: { label: 'Comprando', tone: 'info' },
  PURCHASE_UNKNOWN: { label: 'Resultado incierto', tone: 'danger' },
  PURCHASED: { label: 'Guía generada', tone: 'info' },
  PICKUP_REQUESTED: { label: 'Recolección solicitada', tone: 'info' },
  IN_TRANSIT: { label: 'En tránsito', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'En ruta de entrega', tone: 'info' },
  DELIVERED: { label: 'Entregada', tone: 'success' },
  EXCEPTION: { label: 'Incidencia', tone: 'danger' },
  RETURNED: { label: 'Devuelta', tone: 'warning' },
  CANCEL_REQUESTED: { label: 'Cancelación solicitada', tone: 'warning' },
  CANCELLED: { label: 'Cancelada', tone: 'neutral' },
  FAILED: { label: 'Sin guía', tone: 'warning' },
}

/** Handoff 37 §2.1.1 (T9): bought and paid at Skydropx, label still being generated. */
const LABEL_PENDING_BADGE: ShipmentBadge = { label: 'Generando guía', tone: 'info' }

/**
 * `pendingReason` (sale detail only) turns an uncertain purchase into «Generando guía»: the label
 * is bought and paid, and the backend resolves it on its own.
 */
export function shipmentStatusBadge(status: string | null | undefined, pendingReason?: string | null): ShipmentBadge {
  if (!status) return { label: 'Sin guía', tone: 'warning' }
  if (pendingReason === 'LABEL_PENDING' && UNCERTAIN.has(status)) return LABEL_PENDING_BADGE
  return BADGES[status] ?? { label: 'Guía activa', tone: 'info' }
}

/**
 * Handoff 37 §2.1.1 (T9; risk 1): Skydropx confirmed and charged the purchase and is still
 * generating the label. Same blocking rules as an uncertain purchase (never buy again, never «no
 * se compró»), but it resolves on its own (PURCHASED with the PDF, or FAILED).
 */
export function isLabelPending(shipment: { status: string | null | undefined; pendingReason?: string | null } | null | undefined): boolean {
  return !!shipment && shipment.pendingReason === 'LABEL_PENDING' && isUncertainShipmentStatus(shipment.status)
}

/** The «Guía» status of a list row (`order.shipment` is the newest one, `null` when none). */
export function rowShipmentStatusBadge(shipment: RowShipment | null | undefined): ShipmentBadge {
  return shipmentStatusBadge(shipment?.status ?? null)
}

/** `order.shipments` comes newest first. */
export function currentShipment<T extends Pick<Shipment, 'status'>>(shipments: readonly T[] | null | undefined): T | null {
  return shipments?.[0] ?? null
}

export function hasActiveShipment(shipments: readonly Pick<Shipment, 'status'>[] | null | undefined): boolean {
  return (shipments ?? []).some((shipment) => isActiveShipmentStatus(shipment.status))
}

/** «FedEx» + «Skydropx · 7714 3389 0122» (design 04 «Paquetería y guía»). */
export function shipmentCarrierText(shipment: {
  carrier: string | null
  provider: string | null
  trackingNumber: string | null
}): { carrier: string; detail: string } {
  const provider = providerLabel(shipment.provider)
  const carrier = shipment.carrier || provider || 'Paquetería'
  const tracking = shipment.trackingNumber || 'Sin número de guía'
  const detail = shipment.carrier && provider ? `${provider} · ${tracking}` : tracking
  return { carrier, detail }
}

// ─── Tracking (handoff 38) ───────────────────────────────────────────────────────────

/** Event labels: the handoff 38 §3.3 wording for movements, plus the purchase statuses. */
const EVENT_LABELS: Record<string, string> = {
  PURCHASING: 'Comprando',
  PURCHASE_UNKNOWN: 'Resultado incierto',
  FAILED: 'Compra fallida',
  PURCHASED: 'Guía generada',
  PICKUP_REQUESTED: 'Recolección solicitada',
  IN_TRANSIT: 'En tránsito',
  OUT_FOR_DELIVERY: 'En ruta de entrega',
  DELIVERED: 'Entregado',
  EXCEPTION: 'Incidencia',
  RETURNED: 'Devuelto',
  CANCEL_REQUESTED: 'Cancelación solicitada',
  CANCELLED: 'Cancelada',
}

/** Movement statuses the carrier reports (as opposed to the purchase ones). */
const MOVEMENT: ReadonlySet<string> = new Set([
  'PURCHASED',
  'PICKUP_REQUESTED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
  'RETURNED',
  'CANCEL_REQUESTED',
  'CANCELLED',
])
/** Handoff 38 §4: a refresh makes sense only while the label is bought and not final. */
const TRACKABLE: ReadonlySet<string> = new Set(['PURCHASED', 'PICKUP_REQUESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'EXCEPTION'])
const ALERT: ReadonlySet<string> = new Set(['EXCEPTION', 'RETURNED'])
/** No news for this long on a moving label reads as «Rastreo desactualizado» (design 07). */
const STALE_AFTER_MS = 48 * 3_600_000

export function shipmentStatusLabel(status: string | null | undefined): string {
  return (status && EVENT_LABELS[status]) || 'Movimiento'
}

export function isTrackableShipmentStatus(status: string | null | undefined): boolean {
  return !!status && TRACKABLE.has(status)
}

export function isTrackingAlertStatus(status: string | null | undefined): boolean {
  return !!status && ALERT.has(status)
}

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** «2 dic, 09:12» in Mexico City (the year only when it is not the current one). */
export function trackingDateTime(value: string | null | undefined, now: Date = new Date()): string | null {
  return toDate(value) ? formatShortDateTime(value, { timeZone: BUSINESS_TIME_ZONE, now }) : null
}

const DAY_MONTH = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: BUSINESS_TIME_ZONE })

function dayMonth(date: Date): string {
  return DAY_MONTH.format(date).replace('.', '')
}

/** «hace un momento», «hace 25 min», «hace 3 h», «hace 2 días»; older than a week, the date. */
export function relativeTimeText(value: string | null | undefined, now: Date = new Date()): string | null {
  const date = toDate(value)
  if (!date) return null
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000)
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  if (days <= 7) return days === 1 ? 'hace 1 día' : `hace ${days} días`
  return dayMonth(date)
}

/** Sale `estimatedDeliveryAt`: a calendar date as is, a datetime by its Mexico City day. */
export function estimatedDeliveryText(value: string | null | undefined): string | null {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return calendarDateText(value)
  const date = toDate(value)
  return date ? dayMonth(date) : null
}

export interface TrackingTimelineEntry {
  key: string
  status: string
  label: string
  /** The provider text; `null` when it only repeats the label. */
  description: string | null
  /**
   * The row title: the status label, or the event text when the label alone would not tell the row
   * apart (a SYSTEM text that says more than the status, or an adjacent event with the same label).
   */
  title: string
  /** The status (event label + badge tone) when the title is the event text; `null` otherwise. */
  badge: ShipmentBadge | null
  /** Text shown below the title (`description` unless it already is the title). */
  detail: string | null
  location: string | null
  when: string | null
  /** The newest event. */
  current: boolean
  alert: boolean
}

function timeOf(event: Pick<ShipmentEvent, 'occurredAt'>): number | null {
  return toDate(event.occurredAt)?.getTime() ?? null
}

/** Events newest first (stable; events without time last), labelled for the timeline. */
export function trackingTimeline(
  events: readonly ShipmentEvent[] | null | undefined,
  now: Date = new Date(),
): TrackingTimelineEntry[] {
  const sorted = [...(events ?? [])]
    .map((event, index) => ({ event, index, time: timeOf(event) }))
    .sort((a, b) => {
      if (a.time === null || b.time === null) return a.time === b.time ? a.index - b.index : a.time === null ? 1 : -1
      return b.time - a.time || a.index - b.index
    })
  const labels = sorted.map(({ event }) => shipmentStatusLabel(event.status))
  return sorted.map(({ event, index }, position) => {
    const label = labels[position]!
    const text = event.description?.trim() || null
    const description = text && text.toLowerCase() !== label.toLowerCase() ? text : null
    // L41/L42: two events of one status (e.g. the cancel request and its 202 review) must not read alike.
    const sameLabelNext = labels[position - 1] === label || labels[position + 1] === label
    const titled = !!description && (event.source === 'SYSTEM' || sameLabelNext)
    return {
      key: `${event.occurredAt ?? 'none'}-${index}`,
      status: event.status,
      label,
      description,
      title: titled ? description! : label,
      badge: titled ? { label, tone: shipmentStatusBadge(event.status).tone } : null,
      detail: titled ? null : description,
      location: event.location?.trim() || null,
      when: trackingDateTime(event.occurredAt, now),
      current: position === 0,
      alert: isTrackingAlertStatus(event.status),
    }
  })
}

export interface LastEventSummary {
  title: string
  detail: string | null
  when: string | null
  alert: boolean
}

/**
 * «Último evento» of a list row: a movement reads by its status plus the provider text when it says
 * more than the label (handoff 38 §3.2: an unknown provider status is stored with the status the
 * shipment kept, so only its description tells what happened); a purchase event (uncertain,
 * failed…) keeps its own description.
 */
export function lastEventSummary(event: ShipmentLastEvent | null | undefined, now: Date = new Date()): LastEventSummary | null {
  if (!event) return null
  const description = event.description?.trim() || null
  const movement = MOVEMENT.has(event.status)
  const alert = isTrackingAlertStatus(event.status)
  const label = shipmentStatusLabel(event.status)
  return {
    title: movement ? label : description ?? label,
    detail: movement && description && description.toLowerCase() !== label.toLowerCase() ? description : null,
    when: relativeTimeText(event.occurredAt, now),
    alert,
  }
}

/**
 * The time of the last news when a moving label has had none for 48 h (design 07 «Rastreo
 * desactualizado»), else `null`. News = newest of `lastEvent` and the events; without any, the
 * purchase time.
 */
export function trackingStaleSince(
  shipment: Pick<Shipment, 'status' | 'lastEvent' | 'purchasedAt'> & { events?: readonly ShipmentEvent[] | null },
  now: Date = new Date(),
): string | null {
  if (!isTrackableShipmentStatus(shipment.status)) return null
  const candidates = [shipment.lastEvent?.occurredAt, ...(shipment.events ?? []).map((event) => event.occurredAt)]
  let newest: { value: string; time: number } | null = null
  for (const value of candidates) {
    const time = toDate(value)?.getTime()
    if (value && time !== undefined && (!newest || time > newest.time)) newest = { value, time }
  }
  const reference = newest?.value ?? shipment.purchasedAt
  const time = toDate(reference)?.getTime()
  if (!reference || time === undefined) return null
  return now.getTime() - time > STALE_AFTER_MS ? reference : null
}

/**
 * «Rastreo desactualizado» note (design 07). Older than a week `relativeTimeText` already gives the
 * date, so it is not repeated in parentheses.
 */
export function trackingStaleText(since: string, now: Date = new Date()): string {
  const relative = relativeTimeText(since, now)
  const date = toDate(since)
  const day = date ? dayMonth(date) : null
  const when = !relative ? '' : relative.startsWith('hace') ? ` ${relative}${day ? ` (${day})` : ''}` : ` el ${relative}`
  return `Último evento recibido${when}. La paquetería pudo no reportar todavía.`
}

// ─── Formats per provider (GET /shipping/providers `labelFormats`) ───────────

export interface ProviderFormatsInfo {
  provider: string
  labelFormats?: { purchase?: readonly string[] | null; reprint?: string | null } | null
}

function infoOf(provider: string | null | undefined, providers: readonly ProviderFormatsInfo[] | null | undefined) {
  return (providers ?? []).find((entry) => entry.provider === provider) ?? null
}

/** Formats a purchase may choose; both when the provider does not say (older payload). */
export function purchaseFormats(provider: string | null | undefined, providers: readonly ProviderFormatsInfo[] | null | undefined): LabelFormat[] {
  const listed = (infoOf(provider, providers)?.labelFormats?.purchase ?? []).filter(isLabelFormat)
  return listed.length > 0 ? LABEL_FORMATS.filter((format) => listed.includes(format)) : [...LABEL_FORMATS]
}

export interface ReprintFormat {
  format: LabelFormat
  enabled: boolean
  reason: string | null
}

/**
 * Reprint formats: Envíos Perros (`any`) in either format; Skydropx (`purchased_only`) only in the
 * bought one. A `LABEL_FORMAT_NOT_SUPPORTED { supported }` answer narrows the list further.
 */
export function reprintFormats(
  shipment: Pick<Shipment, 'provider' | 'labelFormat'>,
  providers: readonly ProviderFormatsInfo[] | null | undefined,
  supportedOverride: readonly string[] | null = null,
): ReprintFormat[] {
  const bought = isLabelFormat(shipment.labelFormat) ? shipment.labelFormat : null
  const onlyBought = infoOf(shipment.provider, providers)?.labelFormats?.reprint === 'purchased_only'
  const providerName = providerLabel(shipment.provider) ?? 'Esta paquetería'
  return LABEL_FORMATS.map((format) => {
    if (supportedOverride && !supportedOverride.includes(format)) {
      const allowed = supportedOverride.filter(isLabelFormat).map((value) => FORMAT_LABELS[value])
      return {
        format,
        enabled: false,
        reason: allowed.length ? `Esta guía solo se puede imprimir en ${allowed.join(' o ')}.` : 'Este formato no está disponible para esta guía.',
      }
    }
    if (onlyBought && bought && format !== bought) {
      return { format, enabled: false, reason: `${providerName} solo reimprime en el formato comprado (${FORMAT_LABELS[bought]}).` }
    }
    return { format, enabled: true, reason: null }
  })
}

// ─── Remembered format per branch (Q9) ────────────────────────────────────────

const FORMAT_KEY = (tenantId: string) => `hf:pos-orders:label-format:${tenantId}`

export function rememberedLabelFormat(tenantId: string | null | undefined): LabelFormat | null {
  if (!tenantId) return null
  try {
    const value = localStorage.getItem(FORMAT_KEY(tenantId))
    return isLabelFormat(value) ? value : null
  } catch {
    return null
  }
}

export function rememberLabelFormat(tenantId: string | null | undefined, format: LabelFormat): void {
  if (!tenantId) return
  try {
    localStorage.setItem(FORMAT_KEY(tenantId), format)
  } catch {
    // Storage full or blocked: the next purchase simply starts from the default.
  }
}
