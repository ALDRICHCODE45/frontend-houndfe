import { toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { shipmentsApi } from '../api/shipments.api'
import type { PickupRequestPayload, PickupRequestResponse, PickupWindow, Shipment } from '../interfaces/shipments.types'
import { pickupErrorMessage, pickupErrorStops, providerVerbatim } from '../utils/shipmentErrors'
import { useHeldAttempt, type AttemptOutcome } from './useHeldAttempt'

export interface PickupOfferedRange {
  earliestDate: string | null
  latestDate: string | null
  windows: PickupWindow[] | null
}

export type PickupRequestResult =
  /** 200: the carrier confirmed (window may be the provider's). */
  | { kind: 'requested'; shipment: Shipment }
  /** 202 `pickup.status: UNKNOWN`: never retried; check the provider panel. */
  | { kind: 'unknown'; shipment: Shipment }
  | {
      kind: 'error'
      code: string
      message: string
      /** EP audit: the provider text of PROVIDER_ERROR / PROVIDER_VALIDATION, shown under `message`. */
      providerText?: string | null
      uncertain: boolean
      stop: boolean
      range?: PickupOfferedRange
    }
  | { kind: 'pending' }

function offeredRange(details: Record<string, unknown> | null): PickupOfferedRange {
  const str = (value: unknown) => (typeof value === 'string' ? value : null)
  return {
    earliestDate: str(details?.earliestDate),
    latestDate: str(details?.latestDate),
    windows: Array.isArray(details?.windows) ? (details.windows as PickupWindow[]) : null,
  }
}

/**
 * «Pedir recolección» (handoff 39 §2, `create:Shipment`; a pickup may be charged, so it follows the
 * money rules): key rules in useHeldAttempt (an attempt = this shipment + this date/window body).
 * A `202` UNKNOWN pickup and every definite answer end the attempt. The sale and the lists refresh
 * after every answer.
 */
export function usePickupRequest(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const attempt = useHeldAttempt<PickupRequestPayload>()
  let provider: string | null = null

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  function call(shipmentId: string) {
    return (payload: PickupRequestPayload, key: string) => shipmentsApi.requestPickup(shipmentId, payload, key)
  }

  function toResult(outcome: AttemptOutcome<PickupRequestResponse>): PickupRequestResult {
    if (outcome.kind === 'pending') return outcome
    refresh()
    if (outcome.kind === 'ok') {
      const { httpStatus, shipment } = outcome.value
      return httpStatus === 202 ? { kind: 'unknown', shipment } : { kind: 'requested', shipment }
    }
    const { code, details, uncertain } = outcome.error
    const result: PickupRequestResult = {
      kind: 'error',
      code,
      message: pickupErrorMessage(code, details, provider),
      providerText: providerVerbatim(code, details),
      uncertain,
      stop: pickupErrorStops(code),
    }
    if (code === 'PICKUP_DATE_OUT_OF_RANGE') result.range = offeredRange(details)
    return result
  }

  async function request(shipment: Pick<Shipment, 'id' | 'provider'>, payload: PickupRequestPayload): Promise<PickupRequestResult> {
    if (attempt.isPending.value) return { kind: 'pending' }
    provider = shipment.provider
    return toResult(await attempt.run(shipment.id, payload, call(shipment.id)))
  }

  /** Resends the uncertain attempt: same shipment, same body, same key. */
  async function retry(): Promise<PickupRequestResult> {
    const held = attempt.held.value
    if (!held) return { kind: 'pending' }
    return toResult(await attempt.retry(call(held.target)))
  }

  return {
    request,
    retry,
    isPending: attempt.isPending,
    uncertain: attempt.uncertain,
    /** The locked body while an uncertain attempt is held. */
    held: attempt.held,
  }
}
