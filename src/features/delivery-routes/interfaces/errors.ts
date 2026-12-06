/**
 * Domain error codes + Spanish user-facing copy for the DeliveryRoute module.
 *
 * Locked contract (sdd delivery-routes, design.md §7.1, §7.2):
 *   - The backend emits `{ statusCode, error: <CODE>, message, timestamp }`.
 *     The CODE lives in `error` (NOT `message`) — same defensive shape as
 *     `extractPaymentDetailErrorCode`. Reading `message` would couple us to a
 *     corrupted domain map (Nest class-validator uses `message: string[]`).
 *   - Specific codes surface a specific Spanish toast; anything else falls
 *     back to the generic `normalizeApiError` helper in `error.utils.ts`.
 *   - Channel routing per code is owned by `surfaceDeliveryRouteError` (see
 *     design §7.2): toast vs inline field vs full-page "Ruta no encontrada".
 */

import { normalizeApiError } from '@/core/shared/utils/error.utils'

export type DeliveryRouteDomainErrorCode =
  | 'DELIVERY_ROUTE_INVALID_TRANSITION'
  | 'DELIVERY_ROUTE_STOP_SALE_NOT_ELIGIBLE'
  | 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE'
  | 'ENTITY_NOT_FOUND'

/**
 * DELIVERY_ROUTE_ERROR_MAP — Domain code → user-facing Spanish copy.
 * Copy matches design §7.1 verbatim. Do not edit without updating the spec.
 */
export const DELIVERY_ROUTE_ERROR_MAP: Record<DeliveryRouteDomainErrorCode, string> = {
  DELIVERY_ROUTE_INVALID_TRANSITION:
    'La ruta no permite esta acción en su estado actual.',
  DELIVERY_ROUTE_STOP_SALE_NOT_ELIGIBLE:
    'Una de las ventas no es elegible (debe estar pendiente o enviada y tener dirección de envío).',
  DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE:
    'Una de las ventas ya pertenece a otra ruta activa.',
  ENTITY_NOT_FOUND: 'Ruta no encontrada.',
}

interface MaybeAxiosError {
  response?: { data?: { error?: unknown } }
}

/**
 * extractDeliveryRouteErrorCode — pure extractor.
 *
 * Reads ONLY `error.response.data.error` (never `error.message`). Returns the
 * domain code when it is a known key, otherwise `null`. Mirrors
 * `extractPaymentDetailErrorCode`.
 *
 * Pure: never throws; accepts `unknown` so callers don't have to cast.
 */
export function extractDeliveryRouteErrorCode(
  error: unknown,
): DeliveryRouteDomainErrorCode | null {
  const maybe = error as MaybeAxiosError
  const code = maybe?.response?.data?.error
  if (typeof code === 'string' && code in DELIVERY_ROUTE_ERROR_MAP) {
    return code as DeliveryRouteDomainErrorCode
  }
  return null
}

interface MaybeConflictError {
  response?: { data?: { error?: unknown, conflictSaleIds?: unknown } }
}

/**
 * extractSaleConflictIds — pure extractor for the 409 conflict payload.
 *
 * The backend emits the conflicting sale ids as a **FLAT** `conflictSaleIds:
 * string[]` on `error.response.data` (never nested under `details`). An empty
 * array is valid: the conflict is detected in a race, so the caller must still
 * treat the request as conflicted (the boolean signal is the code, not the
 * array length).
 *
 * Returns:
 *   - `string[]` (possibly empty) when the error IS the active-route conflict,
 *   - `null` for any other code / a missing envelope.
 */
export function extractSaleConflictIds(error: unknown): string[] | null {
  const maybe = error as MaybeConflictError
  const data = maybe?.response?.data
  if (!data || data.error !== 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE') {
    return null
  }
  if (!Array.isArray(data.conflictSaleIds)) return []
  return data.conflictSaleIds.filter((id): id is string => typeof id === 'string')
}

// ─── T3 S2/S4 — draft-to-draft transfer errors ──────────────────────────────

/**
 * DeliveryRouteTransferReason — the FLAT `reason` value the backend emits on a
 * `422 DELIVERY_ROUTE_INVALID_TRANSITION` for the transfer endpoint.
 *
 * IMPORTANT: the reason is NOT the error code and is NOT nested under
 * `details`. It lives at `response.data.reason` (flat). The error code stays
 * `DELIVERY_ROUTE_INVALID_TRANSITION` for all four reasons.
 */
export type DeliveryRouteTransferReason =
  | 'SAME_ROUTE_TRANSFER'
  | 'NOT_DRAFT'
  | 'UNKNOWN_STOP_ID'
  | 'DESTINATION_ALREADY_HAS_SALE'

