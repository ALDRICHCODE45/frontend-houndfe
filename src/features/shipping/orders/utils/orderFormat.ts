/**
 * Display helpers of the «Pedidos» screen and the sale-detail order block (Spanish, México). Pure.
 * Dates: `pickupBy` is a calendar date (`YYYY-MM-DD`) compared with «today» in the business time
 * zone, the same cut-off the backend uses for `pickupOverdue` (handoff 36 §4).
 */
import { z } from 'zod'
import type { RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import type { StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import { readShippingSupport } from '@/features/shipping/pos-order/utils/shippingSupport'
import type { OrderDetailBlock, SliceOrderAction } from '../interfaces/orders.types'
import type { Shipment, ShipmentProviderPaymentStatus } from '../interfaces/shipments.types'

export const BUSINESS_TIME_ZONE = 'America/Mexico_City'

const METHOD_LABELS: Record<string, string> = {
  CARRIER: 'Paquetería',
  OWN_ROUTE: 'Reparto propio',
  STORE_PICKUP: 'Recoger en tienda',
}

const METHOD_ICONS: Record<string, string> = {
  CARRIER: 'i-lucide-package',
  OWN_ROUTE: 'i-lucide-truck',
  STORE_PICKUP: 'i-lucide-store',
}

export function orderMethodLabel(method: string | null | undefined): string {
  return (method && METHOD_LABELS[method]) || 'Pedido'
}

export function orderMethodIcon(method: string | null | undefined): string {
  return (method && METHOD_ICONS[method]) || 'i-lucide-package'
}

const PROVIDER_NAMES: Record<string, string> = { SKYDROPX: 'Skydropx', ENVIOS_PERROS: 'Envíos Perros' }

export function providerLabel(provider: string | null | undefined): string | null {
  if (!provider) return null
  return PROVIDER_NAMES[provider] ?? provider
}

/** Today as `YYYY-MM-DD` in the business time zone. */
export function businessToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function dayNumber(isoDate: string): number {
  return Date.UTC(Number(isoDate.slice(0, 4)), Number(isoDate.slice(5, 7)) - 1, Number(isoDate.slice(8, 10))) / 86_400_000
}

/** A pending store pickup whose informative date is before today. Never cancels anything. */
export function isPickupOverdue(
  order: { deliveryMethod: string; pickupBy: string | null } | null | undefined,
  deliveryStatus: string | null | undefined,
  today: string,
): boolean {
  if (!order || order.deliveryMethod !== 'STORE_PICKUP' || !order.pickupBy) return false
  if (deliveryStatus !== 'PENDING') return false
  return order.pickupBy.slice(0, 10) < today
}

export function overdueDays(pickupBy: string, today: string): number {
  return Math.max(0, Math.round(dayNumber(today) - dayNumber(pickupBy)))
}

export function overdueLabel(pickupBy: string, today: string): string {
  const days = overdueDays(pickupBy, today)
  return days === 1 ? 'Vencido hace 1 día' : `Vencido hace ${days} días`
}

const SHORT_DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** `2026-11-28` → `28 nov` (a calendar date: read in UTC so it never shifts a day). */
export function calendarDateText(isoDate: string): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? isoDate : SHORT_DATE.format(date).replace('.', '')
}

export function etaText(etaDays: number | null | undefined): string | null {
  if (etaDays == null) return null
  return etaDays === 1 ? '1 día' : `${etaDays} días`
}

// ─── Status ────────────────────────────────────────────────────────────────────

export interface OrderStatusBadge {
  label: string
  tone: StatusBadgeTone
}

/** A carrier order on its way (sale SHIPPED) reads by the movement of its shipment (handoff 38 §3.1). */
const SHIPPED_BY_SHIPMENT: Record<string, OrderStatusBadge> = {
  IN_TRANSIT: { label: 'En tránsito', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'En ruta de entrega', tone: 'info' },
  EXCEPTION: { label: 'Incidencia', tone: 'danger' },
}

/**
 * The delivery state of an order in words. «Entregado» only when the backend says DELIVERED. A
 * pending carrier order reads by its newest shipment (handoff 37): none or only a failed/cancelled
 * one → «Sin guía»; buying → «Comprando»; uncertain → «Resultado incierto»; bought → «Guía activa»;
 * returned → «Devuelto». A shipped carrier order reads «En tránsito» / «En ruta de entrega» /
 * «Incidencia» by its shipment (slice 5), «Enviado» otherwise.
 */
export function orderStatusBadge(input: {
  status: string
  deliveryStatus: string
  deliveryMethod: string
  hasShipment?: boolean
  /** Status of the newest shipment (slice 4); omitted / `null` when none. */
  shipmentStatus?: string | null
  /** Its `pendingReason` (handoff 37 §2.1.1); only the sale detail has it, never a list row. */
  shipmentPendingReason?: string | null
}): OrderStatusBadge {
  if (input.status === 'CANCELED') return { label: 'Cancelado', tone: 'neutral' }
  if (input.deliveryStatus === 'DELIVERED') return { label: 'Entregado', tone: 'success' }
  if (input.deliveryStatus === 'SHIPPED') {
    if (input.deliveryMethod === 'OWN_ROUTE') return { label: 'En ruta', tone: 'info' }
    const moving = input.deliveryMethod === 'CARRIER' && input.shipmentStatus ? SHIPPED_BY_SHIPMENT[input.shipmentStatus] : undefined
    return moving ?? { label: 'Enviado', tone: 'info' }
  }
  if (input.deliveryMethod === 'STORE_PICKUP') return { label: 'Por entregar', tone: 'info' }
  if (input.deliveryMethod === 'CARRIER') {
    switch (input.shipmentStatus) {
      case 'RETURNED':
        // Handoff 38 §3.1: back to PENDING; the order may buy a new label.
        return { label: 'Devuelto', tone: 'warning' }
      case 'PURCHASING':
        if (input.shipmentPendingReason === 'LABEL_PENDING') return { label: 'Generando guía', tone: 'info' }
        return { label: 'Comprando', tone: 'info' }
      case 'PURCHASE_UNKNOWN':
        // T9: bought and paid, Skydropx still generating the label (resolves on its own).
        if (input.shipmentPendingReason === 'LABEL_PENDING') return { label: 'Generando guía', tone: 'info' }
        return { label: 'Resultado incierto', tone: 'danger' }
      case 'FAILED':
      case 'CANCELLED':
        return { label: 'Sin guía', tone: 'warning' }
      case null:
      case undefined:
        if (!input.hasShipment) return { label: 'Sin guía', tone: 'warning' }
        break
      default:
        return { label: 'Guía activa', tone: 'info' }
    }
  }
  return { label: 'Pendiente', tone: 'warning' }
}

// ─── Actions ───────────────────────────────────────────────────────────────────

const SLICE_ACTIONS: Record<SliceOrderAction, Omit<RowAction, 'key'>> = {
  buy_label: { label: 'Generar guía…', icon: 'i-lucide-file-plus-2' },
  reprint_label: { label: 'Reimprimir guía', icon: 'i-lucide-printer' },
  refresh_tracking: { label: 'Actualizar rastreo', icon: 'i-lucide-refresh-cw' },
  request_pickup: { label: 'Pedir recolección…', icon: 'i-lucide-calendar-clock' },
  // Handoff 39 §1: triggers a provider refund; destructive, confirmed in its dialog.
  cancel_label: { label: 'Cancelar guía…', icon: 'i-lucide-file-x-2', destructive: true },
  reconcile: { label: 'Conciliar…', icon: 'i-lucide-scale' },
  handover: { label: 'Entregar…', icon: 'i-lucide-package-check' },
  collect_balance: { label: 'Cobrar saldo', icon: 'i-lucide-hand-coins' },
}

export function isSliceAction(action: string): action is SliceOrderAction {
  return Object.prototype.hasOwnProperty.call(SLICE_ACTIONS, action)
}

/** The backend's actions this slice can run, in backend order; the rest stay hidden. */
export function orderActionsForSlice(actions: readonly string[] | null | undefined): (RowAction & { key: SliceOrderAction })[] {
  return (actions ?? []).filter(isSliceAction).map((key) => ({ key, ...SLICE_ACTIONS[key] }))
}

// ─── Detail block decoder ─────────────────────────────────────────────────────

const nullableString = z.string().nullish().transform((value) => value ?? null)
const nullableNumber = z.number().nullish().transform((value) => value ?? null)

const PickupRulesSchema = z
  .object({
    available: z.boolean().nullish(),
    requiredAtPurchase: z.boolean().nullish(),
    earliestDate: nullableString,
    latestDate: nullableString,
    weekdaysOnly: z.boolean().nullish(),
    windows: z
      .array(z.object({ from: z.string(), to: z.string() }))
      .nullish()
      .transform((value) => value ?? null),
  })
  .partial()

/** A malformed optional block reads as absent instead of hiding the whole order block. */
function lenient<T extends z.ZodTypeAny>(schema: T) {
  return z.unknown().transform((value): z.infer<T> | null => {
    if (value == null) return null
    const parsed = schema.safeParse(value)
    return parsed.success ? (parsed.data as z.infer<T>) : null
  })
}

const finiteOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const AdjustmentSchema = z.object({
  kind: z.string(),
  previousCents: nullableNumber,
  newCents: nullableNumber,
  reason: nullableString,
  userId: nullableString,
  userName: nullableString,
  createdAt: nullableString,
  // Handoff 41 §4: preset adjustments; an unexpected type reads as absent.
  preset: z.unknown().transform((value) => (typeof value === 'string' ? value : null)),
  value: z.unknown().transform(finiteOrNull),
})

const ShippingSchema = z.object({
  quoteId: nullableString,
  quoteExpiresAt: nullableString,
  selectedOptionId: nullableString,
  provider: nullableString,
  carrier: nullableString,
  service: nullableString,
  etaDays: nullableNumber,
  costCents: nullableNumber,
  creditCents: nullableNumber,
  insuranceCostCents: nullableNumber,
  insuranceChargedToCustomer: z.boolean().nullish().transform((value) => value ?? null),
  /** Declared value of the selected quote (handoff 39 §4); display only. */
  declaredValueCents: nullableNumber,
  pickup: lenient(PickupRulesSchema).optional(),
  computedChargeCents: nullableNumber,
  chargeCents: nullableNumber,
  adjustments: z.array(AdjustmentSchema).nullish().transform((value) => value ?? []),
  // Handoff 41 §3: read leniently, a broken block is `null` and never hides the order.
  support: z.unknown().transform(readShippingSupport),
  freeShippingRemainingCents: z.unknown().transform(finiteOrNull),
})

const PickupLocationSchema = z.object({
  name: nullableString,
  address: z
    .object({
      addressLine1: nullableString,
      addressLine2: nullableString,
      neighborhood: nullableString,
      municipality: nullableString,
      state: nullableString,
      postalCode: nullableString,
      formatted: nullableString,
    })
    .partial()
    .nullish()
    .transform((value) => value ?? null),
  hours: z
    .object({ summary: nullableString })
    .partial()
    .nullish()
    .transform((value) => value ?? null),
  location: z.unknown().optional(),
})

const ShipmentEventSchema = z.object({
  status: z.string(),
  description: nullableString,
  occurredAt: nullableString,
  location: nullableString,
  source: z.string().nullish().transform((value) => value ?? 'SYSTEM'),
})

const ShipmentSchema = z.object({
  id: z.string(),
  saleId: z.string().nullish().transform((value) => value ?? ''),
  provider: z.string().nullish().transform((value) => value ?? ''),
  carrier: nullableString,
  service: nullableString,
  trackingNumber: nullableString,
  trackingUrl: nullableString,
  status: z.string(),
  labelFormat: nullableString,
  labelAvailable: z.boolean().nullish().transform((value) => value ?? false),
  quotedCostCents: nullableNumber,
  costCents: nullableNumber,
  insurance: z
    .object({
      declaredValueCents: nullableNumber,
      costCents: nullableNumber,
      policyNumber: nullableString,
      policyAvailable: z.boolean().nullish().transform((value) => value ?? false),
    })
    .nullish()
    .transform((value) => value ?? null),
  failure: z
    .object({
      code: z.string(),
      message: nullableString,
      at: nullableString,
      // L37: kept only when known; absent (older data) or an unknown value stays absent, never «not charged».
      providerPaymentStatus: z
        .unknown()
        .transform((value): ShipmentProviderPaymentStatus | null | undefined =>
          value === null ? null : value === 'paid' || value === 'refunded' ? value : undefined,
        ),
    })
    .nullish()
    .transform((value) => value ?? null),
  reconciliation: z
    .object({ resolution: z.string(), reason: nullableString, userId: nullableString, at: nullableString })
    .nullish()
    .transform((value) => value ?? null),
  lastEvent: z
    .object({ status: z.string(), description: nullableString, occurredAt: nullableString })
    .nullish()
    .transform((value) => value ?? null),
  labelUrl: nullableString,
  insurancePolicyUrl: nullableString,
  events: z.array(ShipmentEventSchema).nullish().transform((value) => value ?? []),
  purchasedAt: nullableString,
  createdAt: nullableString,
  // Handoff 39 §6.
  pickup: lenient(
    z.object({
      status: nullableString,
      date: nullableString,
      windowFrom: nullableString,
      windowTo: nullableString,
      ref: nullableString,
      rules: lenient(PickupRulesSchema).optional(),
    }),
  ).optional(),
  refund: lenient(z.object({ status: z.string(), refundedCents: nullableNumber, daysRemaining: nullableNumber })).optional(),
  cancellation: lenient(
    z.object({ reason: nullableString, userId: nullableString, requestedAt: nullableString, cancelledAt: nullableString }),
  ).optional(),
  lastTrackedAt: nullableString,
  // Handoff 37 §2.1.1 (T9): LABEL_PENDING while Skydropx generates a bought label.
  pendingReason: nullableString,
})

/** Shipments that do not decode are dropped one by one, so a new field never hides the block. */
const ShipmentsSchema = z
  .array(z.unknown())
  .nullish()
  .transform((value): Shipment[] =>
    (value ?? []).flatMap((raw) => {
      const parsed = ShipmentSchema.safeParse(raw)
      return parsed.success ? [parsed.data as Shipment] : []
    }),
  )

const OrderDetailSchema = z.object({
  deliveryMethod: z.string(),
  pickupBy: nullableString,
  shippingAddressId: nullableString,
  contact: z
    .object({
      customerEmail: nullableString,
      usesStoreEmail: z.boolean(),
      storeEmailConfigured: z.boolean(),
    })
    .nullish()
    .transform((value) => value ?? null),
  pickupLocation: PickupLocationSchema.nullish().transform((value) => value ?? null),
  shipping: ShippingSchema.nullish().transform((value) => value ?? null),
  shipments: ShipmentsSchema,
  actions: z.array(z.string()).nullish().transform((value) => value ?? []),
})

/**
 * The `order` block of GET /sales/:id (passed through by the sale detail decoder). `null` for a
 * counter sale and for a block that does not decode, so the detail renders exactly as before.
 */
export function readOrderDetail(sale: unknown): OrderDetailBlock | null {
  const raw = (sale as { order?: unknown } | null | undefined)?.order
  if (raw == null) return null
  const parsed = OrderDetailSchema.safeParse(raw)
  if (!parsed.success) return null
  const { pickupLocation, ...rest } = parsed.data
  return {
    ...rest,
    pickupLocation: pickupLocation
      ? { name: pickupLocation.name, address: pickupLocation.address, hours: pickupLocation.hours, location: pickupLocation.location ?? null }
      : null,
  }
}
