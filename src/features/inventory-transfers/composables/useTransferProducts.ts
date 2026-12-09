import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { transferProductsApi } from '../api/transfer-products.api'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'

// The product search of the session branch, fenced like usePurchaseOrderProducts (a response never outlives the
// session, branch, grant or term it was asked for), with SKU and availability for the result rows.
export function useTransferProducts(context: MaybeRefOrGetter<OrderProductReadContext>) {
  const accessGeneration = shallowRef(0)
  watch(() => {
    const scope = toValue(context)
    return [scope.userId, scope.tenantId, scope.ready, scope.canReadProduct]
  }, () => { accessGeneration.value++ }, { flush: 'sync' })
  const enabled = computed(() => {
    const scope = toValue(context)
    return scope.ready && scope.canReadProduct && Boolean(scope.userId && scope.tenantId)
  })
  const search = shallowRef('')
  const page = shallowRef(1)
  const limit = 25
  watch(search, () => { page.value = 1 }, { flush: 'sync' })
  const input = computed(() => ({ search: search.value, page: page.value, limit }))
  const queryKey = computed(() => ['transfer-products', toValue(context).userId, toValue(context).tenantId, accessGeneration.value, input.value])
  const query = useQuery({
    queryKey,
    enabled: computed(() => enabled.value && search.value !== ''),
    queryFn: async ({ signal, queryKey: requestedKey }) => ({ requested: JSON.stringify(requestedKey), data: await transferProductsApi.list({ ...input.value }, signal) }),
    retry: false,
    placeholderData: undefined,
  })
  const items = computed(() => {
    const answer = query.data.value
    return enabled.value && answer && answer.requested === JSON.stringify(queryKey.value) ? answer.data : []
  })
  const hasNext = computed(() => enabled.value && items.value.length === limit)
  const hasPrevious = computed(() => enabled.value && page.value > 1)
  function next() { if (hasNext.value && !query.isFetching.value) page.value++ }
  function back() { if (hasPrevious.value && !query.isFetching.value) page.value-- }
  async function refresh() { if (enabled.value) return query.refetch() }
  return { search, items, hasNext, hasPrevious, next, back, refresh, isLoading: query.isLoading, isFetching: query.isFetching,
    error: computed(() => enabled.value ? query.error.value : null) }
}