/** Flat reason → Spanish copy for the inline dialog message. */
export const DELIVERY_ROUTE_TRANSFER_REASON_MAP: Record<DeliveryRouteTransferReason, string> = {
  SAME_ROUTE_TRANSFER: 'La ruta de destino debe ser diferente a la ruta actual.',
  NOT_DRAFT: 'Solo puedes mover paradas entre rutas en borrador.',
  UNKNOWN_STOP_ID: 'La parada ya no existe en esta ruta.',
  DESTINATION_ALREADY_HAS_SALE: 'La ruta de destino ya tiene esta venta.',
}

/** 403 INSUFFICIENT_PERMISSIONS on the transfer mutation (dialog stays open). */
export const DELIVERY_ROUTE_TRANSFER_FORBIDDEN_MESSAGE =
  'No tienes permisos para mover esta parada.'

/** 403 while loading the destination list (list read permission is not implied). */
export const DELIVERY_ROUTE_TRANSFER_DESTINATIONS_FORBIDDEN_MESSAGE =
  'No tienes permisos para consultar las rutas de destino.'

interface MaybeTransferError {
  response?: {
    status?: number
    data?: { error?: unknown, reason?: unknown }
  }
}

/**
 * extractDeliveryRouteTransferReason — pure extractor for the FLAT reason.
 *
 * Reads ONLY `error.response.data.reason`. Returns the reason when it is a known
 * key, otherwise `null`. Never throws.
 */
export function extractDeliveryRouteTransferReason(
  error: unknown,
): DeliveryRouteTransferReason | null {
  const maybe = error as MaybeTransferError
  const reason = maybe?.response?.data?.reason
  if (typeof reason === 'string' && reason in DELIVERY_ROUTE_TRANSFER_REASON_MAP) {
    return reason as DeliveryRouteTransferReason
  }
  return null
}

/**
 * resolveTransferErrorMessage — pure, defensive mapping of a transfer failure
 * to a user-facing Spanish message. Priority:
 *   1. flat transfer reason (422)
 *   2. domain error code (409 conflict / 404 / generic 422)
 *   3. flat HTTP status 403 (INSUFFICIENT_PERMISSIONS)
 *   4. normalizeApiError fallback
 *
 * Used by the dialog to render the inline error and KEEP the dialog open.
 * Never throws.
 */
export function resolveTransferErrorMessage(
  error: unknown,
  fallback = 'No se pudo mover la parada',
): string {
  const reason = extractDeliveryRouteTransferReason(error)
  if (reason) return DELIVERY_ROUTE_TRANSFER_REASON_MAP[reason]

  const code = extractDeliveryRouteErrorCode(error)
  if (code) return DELIVERY_ROUTE_ERROR_MAP[code]

  const status = (error as MaybeTransferError | null | undefined)?.response?.status
  if (status === 403) return DELIVERY_ROUTE_TRANSFER_FORBIDDEN_MESSAGE

  return normalizeApiError(error, fallback).message
}

/**
 * resolveTransferDestinationsErrorMessage — pure mapping for a failed
 * destination-list fetch. A 403 is graceful (permission message) because the
 * destination list's read permission does NOT imply update on the destination.
 */
export function resolveTransferDestinationsErrorMessage(
  error: unknown,
  fallback = 'No se pudieron cargar las rutas de destino.',
): string {
  const status = (error as MaybeTransferError | null | undefined)?.response?.status
  if (status === 403) return DELIVERY_ROUTE_TRANSFER_DESTINATIONS_FORBIDDEN_MESSAGE
  return normalizeApiError(error, fallback).message
}

// ─── Surfacing channel (design §7.2) ────────────────────────────────────────

/**
 * DeliveryRouteErrorChannel — Where the user sees the error.
 *
 *   - `toast`      : surface a `<UToast>` (default). Used for transition /
 *                    conflict / generic failures.
 *   - `inline`     : render the message as a field-level error (e.g. the
 *                    picker / slideover). Used for `STOP_SALE_NOT_ELIGIBLE`
 *                    on create + append-stop.
 *   - `full-page`  : render a full-page not-found state ("Ruta no
 *                    encontrada"). Used for `ENTITY_NOT_FOUND` on detail.
 *
 * Each channel produces a different "side-effect collaborator" object so the
 * helper stays decoupled from any specific toast runtime / inline render
 * function / route component.
 */
export type DeliveryRouteErrorChannel = 'toast' | 'inline' | 'full-page'

/**
 * DeliveryRouteErrorSurface — Channel-specific collaborators.
 *
 * The `surfaceDeliveryRouteError` helper delegates the visible side-effect to
 * these functions so the unit test can assert the channel routing without
 * mounting any Vue component. The defaults are the standard production wiring
 * (toast → `addToast`, inline → `setInlineError`, full-page → `setFullPage`).
 *
 * `setInlineError` and `setFullPage` are optional — when omitted, an inline /
 * full-page code falls back to the toast channel (preserving the spec wording
 * while letting call sites opt in to richer surfacing as it lands).
 */
