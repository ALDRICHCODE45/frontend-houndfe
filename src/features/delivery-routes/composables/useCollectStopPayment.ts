/**
 * useCollectStopPayment — handoff 48 §3.2 (D24 / ENVIOS-05):
 * `POST /delivery-routes/:id/stops/:stopId/payments` with an `Idempotency-Key`.
 *
 * The driver collects the stop balance at the door; the backend records the signed-in driver as
 * the collector (`SalePayment.userId`). The caller (CollectStopPaymentSheet) owns the key.
 *
 *   - On success: invalidate the route detail (the stop `balance`), the route lists and the sale
 *     detail (its payment history); toast «quedó pagada» or what is left to collect.
 *   - On error: NO toast — the sheet stays open with the Spanish reason inline.
 */
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { deliveryRouteQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { deliveryRoutesApi } from '../api/delivery-routes.api'
import { DELIVERY_ROUTE_COPY } from '../copy'
import type { StopPaymentRequest, StopPaymentResponse } from '../interfaces/delivery-route.types'
import type { StopActionDeps } from './useSkipStop'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void
}

export function handleCollectSuccess(tenantId: string, response: StopPaymentResponse, deps: StopActionDeps): void {
  deps.invalidate(deliveryRouteQueryKeys.detail(tenantId, response.routeId))
  deps.invalidate(deliveryRouteQueryKeys.listPrefix(tenantId))
  deps.invalidate(saleQueryKeys.detail(tenantId, response.saleId))
  const title = response.debtCents > 0
    ? DELIVERY_ROUTE_COPY.toasts.collectPartial.replace('{amount}', formatCentsMXN(response.debtCents))
    : DELIVERY_ROUTE_COPY.toasts.collectPaid
  deps.addToast({ title, color: 'success' })
}

export interface CollectStopPaymentInput {
  id: string
  stopId: string
  payload: StopPaymentRequest
  idempotencyKey: string
}

export function useCollectStopPayment() {
  const queryClient = useQueryClient()
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId)
  const toast = useToast()

  const mutation = useMutation<StopPaymentResponse, AxiosError, CollectStopPaymentInput>({
    mutationFn: ({ id, stopId, payload, idempotencyKey }) =>
      deliveryRoutesApi.collectStopPayment(id, stopId, payload, idempotencyKey),
    onSuccess: (response) => {
      handleCollectSuccess(tenantId.value, response, {
        invalidate: (queryKey) => void queryClient.invalidateQueries({ queryKey }),
        addToast: (t) => toast.add(t),
      })
    },
  })

  return { mutateAsync: mutation.mutateAsync, isPending: mutation.isPending, error: mutation.error }
}
