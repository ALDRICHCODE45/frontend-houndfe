/**
 * useSkipStop — handoff 48 §4 (D25 / ENVIOS-17): `POST /delivery-routes/:id/stops/:stopId/skip`.
 *
 * The driver marks a stop «No entregada» with a reason (3–500 chars after trimming). The sale is
 * NOT delivered: it stays PENDING and leaves the route, so the eligible-sales list refreshes too.
 *
 *   - On success: invalidate the route detail, the route lists and the eligible sales; Spanish toast.
 *   - On error: NO toast — the dialog (SkipStopModal) stays open and shows the reason inline via
 *     `resolveStopActionErrorMessage` (403 / 422 details.reason / 400 reason codes).
 *   - No optimistic writes: the refetch is the source of truth (a last stop completes the route).
 */
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { deliveryRouteQueryKeys } from '@/core/shared/constants/query-keys'
import { deliveryRoutesApi } from '../api/delivery-routes.api'
import { eligibleSalesQueryKeys } from './useEligibleSales'
import { DELIVERY_ROUTE_COPY } from '../copy'
import type { DeliveryRouteResponseDto } from '../interfaces/delivery-route.types'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void
}

/** Side effects of a driver stop action, injected so the handlers stay pure and testable. */
export interface StopActionDeps {
  invalidate: (queryKey: readonly unknown[]) => void
  addToast: (toast: { title: string; color: 'success' | 'error' | 'warning' }) => void
}

export function handleSkipStopSuccess(tenantId: string, routeId: string, deps: StopActionDeps): void {
  deps.invalidate(deliveryRouteQueryKeys.detail(tenantId, routeId))
  deps.invalidate(deliveryRouteQueryKeys.listPrefix(tenantId))
  deps.invalidate(eligibleSalesQueryKeys.listPrefix(tenantId))
  deps.addToast({ title: DELIVERY_ROUTE_COPY.toasts.skipSuccess, color: 'success' })
}

export interface SkipStopInput {
  id: string
  stopId: string
  reason: string
}

export function useSkipStop() {
  const queryClient = useQueryClient()
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId)
  const toast = useToast()

  const mutation = useMutation<DeliveryRouteResponseDto, AxiosError, SkipStopInput>({
    mutationFn: ({ id, stopId, reason }) => deliveryRoutesApi.skipStop(id, stopId, { reason }),
    onSuccess: (_route, { id }) => {
      handleSkipStopSuccess(tenantId.value, id, {
        invalidate: (queryKey) => void queryClient.invalidateQueries({ queryKey }),
        addToast: (t) => toast.add(t),
      })
    },
  })

  return { mutateAsync: mutation.mutateAsync, isPending: mutation.isPending, error: mutation.error }
}
