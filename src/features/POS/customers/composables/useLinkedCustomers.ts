/**
 * linked-customers T2 (handoff 76 §3.3): GET /customers/:id/linked as a query keyed by branch and
 * customer (`customerQueryKeys.linked`), so the list badge, the page header, «Varía por sucursal»
 * and the decision lines share one request. `enabled` is false for a single-branch user (S1): the
 * request is never made.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerLinksApi } from '../api/customer-links.api'

export function useLinkedCustomers(customerId: MaybeRefOrGetter<string | null>, enabled: MaybeRefOrGetter<boolean> = true) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  return useQuery({
    queryKey: computed(() => customerQueryKeys.linked(tenantId.value, toValue(customerId) ?? '')),
    queryFn: () => customerLinksApi.getLinked(toValue(customerId) ?? ''),
    enabled: computed(() => Boolean(toValue(customerId)) && toValue(enabled)),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  })
}
