import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { shipmentsApi } from '../api/shipments.api'
import type { CancelShipmentPayload, CancelShipmentResponse, Shipment } from '../interfaces/shipments.types'
import { cancelErrorMessage, cancelErrorStops, providerVerbatim } from '../utils/shipmentErrors'
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN } from '../utils/shipmentLifecycle'
import { useHeldAttempt, type AttemptOutcome } from './useHeldAttempt'

export type ShipmentCancelResult =
  /** 200: the provider confirmed. */
  | { kind: 'cancelled'; shipment: Shipment }
  /** 202: in review or uncertain. Never retried: tracking (or a manager) reconciles it. */
  | { kind: 'requested'; shipment: Shipment }
  | {
      kind: 'error'
      code: string
      message: string
      /** EP audit: the provider text of PROVIDER_ERROR, shown under `message`. */
      providerText?: string | null
      uncertain: boolean
      stop: boolean
    }
  | { kind: 'pending' }

/**
 * «Cancelar guía» (handoff 39 §1, `delete:Shipment`; risk 1: a cancel triggers a provider refund).
 * Key rules in useHeldAttempt: an attempt is this shipment + this reason; the key is reused only to
 * resend it after an uncertain result, and the reason is locked meanwhile. `202 CANCEL_REQUESTED`
 * and every definite answer end the attempt. The sale and the order lists refresh after every answer
 * (the label status may have moved: e.g. ALREADY_CANCELLED, SHIPMENT_CANCEL_IN_PROGRESS).
 */
export function useShipmentCancel(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const attempt = useHeldAttempt<CancelShipmentPayload>()
  /** The provider of the shipment being cancelled (the 409 does not carry it). */
  let provider: string | null = null

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  function call(shipmentId: string) {
    return (payload: CancelShipmentPayload, key: string) => shipmentsApi.cancel(shipmentId, payload, key)
  }

  function toResult(outcome: AttemptOutcome<CancelShipmentResponse>): ShipmentCancelResult {
    if (outcome.kind === 'pending') return outcome
    refresh()
    if (outcome.kind === 'ok') {
      const { httpStatus, shipment } = outcome.value
      return httpStatus === 202 ? { kind: 'requested', shipment } : { kind: 'cancelled', shipment }
    }
    const { code, details, uncertain } = outcome.error
    return {
      kind: 'error',
      code,
      message: cancelErrorMessage(code, details, provider),
      providerText: providerVerbatim(code, details),
      uncertain,
      stop: cancelErrorStops(code),
    }
  }

  async function cancel(shipment: Pick<Shipment, 'id' | 'provider'>, reason: string): Promise<ShipmentCancelResult> {
    const trimmed = reason.trim()
    if (trimmed.length < CANCEL_REASON_MIN || trimmed.length > CANCEL_REASON_MAX) {
      return { kind: 'error', code: 'CANCEL_REASON_REQUIRED', message: cancelErrorMessage('CANCEL_REASON_REQUIRED', null, shipment.provider), uncertain: false, stop: false }
    }
    if (attempt.isPending.value) return { kind: 'pending' }
    provider = shipment.provider
    return toResult(await attempt.run(shipment.id, { reason: trimmed }, call(shipment.id)))
  }

  /** Resends the uncertain attempt: same shipment, same reason, same key. */
  async function retry(): Promise<ShipmentCancelResult> {
    const held = attempt.held.value
    if (!held) return { kind: 'pending' }
    return toResult(await attempt.retry(call(held.target)))
  }

  return {
    cancel,
    retry,
    isPending: attempt.isPending,
    uncertain: attempt.uncertain,
    /** The locked reason while an uncertain attempt is held. */
    heldReason: computed(() => attempt.held.value?.payload.reason ?? null),
    /** The shipment of the held attempt (the reason is locked only for it). */
    heldShipmentId: computed(() => attempt.held.value?.target ?? null),
  }
}
