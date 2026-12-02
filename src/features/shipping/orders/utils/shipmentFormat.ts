/**
 * Display helpers of carrier labels (handoff 37; design 04 / 05). Pure, except the remembered label
 * format per branch (Q9), which lives in localStorage keyed by tenant (a tenant is a «sucursal»).
 */
import type { StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import type { LabelFormat, RowShipment, Shipment } from '../interfaces/shipments.types'
import { LABEL_FORMATS } from '../interfaces/shipments.types'
import { providerLabel } from './orderFormat'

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

export function shipmentStatusBadge(status: string | null | undefined): ShipmentBadge {
  switch (status) {
    case 'PURCHASING':
      return { label: 'Comprando', tone: 'info' }
    case 'PURCHASE_UNKNOWN':
      return { label: 'Resultado incierto', tone: 'danger' }
    case 'DELIVERED':
      return { label: 'Entregada', tone: 'success' }
    case 'CANCELLED':
      return { label: 'Cancelada', tone: 'neutral' }
    case 'FAILED':
    case null:
    case undefined:
      return { label: 'Sin guía', tone: 'warning' }
    default:
      return { label: 'Guía activa', tone: 'info' }
  }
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
