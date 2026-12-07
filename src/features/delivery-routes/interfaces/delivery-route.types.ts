import { z } from 'zod'
import { SaleShippingAddressSnapshotSchema } from '@/features/POS/sales/interfaces/sale-shipping-address.schema'
import type { CollectionPaymentMethod } from '@/features/POS/sales/interfaces/sale.types'

/**
 * delivery-route.types.ts — Zod schemas + inferred DTOs + label/tone maps.
 *
 * Locked contract (sdd delivery-routes, design.md §5.1, §5.3, §6.2):
 *   - `SaleDeliveryStatus` widens automatically in `sale.types.ts` via the
 *     derived type once `SHIPPED` is added to `SALE_DELIVERY_STATUS` (S1a).
 *   - Lat/lng on `DeliveryRouteShippingAddress` are OPTIONAL-nullish until the
 *     backend ships the Float? + DTO projection; `.nullish()` tolerates both
 *     omission and null.
 *   - 5-event timeline discriminated union per backend §4 (timeline sorted by
 *     `at` ASC, stops sorted by `sortOrder` ASC — never re-sorted client-side).
 *   - All request payloads are zod-strict whitelists so forbidden keys (id,
 *     tenantId, timeline, activeRouteId, startedAt, completedAt, cancelledAt,
 *     createdAt, updatedAt, status, stops, driver) can NEVER cross the wire
 *     even if a buggy caller forwards them. The backend additionally enforces
 *     this with `forbidNonWhitelisted` → 400; the client pre-validates first.
 *   - Label/tone maps are typed against the inferred `Record<...>` — no string
 *     widening at the call site.
 */

// ─── Primitives ─────────────────────────────────────────────────────────────────
const UuidSchema = z.string().uuid()

// ─── Actor (timeline event) ────────────────────────────────────────────────────
const DeliveryRouteActorSchema = z.object({
  id: z.string(),
  name: z.string(),
})

// ─── Status enums (single source; TS types derived below) ─────────────────────
export const DeliveryRouteStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED'])
export const DeliveryRouteStopStatusSchema = z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'])

// ─── Shipping address (stop projection) ────────────────────────────────────────
// The sale-time snapshot, in the one shape every sale read shares (label, coordinates,
// visualReferences/carrierPhone and the source status; see sale-shipping-address.schema).
export const DeliveryRouteShippingAddressSchema = SaleShippingAddressSnapshotSchema

// ─── Stop ───────────────────────────────────────────────────────────────────────
const DeliveryRouteStopSchema = z.object({
  id: z.string(),
  saleId: z.string(),
  saleFolio: z.string().nullable(),
  sortOrder: z.number(), // 0-based position
  status: DeliveryRouteStopStatusSchema,
  checkedInAt: z.string().nullable(), // ISO 8601
  completedAt: z.string().nullable(), // ISO 8601
  customer: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      // Handoff 48 §3.1 (D24): full E.164 with read:CustomerPhone, masked («55 **** 5678») without
      // it, null without a phone. Optional for older payloads.
      phone: z.string().nullable().optional(),
    })
    .nullable(),
  shippingAddress: DeliveryRouteShippingAddressSchema.nullable(),
  // Handoff 48 §4 (D25): why the stop was not delivered (null unless SKIPPED). Optional for older payloads.
  skippedReason: z.string().nullable().optional(),
  // Handoff 58 (ENVIOS-06): when the stop was skipped; null for skips recorded before the field
  // (use completedAt then). Optional for older payloads.
  skippedAt: z.string().nullable().optional(),
  // Handoff 48 §3.1 (D24): the sale balance to collect; null when the sale is not readable.
  balance: z
    .object({ totalCents: z.number(), paidCents: z.number(), debtCents: z.number() })
    .nullable()
    .optional(),
})

