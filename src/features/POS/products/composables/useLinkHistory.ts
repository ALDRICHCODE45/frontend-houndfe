/**
 * linked-products T7 (S5; handoff 75 §8.1): GET /products/:id/link-history as an infinite query
 * keyed by branch and product (`productQueryKeys.linkHistory`), so the detail (does this product
 * have history?) and the «Historial de sucursales» panel share one request. Pages go newest first,
 * ≤50 each; «Cargar más» asks the next cursor while `nextCursor` is set, and a page that comes back
 * empty with a cursor is read on (pages may be short). `enabled` is false for a single-branch user:
 * no request at all (S1).
 */
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useInfiniteQuery } from '@tanstack/vue-query'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productLinksApi } from '../api/product-links.api'
import type { LinkHistoryEvent, LinkHistoryPage } from '../interfaces/product-links.types'

export function useLinkHistory(productId: MaybeRefOrGetter<string | null>, enabled: MaybeRefOrGetter<boolean> = true) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  const query = useInfiniteQuery({
    queryKey: computed(() => productQueryKeys.linkHistory(tenantId.value, toValue(productId) ?? '')),
    queryFn: ({ pageParam }) => productLinksApi.linkHistory(toValue(productId) ?? '', pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last: LinkHistoryPage) => last.nextCursor ?? undefined,
    enabled: computed(() => Boolean(toValue(productId)) && Boolean(tenantId.value) && toValue(enabled)),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  })

  /** Every loaded event, newest first, once each (a cursor page may repeat an edge item). */
  const events = computed<LinkHistoryEvent[]>(() => {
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
