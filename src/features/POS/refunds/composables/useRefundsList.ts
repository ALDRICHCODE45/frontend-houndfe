import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { saleApi } from '@/features/POS/sales/api/sale.api'
import type {
  PendingRefundsResponse,
  RefundCanceledVia,
  RefundDestinationFilter,
  RefundsListResponse,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import { isRefundsEndpointMissing } from '../utils/refundErrors'
import { toRefundView, type RefundView } from '../utils/refundView'
import { loadCanceledSales } from './usePendingRefundsList'
import { refundQueryKeys } from './refundQueryKeys'

/** «Pendientes» (`status=OPEN`) or «Pagados» (`status=SETTLED`), §5.7. */
export type RefundsTab = 'OPEN' | 'SETTLED'

export interface RefundsListFilters {
  tab: RefundsTab
  destination: RefundDestinationFilter | null
  canceledVia: RefundCanceledVia | null
}

export interface UseRefundsListOptions {
  /** Cache isolation only; never sent (the backend reads it from the JWT). */
  tenantId: MaybeRefOrGetter<string | null | undefined>
  /** `userCan('read', 'SaleRefund')`. */
  enabled: MaybeRefOrGetter<boolean>
  filters: MaybeRefOrGetter<RefundsListFilters>
  search: MaybeRefOrGetter<string>
  page: MaybeRefOrGetter<number>
  limit: MaybeRefOrGetter<number>
  /** Wait after the last keystroke before asking the server (`q`). */
  debounceMs?: number
}

type ListPayload =
  | { kind: 'full'; response: RefundsListResponse }
  | { kind: 'legacy'; response: PendingRefundsResponse }

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * The refunds screen list (handoff 74 §5.2): one page of `GET /sales/refunds` with the tab, the
 * destination and channel filters and the server search `q`, plus the branch-wide counts.
 *
 * Phase fallback (§12, «Antes de T3 la pantalla puede construirse sobre /pending»): when the
 * backend answers that `GET /sales/refunds` does not exist yet, the list reads
 * `GET /sales/refunds/pending` (open refunds only, page and limit only). It then reports
 * `mode: 'legacy'`: no Pagados tab and no filters, the search runs over the loaded page, the open
 * count is `pagination.total`, and a row without its sale (before T1) takes folio and customer
 * from the cancelled sales, as before.
 */
export function useRefundsList(options: UseRefundsListOptions) {
  const queryClient = useQueryClient()
  const tenantId = computed(() => toValue(options.tenantId)?.trim() ?? '')
  const enabled = computed(() => tenantId.value.length > 0 && toValue(options.enabled) === true)
  const legacy = shallowRef(false)

  const debouncedSearch = shallowRef(toValue(options.search).trim())
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => toValue(options.search).trim(),
    (value) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        debouncedSearch.value = value
      }, options.debounceMs ?? 300)
    },
  )
  onScopeDispose(() => clearTimeout(timer))

  const legacyParams = computed(() => ({
    legacy: true,
    page: toValue(options.page),
    limit: toValue(options.limit),
  }))
  const fullParams = computed(() => {
    const filters = toValue(options.filters)
    return {
      page: toValue(options.page),
      limit: toValue(options.limit),
      status: filters.tab,
      ...(filters.destination ? { destination: filters.destination } : {}),
      ...(filters.canceledVia ? { canceledVia: filters.canceledVia } : {}),
      ...(debouncedSearch.value ? { q: debouncedSearch.value } : {}),
    }
  })
  const params = computed(() => (legacy.value ? legacyParams.value : fullParams.value))

  async function loadLegacy(signal: AbortSignal | undefined): Promise<ListPayload> {
    const { page, limit } = legacyParams.value
    return { kind: 'legacy', response: await saleApi.listPendingRefunds({ page, limit }, { signal }) }
  }

  async function load(signal: AbortSignal | undefined): Promise<ListPayload> {
    if (legacy.value) return loadLegacy(signal)
    try {
      return { kind: 'full', response: await saleApi.listRefunds(fullParams.value, { signal }) }
    } catch (error) {
      if (!isRefundsEndpointMissing(error)) throw error
      const payload = await loadLegacy(signal)
      // Seed the legacy slot so switching keys does not ask again.
      queryClient.setQueryData(refundQueryKeys.list(tenantId.value, legacyParams.value), payload)
      legacy.value = true
      return payload
    }
  }

  const list = useQuery({
    queryKey: computed(() => refundQueryKeys.list(tenantId.value, params.value)),
    queryFn: ({ signal }) => load(signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  })

  const payload = computed(() => (enabled.value ? list.data.value : undefined))
  const mode = computed<'full' | 'legacy'>(() => (payload.value?.kind === 'legacy' || legacy.value ? 'legacy' : 'full'))

  // Before T1 the queue rows carry no sale: join folio and customer from the cancelled sales.
  const missingSaleIds = computed(() => {
    const current = payload.value
    if (current?.kind !== 'legacy') return []
    return [...new Set(current.response.data.filter((row) => row.sale === undefined).map((row) => row.saleId))].sort()
  })
  const sales = useQuery({
    queryKey: computed(() => saleQueryKeys.pendingRefundSales(tenantId.value, missingSaleIds.value)),
    queryFn: ({ signal }) => loadCanceledSales(missingSaleIds.value, signal),
    enabled: computed(() => enabled.value && missingSaleIds.value.length > 0),
    staleTime: 60_000,
    retry: false,
  })

  const allRows = computed<RefundView[]>(() => {
    const current = payload.value
    if (!current) return []
    if (current.kind === 'full') return current.response.data.map((row) => toRefundView(row))
    const joined = sales.data.value ?? {}
    return current.response.data.map((row) => toRefundView(row, joined[row.saleId] ?? null))
  })

  const localTerm = computed(() => (mode.value === 'legacy' ? normalize(debouncedSearch.value) : ''))
  const rows = computed(() =>
    localTerm.value
      ? allRows.value.filter((row) =>
          normalize(`${row.folioLabel} ${row.customerLabel} ${row.customer?.phone ?? ''}`).includes(localTerm.value),
        )
      : allRows.value,
  )

  const pagination = computed(() => payload.value?.response.pagination)
  const openCount = computed(() => {
    const current = payload.value
    if (!current) return 0
    if (current.kind === 'legacy') return current.response.pagination.total
    return current.response.counts.pending + current.response.counts.partiallySettled
  })

  /** L3 `counts.settled` for the «Pagados» tab; `null` when the backend does not send it. */
  const settledCount = computed<number | null>(() => {
    const current = payload.value
    if (!current || current.kind === 'legacy') return null
    return current.response.counts.settled ?? null
  })

  return {
    rows,
    mode,
    /** Open refunds of the whole branch (tab count and menu badge). */
    openCount,
    settledCount,
    total: computed(() => pagination.value?.total ?? 0),
    totalPages: computed(() => pagination.value?.totalPages ?? 0),
    isInitialLoading: computed(
      () => enabled.value && (list.isLoading.value || (missingSaleIds.value.length > 0 && sales.isLoading.value)),
    ),
    isFetching: computed(() => enabled.value && (list.isFetching.value || sales.isFetching.value)),
    isError: computed(() => enabled.value && list.isError.value),
    refetch: () => list.refetch(),
  }
}