// ─── Timeline discriminated union (5 events, backend §4) ───────────────────────
// Handoff 58 (ENVIOS-06): every event's `actor` is the logged-in user who did it, or null for
// history recorded before the backend stored it (and for deleted users).
export const DeliveryRouteTimelineEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ROUTE_CREATED'), at: z.string(), actor: DeliveryRouteActorSchema.nullable() }),
  z.object({
    type: z.literal('ROUTE_STARTED'),
    at: z.string(),
    actor: DeliveryRouteActorSchema.nullable(),
  }),
  z.object({
    type: z.literal('STOP_CHECKED_IN'),
    at: z.string(),
    stopId: z.string(),
    sortOrder: z.number(),
    actor: DeliveryRouteActorSchema.nullable(),
  }),
  // Handoff 48 §4 (D25): a stop marked «No entregada», with its reason.
  z.object({
    type: z.literal('STOP_SKIPPED'),
    at: z.string(),
    stopId: z.string(),
    sortOrder: z.number(),
    reason: z.string().nullable(),
    actor: DeliveryRouteActorSchema.nullable(),
  }),
  z.object({
    type: z.literal('ROUTE_COMPLETED'),
    at: z.string(),
    actor: DeliveryRouteActorSchema.nullable(),
  }),
  z.object({
    type: z.literal('ROUTE_CANCELLED'),
    at: z.string(),
    actor: DeliveryRouteActorSchema.nullable(),
  }),
])

// ─── Response DTO ───────────────────────────────────────────────────────────────
export const DeliveryRouteResponseSchema = z.object({
  id: z.string(),
  status: DeliveryRouteStatusSchema,
  driver: z.object({ id: z.string(), name: z.string(), email: z.string() }).nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  notes: z.string().nullable(), // ≤ 280, trimmed by backend
  stops: z.array(DeliveryRouteStopSchema), // sorted by sortOrder ASC
  timeline: z.array(DeliveryRouteTimelineEventSchema),
  // Handoff 63 §5: cash collected on this route that no cashier has received yet (0 = none).
  // Optional: older responses do not carry it.
  pendingCashCents: z.number().int().nonnegative().optional(),
})

/**
 * Transfer response (T3 S2/S4) — a TUPLE of both affected routes, NOT a single
 * route. The client MUST refresh both detail slots after a successful move.
 */
const TransferDeliveryRouteStopResponseSchema = z.object({
  originRoute: DeliveryRouteResponseSchema,
  destinationRoute: DeliveryRouteResponseSchema,
})

// ─── Request payloads (whitelisted; nothing else crosses the wire) ────────────
// forbidNonWhitelisted: NEVER id/tenantId/createdAt/updatedAt/timeline/activeRouteId.
// .strict() forbids unknown keys; combined with the explicit whitelist this is
// the client-side mirror of the backend `forbidNonWhitelisted` behavior.
export const CreateDeliveryRouteSchema = z
  .object({
    saleIds: z.array(UuidSchema).min(1, 'Selecciona al menos una venta'),
    // Audit ENVIOS-12: never the zod default «Invalid uuid» under «Repartidor».
    driverUserId: z.string({ message: 'Selecciona un repartidor' }).uuid('Selecciona un repartidor'),
    notes: z.string().trim().max(280, 'Máximo 280 caracteres').optional(),
  })
  .strict()

export const UpdateDeliveryRouteSchema = z
  .object({
    driverUserId: UuidSchema.optional(),
    // null clears the notes field (PATCH semantics).
    notes: z.string().trim().max(280, 'Máximo 280 caracteres').nullable().optional(),
  })
  .strict()

export const AppendDeliveryRouteStopSchema = z
  .object({
    saleId: UuidSchema,
  })
  .strict()

/**
 * POST /delivery-routes/:routeId/stops/:stopId/transfer body (T3 S2/S4).
 * Only `destinationRouteId` crosses the wire — the origin route + stop come
 * from the URL path; .strict() is the client-side mirror of the backend's
 * forbidNonWhitelisted.
 */
const TransferDeliveryRouteStopSchema = z
  .object({
    destinationRouteId: UuidSchema,
  })
  .strict()

