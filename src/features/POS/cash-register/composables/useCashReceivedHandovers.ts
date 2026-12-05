/**
 * Handovers the logged-in user already received (`GET /cash-handovers/received`,
 * handoff 53, CAJA-14).
 *
 * Needs `read:CashHandover` — `read:CashSessionAudit` is no substitute (403) —
 * so without it the query never runs, a manual refresh included (CAJA-23).
 * The slot is scoped by the full principal identity; receiving a handover
 * invalidates the principal prefix, so the list refreshes by itself.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { cashApi } from '../api/cash.api'
import type {
  CashReceivedHandoverListParams,
  CashReceivedHandoverListResponse,
} from '../interfaces/cash.types'
import { cashQueryKeys } from './cashQueryKeys'
import { useCashAccess } from './useCashAccess'

export function useCashReceivedHandovers(params: MaybeRefOrGetter<CashReceivedHandoverListParams>) {
  const access = useCashAccess()
  const allowed = computed(() => access.canReadCustody.value)
  const current = computed<CashReceivedHandoverListParams>(() => ({ ...toValue(params) }))
  const enabled = computed(
    () => allowed.value && access.identityReady.value && access.permissionsLoaded.value,
  )

  const query = useQuery<CashReceivedHandoverListResponse>({
    queryKey: computed(() => cashQueryKeys.receivedHandovers(access.identity.value, current.value)),
    queryFn: () => cashApi.listReceivedHandovers(current.value),
    enabled,
    // Keep the previous page while paging, never across principals.
    placeholderData: (previous, previousQuery) => {
      const scope = cashQueryKeys.principalPrefix(access.identity.value)
      const sameScope = scope.every((segment, index) => previousQuery?.queryKey[index] === segment)
      return sameScope ? previous : undefined
    },
    refetchOnWindowFocus: false,
    staleTime: 10_000,
  })

  return {
    allowed,
    items: computed(() => query.data.value?.items ?? []),
    total: computed(() => query.data.value?.total ?? 0),
    isLoading: computed(() => enabled.value && query.isLoading.value),
    isError: computed(() => query.isError.value),
    error: query.error,
    refetch: () => (enabled.value ? query.refetch() : Promise.resolve(undefined)),
  }
}
