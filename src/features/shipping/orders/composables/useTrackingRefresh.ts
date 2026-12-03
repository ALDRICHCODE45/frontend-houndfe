import { reactive, ref } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { shipmentsApi } from '../api/shipments.api'
import type { Shipment } from '../interfaces/shipments.types'
import { readShipmentError, trackingRefreshErrorMessage } from '../utils/shipmentErrors'

export type TrackingRefreshResult =
  | { kind: 'refreshed'; shipment: Shipment }
  /** `429 TRACKING_REFRESH_TOO_SOON`: the countdown has started. */
  | { kind: 'too_soon'; retryAfterSeconds: number; message: string }
  /** Still counting down from an earlier answer: nothing was sent. */
  | { kind: 'cooldown'; retryAfterSeconds: number }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'pending' }

/** Handoff 38 §2: one pull per shipment per minute; a `502` spends the slot too. */
const SLOT_SECONDS = 60
/** Answers after which the shipment changed (or is gone): the sale is read again. */
const REFRESHES_SALE: ReadonlySet<string> = new Set(['SHIPMENT_NOT_TRACKABLE', 'SHIPMENT_NOT_FOUND'])

// Shared by every screen (detail block and «Pedidos» row menu): the limit is per shipment, not per view.
const cooldownUntil = reactive(new Map<string, number>())
const refreshedAtById = reactive(new Map<string, string>())
const inFlight = reactive(new Set<string>())
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | null = null

function tick() {
  now.value = Date.now()
  for (const [id, until] of cooldownUntil) if (until <= now.value) cooldownUntil.delete(id)
  if (cooldownUntil.size === 0 && ticker !== null) {
    clearInterval(ticker)
    ticker = null
  }
}

function startCooldown(shipmentId: string, seconds: number) {
  now.value = Date.now()
  cooldownUntil.set(shipmentId, now.value + seconds * 1000)
  if (ticker === null) ticker = setInterval(tick, 1000)
}

/** Tests only: forget every countdown and refresh time. */
export function resetTrackingCooldowns() {
  if (ticker !== null) clearInterval(ticker)
  ticker = null
  cooldownUntil.clear()
  refreshedAtById.clear()
  inFlight.clear()
  now.value = Date.now()
}

function headerOf(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null
  const getter = (headers as { get?: (key: string) => unknown }).get
  const value = typeof getter === 'function' ? getter.call(headers, name) : (headers as Record<string, unknown>)[name]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

/** `Retry-After` (seconds or an HTTP date) first, then `details.retryAfterSeconds`, else a minute. */
function retryAfterSeconds(error: unknown, details: Record<string, unknown> | null): number {
  const header = headerOf((error as { response?: { headers?: unknown } } | null)?.response?.headers, 'retry-after')
  if (header !== null) {
    const seconds = Number(header)
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds)
    const at = Date.parse(header)
    if (!Number.isNaN(at) && at > Date.now()) return Math.ceil((at - Date.now()) / 1000)
  }
  const fromDetails = details?.retryAfterSeconds
  if (typeof fromDetails === 'number' && Number.isFinite(fromDetails) && fromDetails > 0) return Math.ceil(fromDetails)
  return SLOT_SECONDS
}

/**
 * «Actualizar rastreo» (handoff 38 §2, backend action `refresh_tracking`): POST
 * /shipments/:id/tracking/refresh, then the sale and the order lists are read again. A success starts
 * the 60 s countdown of the slot it spent; a `429` starts one from `Retry-After` («Podrás actualizar en
 * N s»). Countdowns are shared by every screen of the session. Also allowed while CANCEL_REQUESTED
 * (handoff 39 §5: it reconciles the cancel).
 */
export function useTrackingRefresh() {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()

  function refreshSale(saleId: string) {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, saleId) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  function secondsLeft(shipmentId: string): number {
    const until = cooldownUntil.get(shipmentId)
    return until ? Math.max(0, Math.ceil((until - now.value) / 1000)) : 0
  }

  function cooldownText(shipmentId: string): string | null {
    const seconds = secondsLeft(shipmentId)
    return seconds > 0 ? `Podrás actualizar en ${seconds} s` : null
  }

  async function refresh(shipmentId: string, saleId: string): Promise<TrackingRefreshResult> {
    if (inFlight.has(shipmentId)) return { kind: 'pending' }
    const waiting = secondsLeft(shipmentId)
    if (waiting > 0) return { kind: 'cooldown', retryAfterSeconds: waiting }
    inFlight.add(shipmentId)
    try {
      const shipment = await shipmentsApi.refreshTracking(shipmentId)
      refreshedAtById.set(shipmentId, new Date().toISOString())
      // The pull spent this minute's slot: count it down here instead of waiting for a 429.
      startCooldown(shipmentId, SLOT_SECONDS)
      refreshSale(saleId)
      return { kind: 'refreshed', shipment }
    } catch (error) {
      const { code, details } = readShipmentError(error)
      if (code === 'TRACKING_REFRESH_TOO_SOON') {
        const seconds = retryAfterSeconds(error, details)
        startCooldown(shipmentId, seconds)
        return { kind: 'too_soon', retryAfterSeconds: seconds, message: 'El rastreo se actualizó hace un momento.' }
      }
      if (code === 'PROVIDER_ERROR') startCooldown(shipmentId, SLOT_SECONDS)
      if (REFRESHES_SALE.has(code)) refreshSale(saleId)
      return { kind: 'error', code, message: trackingRefreshErrorMessage(code, details) }
    } finally {
      inFlight.delete(shipmentId)
    }
  }

  return {
    refresh,
    secondsLeft,
    cooldownText,
    isRefreshing: (shipmentId: string) => inFlight.has(shipmentId),
    /** When this session last refreshed the shipment (ISO), `null` when it did not. */
    refreshedAt: (shipmentId: string) => refreshedAtById.get(shipmentId) ?? null,
  }
}
