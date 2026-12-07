/**
 * useDriverDraftRoutes — the driver's DRAFT routes (ODD owner-decisions-permissions T4,
 * handoff 59 §1 row 3: «Iniciar mis rutas asignadas»).
 *
 * `GET /delivery-routes?status=DRAFT`, only while `enabled` (start:DeliveryRoute): without the
 * permission there is nothing the driver could do with a DRAFT, so it is never fetched. CASL scopes
 * the list server-side to the caller's own routes. The slot is the shared list slot, so the prefix
 * invalidation of every route mutation (start included) refreshes it.
 */
import { computed, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { deliveryRouteQueryKeys } from '@/core/shared/constants/query-keys'
import { deliveryRoutesApi } from '../api/delivery-routes.api'
import type { DeliveryRouteResponseDto } from '../interfaces/delivery-route.types'

export function useDriverDraftRoutes(enabled: Readonly<Ref<boolean>>) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')

  const query = useQuery<DeliveryRouteResponseDto[]>({
    queryKey: computed(() => deliveryRouteQueryKeys.list(tenantId.value, { status: 'DRAFT' })),
    queryFn: () => deliveryRoutesApi.list('DRAFT'),
    refetchOnWindowFocus: false,
    enabled: computed(() => enabled.value && tenantId.value !== ''),
  })

  return {
    data: computed<DeliveryRouteResponseDto[]>(() => (enabled.value ? query.data.value ?? [] : [])),
    isLoading: computed(() => enabled.value && query.isLoading.value),
    isError: computed(() => enabled.value && query.isError.value),
    refetch: query.refetch,
  }
}
