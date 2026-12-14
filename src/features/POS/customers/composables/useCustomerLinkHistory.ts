/**
 * linked-customers T4 (S5; handoff 76 §7.1): GET /customers/:id/link-history as an infinite query
 * keyed by branch and customer (`customerQueryKeys.linkHistory`), so the page (does this customer
 * have history?) and «Historial de sucursales» share one request. Pages go newest first, ≤50 each;
 * «Cargar más» asks the next cursor while `nextCursor` is set, and a page that comes back empty with
 * a cursor is read on. `enabled` is false for a single-branch user: no request at all (S1).
 */
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useInfiniteQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerLinksApi } from '../api/customer-links.api'
import type { CustomerHistoryEvent, CustomerHistoryPage } from '../interfaces/customer-links.types'

export function useCustomerLinkHistory(customerId: MaybeRefOrGetter<string | null>, enabled: MaybeRefOrGetter<boolean> = true) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  const query = useInfiniteQuery({
    queryKey: computed(() => customerQueryKeys.linkHistory(tenantId.value, toValue(customerId) ?? '')),
    queryFn: ({ pageParam }) => customerLinksApi.linkHistory(toValue(customerId) ?? '', pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last: CustomerHistoryPage) => last.nextCursor ?? undefined,
    enabled: computed(() => Boolean(toValue(customerId)) && Boolean(tenantId.value) && toValue(enabled)),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
    retry: false,
  })

  /** Every loaded event, newest first, once each (a cursor page may repeat an edge item). */
  const events = computed<CustomerHistoryEvent[]>(() => {
    const seen = new Set<string>()
    return (query.data.value?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((event) => (seen.has(event.id) ? false : (seen.add(event.id), true)))
  })
  const hasMore = computed(() => query.hasNextPage.value === true)

  // A page with no events but a cursor is not «no history»: read on until something or the end.
  watch(
    () => [events.value.length, hasMore.value, query.isFetching.value, query.isError.value] as const,
    ([count, more, fetching, failed]) => {
      if (count === 0 && more && !fetching && !failed) void query.fetchNextPage()
    },
  )

  const state = computed<'loading' | 'error' | 'empty' | 'ready'>(() => {
    if (events.value.length > 0) return 'ready'
    if (query.isError.value) return 'error'
    if (query.isPending.value || query.isFetching.value || hasMore.value) return 'loading'
    return 'empty'
  })

  return Object.assign(query, { events, hasMore, state })
}