export interface DeliveryRouteErrorSurface {
  addToast: (toast: { title: string; description?: string; color: 'success' | 'error' | 'warning' }) => void
  setInlineError?: (message: string) => void
  setFullPage?: (code: DeliveryRouteDomainErrorCode) => void
}

/**
 * Default channel routing per domain code (design §7.2 table).
 *
 * S5a only consumes the `toast` channel (the reorder panel is the only
 * S5a caller and only fires toasts on 422 INVALID_TRANSITION). S5b / S6a
 * mutation composables will pass `inline` for `STOP_SALE_NOT_ELIGIBLE` and
 * `full-page` for `ENTITY_NOT_FOUND` on detail fetches.
 */
function defaultChannelFor(code: DeliveryRouteDomainErrorCode): DeliveryRouteErrorChannel {
  switch (code) {
    case 'DELIVERY_ROUTE_STOP_SALE_NOT_ELIGIBLE':
      return 'inline'
    case 'ENTITY_NOT_FOUND':
      // 404 is either toast (action) or full-page (detail fetch) — the caller
      // picks. We default to full-page to surface the absence safely; callers
      // that want a toast for an action mutation explicitly pass channel='toast'.
      return 'full-page'
    case 'DELIVERY_ROUTE_INVALID_TRANSITION':
    case 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE':
      return 'toast'
    default:
      return 'toast'
  }
}

/**
 * surfaceDeliveryRouteError — Single pure router for every DeliveryRoute
 * mutation. Maps the domain code to the right Spanish copy and delegates to
 * the matching collaborator on `surface`. Falls back to `normalizeApiError`
 * (from `@/core/shared/utils/error.utils`) for non-domain failures.
 *
 * Pure: never throws; accepts `unknown` so callers don't have to cast.
 *
 * Reused by S5a (useReorderStops) and S5b (useDeleteDeliveryRoute,
 * useStartDeliveryRoute, useCancelDeliveryRoute, useAppendDeliveryRouteStop)
 * to keep the error wording + channel routing in ONE place.
 */
/**
 * Audit ENVIOS-14: the 422 NOT_ELIGIBLE carries a flat `reason`; `DELIVERY_METHOD_NOT_OWN_ROUTE`
 * (carrier / store pickup order) gets its own copy instead of the status/address text.
 */
export const NOT_OWN_ROUTE_MESSAGE =
  'La venta no es de reparto propio: los pedidos por paquetería o para recoger en tienda no van en rutas.'
function notOwnRouteMessage(error: unknown, code: DeliveryRouteDomainErrorCode): string | null {
  if (code !== 'DELIVERY_ROUTE_STOP_SALE_NOT_ELIGIBLE') return null
  const reason = (error as { response?: { data?: { reason?: unknown } } })?.response?.data?.reason
  return reason === 'DELIVERY_METHOD_NOT_OWN_ROUTE' ? NOT_OWN_ROUTE_MESSAGE : null
}

export function surfaceDeliveryRouteError(
  error: unknown,
  channel: DeliveryRouteErrorChannel,
  surface: DeliveryRouteErrorSurface,
  fallbackTitle = 'No se pudo completar la operación',
): void {
  const code = extractDeliveryRouteErrorCode(error)

  if (code) {
    // Caller-specified channel wins (e.g. ENTITY_NOT_FOUND on an action
    // mutation → toast instead of the default full-page). If the resolved
    // channel doesn't have a collaborator (e.g. channel='inline' but no
    // setInlineError), we fall through to the toast channel.
    const resolvedChannel: DeliveryRouteErrorChannel = channel ?? defaultChannelFor(code)
    const message = notOwnRouteMessage(error, code) ?? DELIVERY_ROUTE_ERROR_MAP[code]

    if (resolvedChannel === 'inline' && surface.setInlineError) {
      surface.setInlineError(message)
      return
    }
    if (resolvedChannel === 'full-page' && surface.setFullPage) {
      surface.setFullPage(code)
      return
    }
    surface.addToast({ title: message, color: 'error' })
    return
  }

  // Audit ENVIOS-01 (handoff 48 §1): a 403 on a route action is someone else's route (or a
  // management action without create:DeliveryRoute) — say so in Spanish, never a raw error.
  if (statusOf(error) === 403) {
    surface.addToast({ title: DELIVERY_ROUTE_FORBIDDEN_MESSAGE, color: 'error' })
    return
  }

  // Non-domain error (transport failure, 5xx, unknown code) — always toast.
  const normalized = normalizeApiError(error, fallbackTitle)
  surface.addToast({
    title: fallbackTitle,
    description: normalized.message,
    color: 'error',
  })
}
// ─── Handoff 48 (ENVIOS-01, D24, D25) ───────────────────────────────────────

