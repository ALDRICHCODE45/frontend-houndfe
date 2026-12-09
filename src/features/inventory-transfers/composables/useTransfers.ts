import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { branchesApi, transferSettingsApi, transfersApi } from '../api/transfers.api'
import type { TransferListInput, TransferRole, TransferStatus } from '../interfaces/transfer.types'

export interface TransferReadContext {
  userId: string
  tenantId: string
  ready: boolean
  canRead: boolean
}
// Same access fence as the receipt reads: a restored grant never reuses a response of a retired window.
function useReadAccess(context: MaybeRefOrGetter<TransferReadContext>) {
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
function useFencedQuery<T>(prefix: string, context: MaybeRefOrGetter<TransferReadContext>, parts: () => unknown[], fetch: (signal: AbortSignal) => Promise<T>, gate: () => boolean = () => true) {
  const { accessGeneration, enabled: allowed } = useReadAccess(context)
  const enabled = computed(() => allowed.value && gate())
  const queryKey = computed(() => [prefix, toValue(context).userId, toValue(context).tenantId, accessGeneration.value, ...parts()])
  const query = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal, queryKey: requestedKey }) => ({ key: JSON.stringify(requestedKey), data: await fetch(signal) }),
    retry: false,
    placeholderData: undefined,
  })
  const data = computed(() => enabled.value && query.data.value?.key === JSON.stringify(queryKey.value) ? query.data.value.data : undefined)
  async function refresh() {
    if (!enabled.value) return
    return query.refetch()
  }
  return { data, refresh, isLoading: query.isLoading, isFetching: query.isFetching, dataUpdatedAt: query.dataUpdatedAt, error: computed(() => enabled.value ? query.error.value : null) }
}

const PAGE_SIZE = 25
export interface TransferListFilters { role: TransferRole; status?: TransferStatus; stale: boolean }

/** §3.4 list: role=sent|incoming|all, status, stale=true for the stuck ones; newest first. */
export function useTransfers(context: MaybeRefOrGetter<TransferReadContext>, filters: MaybeRefOrGetter<TransferListFilters>) {
  const page = shallowRef(1)
  watch(() => {
    const scope = toValue(context)
    const current = toValue(filters)
    return [scope.userId, scope.tenantId, scope.ready, scope.canRead, current.role, current.status, current.stale]
  }, () => { page.value = 1 }, { flush: 'sync' })
  const input = computed<TransferListInput>(() => {
    const { role, status, stale } = toValue(filters)
    return { role, ...(status ? { status } : {}), ...(stale ? { stale: true } : {}), page: page.value, limit: PAGE_SIZE }
  })
  const query = useFencedQuery('inventory-transfers', context, () => [input.value], signal => transfersApi.list({ ...input.value }, signal))
  const items = computed(() => query.data.value?.items ?? [])
  const total = computed(() => query.data.value?.total ?? 0)
  const hasNext = computed(() => {
    const data = query.data.value
    return data ? data.page * data.limit < data.total : false
  })
  const hasPrevious = computed(() => page.value > 1 && query.data.value !== undefined)
  function next() { if (hasNext.value && !query.isFetching.value) page.value++ }
  function back() { if (hasPrevious.value && !query.isFetching.value) page.value-- }
  // Read gaps §3.4: tab totals and the session branch staleDays, when the backend sends them.
  const counts = computed(() => query.data.value?.counts ?? null)
  const staleDays = computed(() => query.data.value?.staleDays ?? null)
  return { items, total, counts, staleDays, page, hasNext, hasPrevious, next, back, refresh: query.refresh, isLoading: query.isLoading, isFetching: query.isFetching, error: query.error }
}

/** How many of the tab are stuck in «Enviado» (stale=true, total only). */
export function useStaleTransferCount(context: MaybeRefOrGetter<TransferReadContext>, role: MaybeRefOrGetter<TransferRole>) {
  const input = computed<TransferListInput>(() => ({ role: toValue(role), stale: true, page: 1, limit: 1 }))
  const query = useFencedQuery('inventory-transfers', context, () => ['stale-count', input.value], signal => transfersApi.list({ ...input.value }, signal))
  return { count: computed(() => query.data.value?.total ?? 0), staleDays: computed(() => query.data.value?.staleDays ?? query.data.value?.items[0]?.staleDays ?? null) }
}

export function useTransfer(id: MaybeRefOrGetter<string | null | undefined>, context: MaybeRefOrGetter<TransferReadContext>) {
  const query = useFencedQuery('inventory-transfer', context, () => [toValue(id)], signal => transfersApi.get(toValue(id)!, signal), () => Boolean(toValue(id)))
  return { transfer: computed(() => query.data.value ?? null), refresh: query.refresh, isLoading: query.isLoading, isFetching: query.isFetching, error: query.error }
}

/** §10.1, gated by receive:BranchTransfer (`canRead` here) and by the caller (an INCOMING transfer in SENT). */
export function useReceivePreview(id: MaybeRefOrGetter<string | null | undefined>, context: MaybeRefOrGetter<TransferReadContext>, when: () => boolean) {
  const query = useFencedQuery('inventory-transfer-preview', context, () => [toValue(id)], signal => transfersApi.receivePreview(toValue(id)!, signal), () => Boolean(toValue(id)) && when())
  // Audit B7: the form is seeded only from a preview read after this panel opened, never from the cached one
  // (a link saved meanwhile would not show).
  const openedAt = Date.now()
  const preview = computed(() => query.data.value && query.dataUpdatedAt.value >= openedAt ? query.data.value : null)
  return { preview, refresh: query.refresh, isLoading: query.isLoading, error: query.error }
}

/** §5 directory of destination branches, gated by read:BranchTransfer. */
export function useBranches(context: MaybeRefOrGetter<TransferReadContext>) {
  const query = useFencedQuery('inventory-branches', context, () => [], signal => branchesApi.list(signal))
  return { branches: computed(() => query.data.value ?? []), refresh: query.refresh, isLoading: query.isLoading, error: query.error }
}

/** §6 settings, gated by read:BranchTransferSettings (`canRead` here). */
export function useTransferSettings(context: MaybeRefOrGetter<TransferReadContext>) {
  const query = useFencedQuery('inventory-transfer-settings', context, () => [], signal => transferSettingsApi.get(signal))
  return { settings: computed(() => query.data.value ?? null), refresh: query.refresh, isLoading: query.isLoading, error: query.error }
}
