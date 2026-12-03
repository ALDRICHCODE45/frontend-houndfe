import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { shipmentsApi } from '../api/shipments.api'
import type { ReconcilePayload, Shipment } from '../interfaces/shipments.types'
import { readShipmentError, reconcileErrorMessage } from '../utils/shipmentErrors'

export type ReconcileResult =
  | { kind: 'resolved'; shipment: Shipment }
  /** The provider cannot tell (Envíos Perros has no label listing): a manager decides by hand. */
  | { kind: 'manual_required'; provider: string | null }
  | { kind: 'error'; code: string; message: string; closes?: true }
  | { kind: 'pending' }

/** Results after which the dialog no longer describes the shipment. */
const CLOSES: ReadonlySet<string> = new Set(['SHIPMENT_NOT_UNKNOWN', 'SHIPMENT_NOT_FOUND', 'INSUFFICIENT_PERMISSIONS', 'FORBIDDEN'])

/**
 * «Conciliar» an uncertain purchase (handoff 37 §4, `manage:Shipment`): `{}` asks the provider; a
 * manual resolution needs a reason (and the tracking number when it was bought). Reconcile never
 * buys, so it needs no idempotency key; the sale and the lists refresh after every answer.
 * `409 SHIPMENT_LABEL_PENDING` (T9) = bought and paid at Skydropx, label still being generated.
 */
export function useShipmentReconcile(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const pending = ref(false)

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  async function reconcile(shipmentId: string, payload: ReconcilePayload): Promise<ReconcileResult> {
    if (pending.value) return { kind: 'pending' }
    pending.value = true
    try {
      const shipment = await shipmentsApi.reconcile(shipmentId, payload)
      refresh()
      return { kind: 'resolved', shipment }
    } catch (error) {
      const { code, details } = readShipmentError(error)
      if (code === 'RECONCILE_RESOLUTION_REQUIRED') {
        return { kind: 'manual_required', provider: typeof details?.provider === 'string' ? details.provider : null }
      }
      const message = reconcileErrorMessage(code, details)
      // T9 (handoff 37 §4): Skydropx bought it and is still generating the label. Nothing changed;
      // the sale is refreshed so it reads LABEL_PENDING, and the dialog stops offering «No se compró».
      if (code === 'SHIPMENT_LABEL_PENDING') {
        refresh()
        return { kind: 'error', code, message }
      }
      if (CLOSES.has(code)) {
        refresh()
        return { kind: 'error', code, message, closes: true }
      }
      return { kind: 'error', code, message }
    } finally {
      pending.value = false
    }
  }

  return { reconcile, isPending: computed(() => pending.value) }
}
