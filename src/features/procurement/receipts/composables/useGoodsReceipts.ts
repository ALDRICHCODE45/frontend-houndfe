import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { goodsReceiptsApi, receivingSettingsApi } from '../api/goods-receipts.api'
import type { GoodsReceiptListInput, PaymentStatus } from '../interfaces/goods-receipt.types'

export interface ReceiptReadContext {
  userId: string
  tenantId: string
  ready: boolean
  canRead: boolean
}
// Same access fence as the purchase order reads: a restored grant never reuses a response of a retired window.
function useReadAccess(context: MaybeRefOrGetter<ReceiptReadContext>) {
  const accessGeneration = shallowRef(0)
  watch(() => {
    const scope = toValue(context)
    return [scope.userId, scope.tenantId, scope.ready, scope.canRead]
  }, () => { accessGeneration.value++ }, { flush: 'sync' })
  const enabled = computed(() => {
    const scope = toValue(context)
    return scope.ready && scope.canRead && Boolean(scope.userId && scope.tenantId)
  })
  return { accessGeneration, enabled }
}
const PAGE_SIZE = 25

/** The receipts list; `orderId` narrows it to the receipts of one purchase order. */
export function useGoodsReceipts(context: MaybeRefOrGetter<ReceiptReadContext>, orderId?: MaybeRefOrGetter<string | null | undefined>) {
  const { accessGeneration, enabled: allowed } = useReadAccess(context)
  const paymentStatus = shallowRef<PaymentStatus | undefined>(undefined)
  const page = shallowRef(1)
  // A list scoped to an order waits for the order.
  const enabled = computed(() => allowed.value && (orderId === undefined || Boolean(toValue(orderId))))
  watch(() => {
    const scope = toValue(context)
    return [scope.userId, scope.tenantId, scope.ready, scope.canRead, paymentStatus.value, toValue(orderId)]
  }, () => { page.value = 1 }, { flush: 'sync' })
  const input = computed<GoodsReceiptListInput>(() => ({ orderId: toValue(orderId) ?? undefined, paymentStatus: paymentStatus.value, page: page.value, limit: PAGE_SIZE }))
  const queryKey = computed(() => ['procurement-goods-receipts', toValue(context).userId, toValue(context).tenantId, accessGeneration.value, input.value])
  const query = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal, queryKey: requestedKey }) => ({ key: JSON.stringify(requestedKey), data: await goodsReceiptsApi.list({ ...input.value }, signal) }),
    retry: false,
    placeholderData: undefined,
  })
  const result = computed(() => enabled.value && query.data.value?.key === JSON.stringify(queryKey.value) ? query.data.value.data : undefined)
  const items = computed(() => result.value?.items ?? [])
  const hasNext = computed(() => {
    const data = result.value
    if (!data) return false
    return data.page * data.limit < data.total
  })
  const hasPrevious = computed(() => enabled.value && page.value > 1)
  function next() { if (hasNext.value && !query.isFetching.value) page.value++ }
  function back() { if (hasPrevious.value && !query.isFetching.value) page.value-- }
  async function refresh() {
    if (!enabled.value) return
    return query.refetch()
  }
  // L2.3: every receipt that matches, across pages.
  const total = computed(() => result.value?.total ?? 0)
  return { paymentStatus, items, total, hasNext, hasPrevious, next, back, refresh, isLoading: query.isLoading, isFetching: query.isFetching,
    error: computed(() => enabled.value ? query.error.value : null) }
}

export function useGoodsReceipt(id: MaybeRefOrGetter<string | null | undefined>, context: MaybeRefOrGetter<ReceiptReadContext>) {
  const access = useReadAccess(context)
  const enabled = computed(() => access.enabled.value && Boolean(toValue(id)))
  const queryKey = computed(() => ['procurement-goods-receipt', toValue(context).userId, toValue(context).tenantId, access.accessGeneration.value, toValue(id)])
  const query = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal, queryKey: requestedKey }) => ({ key: JSON.stringify(requestedKey), data: await goodsReceiptsApi.get(toValue(id)!, signal) }),
    retry: false,
    placeholderData: undefined,
  })
  async function refresh() {
    if (!enabled.value) return
    return query.refetch()
  }
  return { receipt: computed(() => enabled.value && query.data.value?.key === JSON.stringify(queryKey.value) ? query.data.value.data : null), refresh,
    isLoading: query.isLoading, isFetching: query.isFetching, error: computed(() => enabled.value ? query.error.value : null) }
}

/** GET /procurement/receiving-settings, gated by read:ProcurementReceivingSettings (`canRead` here). */
export function useReceivingSettings(context: MaybeRefOrGetter<ReceiptReadContext>) {
  const { accessGeneration, enabled } = useReadAccess(context)
  const queryKey = computed(() => ['procurement-receiving-settings', toValue(context).userId, toValue(context).tenantId, accessGeneration.value])
  const query = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal, queryKey: requestedKey }) => ({ key: JSON.stringify(requestedKey), data: await receivingSettingsApi.get(signal) }),
    retry: false,
    placeholderData: undefined,
  })
  async function refresh() {
    if (!enabled.value) return
    return query.refetch()
  }
  return { settings: computed(() => enabled.value && query.data.value?.key === JSON.stringify(queryKey.value) ? query.data.value.data : null), refresh,
    isLoading: query.isLoading, error: computed(() => enabled.value ? query.error.value : null) }
}