/** POST /delivery-routes/:id/stops/:stopId/skip body (handoff 48 §4): 3–500 chars after trimming. */
export const SKIP_REASON_MIN = 3
export const SKIP_REASON_MAX = 500
export interface SkipDeliveryRouteStopRequest {
  reason: string
}

/**
 * POST /delivery-routes/:id/stops/:stopId/payments body (handoff 48 §3.2) — the same shape as
 * `POST /sales/:id/payments`. The driver who calls it is recorded as the collector. The stop is
 * charged through the POS collection core, so `method` is the POS collection tender, incl. D31
 * `voucher` («Vales») and `other` («Otro»).
 */
export interface StopPaymentEntry {
  method: CollectionPaymentMethod
  amountCents: number
  reference?: string
  paymentMethodId?: string
}
export interface StopPaymentRequest {
  payments: StopPaymentEntry[]
  cashSessionId?: string
}
export interface StopPaymentResponse {
  routeId: string
  stopId: string
  saleId: string
  paidCents: number
  debtCents: number
  totalCents: number
  paymentStatus: string
  paymentIds: string[]
}

export const ReorderDeliveryRouteStopsSchema = z
  .object({
    orderedStopIds: z.array(UuidSchema).min(1, 'La ruta debe tener al menos una parada'),
  })
  .strict()

// ─── Inferred TS types ─────────────────────────────────────────────────────────
export type DeliveryRouteStatus = z.infer<typeof DeliveryRouteStatusSchema>
export type DeliveryRouteStopStatus = z.infer<typeof DeliveryRouteStopStatusSchema>
export type DeliveryRouteShippingAddress = z.infer<typeof DeliveryRouteShippingAddressSchema>
export type DeliveryRouteStop = z.infer<typeof DeliveryRouteStopSchema>
export type DeliveryRouteTimelineEvent = z.infer<typeof DeliveryRouteTimelineEventSchema>
export type DeliveryRouteResponseDto = z.infer<typeof DeliveryRouteResponseSchema>
export type TransferDeliveryRouteStopResponseDto = z.infer<
  typeof TransferDeliveryRouteStopResponseSchema
>
export type CreateDeliveryRouteRequest = z.infer<typeof CreateDeliveryRouteSchema>
export type UpdateDeliveryRouteRequest = z.infer<typeof UpdateDeliveryRouteSchema>
export type AppendDeliveryRouteStopRequest = z.infer<typeof AppendDeliveryRouteStopSchema>
export type TransferDeliveryRouteStopRequest = z.infer<typeof TransferDeliveryRouteStopSchema>
export type ReorderDeliveryRouteStopsRequest = z.infer<typeof ReorderDeliveryRouteStopsSchema>

// ─── Label / tone maps (single source for table cells + timeline) ─────────────
// Typed against the inferred Record<…> so adding a new status without a label
// is a compile-time error (no silent widening).
export const DELIVERY_ROUTE_STATUS_LABELS: Record<DeliveryRouteStatus, string> = {
  DRAFT: 'Borrador',
  ACTIVE: 'Activa',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
}

// Draft and cancelled are neutral; warning is reserved for a pending issue, which
// the list shows as an inline "aviso" marker beside the badge.
export const DELIVERY_ROUTE_STATUS_TONES: Record<
  DeliveryRouteStatus,
  'success' | 'info' | 'neutral'
> = {
  DRAFT: 'neutral',
  ACTIVE: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
}

// Pending is neutral and the stop in progress is info; a skipped stop went off
// plan, so it reads as warning (never danger).
export const DELIVERY_ROUTE_STOP_STATUS_TONES: Record<
  DeliveryRouteStopStatus,
  'success' | 'info' | 'warning' | 'neutral'
> = {
  PENDING: 'neutral',
  IN_PROGRESS: 'info',
  COMPLETED: 'success',
  SKIPPED: 'warning',
}

export const DELIVERY_ROUTE_STOP_STATUS_LABELS: Record<DeliveryRouteStopStatus, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En curso',
  COMPLETED: 'Entregada',
  SKIPPED: 'Omitida',
}