/** 403 on a route-scoped action: not the caller's route, or a management action without the permission. */
export const DELIVERY_ROUTE_FORBIDDEN_MESSAGE =
  'Esta ruta no está asignada a ti o no tienes permiso para esta acción.'

/** `details.reason` of a `422 DELIVERY_ROUTE_INVALID_TRANSITION` on skip / stop payment. */
export type DeliveryRouteStopActionReason =
  | 'SKIP_NOT_ACTIVE'
  | 'STOP_INVALID_TRANSITION'
  | 'UNKNOWN_STOP_ID'
  | 'PAYMENT_ROUTE_NOT_ACTIVE'
  | 'STOP_SKIPPED'

export const DELIVERY_ROUTE_STOP_ACTION_REASON_MAP: Record<DeliveryRouteStopActionReason, string> = {
  SKIP_NOT_ACTIVE: 'Solo puedes marcar una parada como no entregada en una ruta activa.',
  STOP_INVALID_TRANSITION: 'Esta parada ya se entregó o ya se marcó como no entregada.',
  UNKNOWN_STOP_ID: 'La parada ya no existe en esta ruta.',
  PAYMENT_ROUTE_NOT_ACTIVE: 'Solo puedes cobrar en una ruta activa o completada.',
  STOP_SKIPPED: 'Esta parada se marcó como no entregada: no se puede cobrar desde la ruta.',
}

const STOP_ACTION_CODE_MAP: Record<string, string> = {
  SKIP_REASON_REQUIRED: 'Escribe el motivo (al menos 3 caracteres).',
  SKIP_REASON_TOO_LONG: 'El motivo admite hasta 500 caracteres.',
  SALE_FULLY_PAID: 'La venta ya está pagada: no hay saldo por cobrar.',
  NO_OUTSTANDING_DEBT: 'La venta ya está pagada: no hay saldo por cobrar.',
  PAYMENT_AMOUNT_INVALID: 'Revisa el monto: debe ser mayor a cero y no superar el saldo.',
  PAYMENT_EXCEEDS_DEBT: 'El monto supera el saldo por cobrar. Revisa el saldo.',
  IDEMPOTENCY_KEY_REQUIRED: 'No se pudo registrar el cobro. Intenta de nuevo.',
  IDEMPOTENCY_KEY_CONFLICT: 'Este cobro ya se envió con otros datos. Revisa el saldo e intenta de nuevo.',
  SALE_NOT_FOUND: 'No encontramos la venta de esta parada.',
}

function statusOf(error: unknown): number | null {
  const status = (error as { response?: { status?: unknown } } | null | undefined)?.response?.status
  return typeof status === 'number' ? status : null
}

function stopActionReason(error: unknown): DeliveryRouteStopActionReason | null {
  const data = (error as { response?: { data?: { reason?: unknown; details?: { reason?: unknown } } } })?.response?.data
  const reason = data?.details?.reason ?? data?.reason
  return typeof reason === 'string' && reason in DELIVERY_ROUTE_STOP_ACTION_REASON_MAP
    ? (reason as DeliveryRouteStopActionReason)
    : null
}

/** Every code the body names: `code`, `error`, and the validation `message` list. */
function bodyCodes(error: unknown): string[] {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  if (!data) return []
  const codes: string[] = []
  for (const value of [data.code, data.error]) if (typeof value === 'string') codes.push(value)
  const message = data.message
  if (Array.isArray(message)) codes.push(...message.filter((m): m is string => typeof m === 'string'))
  else if (typeof message === 'string') codes.push(message)
  return codes
}

/**
 * resolveStopActionErrorMessage — the Spanish reason of a failed «No entregada» or «Cobrar».
 * Priority: 403 → the stop-action reason → a known body code → the route domain code → 404 →
 * `normalizeApiError` with the caller's fallback. Pure; never throws.
 */
export function resolveStopActionErrorMessage(
  error: unknown,
  fallback = 'No se pudo completar la operación',
): string {
  if (statusOf(error) === 403) return DELIVERY_ROUTE_FORBIDDEN_MESSAGE
  const reason = stopActionReason(error)
  if (reason) return DELIVERY_ROUTE_STOP_ACTION_REASON_MAP[reason]
  const known = bodyCodes(error).find((code) => code in STOP_ACTION_CODE_MAP)
  if (known) return STOP_ACTION_CODE_MAP[known]!
  const domain = extractDeliveryRouteErrorCode(error)
  if (domain) return DELIVERY_ROUTE_ERROR_MAP[domain]
  if (statusOf(error) === 404) return DELIVERY_ROUTE_ERROR_MAP.ENTITY_NOT_FOUND
  return normalizeApiError(error, fallback).message
}
