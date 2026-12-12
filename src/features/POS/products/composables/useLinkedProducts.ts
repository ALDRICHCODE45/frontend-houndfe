/**
 * linked-products T3 (handoff 75 §3.3): GET /products/:id/linked as a query, keyed by branch and
 * product (`productQueryKeys.linked`), so the list badge, the detail header and «Varía por
 * sucursal» share one request. `enabled` lets the list load it only when its popover opens.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productLinksApi } from '../api/product-links.api'

export function useLinkedProducts(productId: MaybeRefOrGetter<string | null>, enabled: MaybeRefOrGetter<boolean> = true) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  const queryKey = computed(() => productQueryKeys.linked(tenantId.value, toValue(productId) ?? ''))
  const queryFn = () => productLinksApi.getLinked(toValue(productId) ?? '')
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: computed(() => Boolean(toValue(productId)) && toValue(enabled)),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  })
  /**
   * The answer for a save that cannot wait for the query: joins the request in flight (no second
   * GET), or asks once more after a failure. Rejects when it still fails.
   */
  function check() {
    return queryClient.fetchQuery({ queryKey: queryKey.value, queryFn, staleTime: 30_000 })
  }
  return Object.assign(query, { check })
}
