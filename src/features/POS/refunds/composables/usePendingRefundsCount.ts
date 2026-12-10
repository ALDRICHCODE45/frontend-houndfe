import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { saleApi } from '@/features/POS/sales/api/sale.api'
import { isRefundsEndpointMissing } from '../utils/refundErrors'
import { refundQueryKeys } from './refundQueryKeys'

/**
 * Open refunds for the nav badge (handoff 74 §5.2): `counts.pending + counts.partiallySettled` of
 * the lightest `GET /sales/refunds?limit=1` page (branch-wide, without filters). Before backend T3
 * the endpoint does not exist yet and the badge reads `pagination.total` of `/pending` (§12).
 * Under the pending-refunds prefix, so a settlement refreshes it with the list. No request without
 * `SaleRefund` read. A failure (also a payload the FE cannot read) is `null`: the menu shows an
 * error chip, never a silent 0.
 */
async function loadOpenCount(signal: AbortSignal | undefined): Promise<number> {
  try {
    const { counts } = await saleApi.listRefunds({ page: 1, limit: 1, status: 'OPEN' }, { signal })
    return counts.pending + counts.partiallySettled
  } catch (error) {
    if (!isRefundsEndpointMissing(error)) throw error
    const { pagination } = await saleApi.listPendingRefunds({ page: 1, limit: 1 }, { signal })
    return pagination.total
  }
}

export function usePendingRefundsCount() {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId?.trim() ?? '')
  const enabled = computed(
    () => tenantId.value.length > 0 && authStore.userCan('read', 'SaleRefund'),
  )

  const query = useQuery({
    queryKey: computed(() => refundQueryKeys.count(tenantId.value)),
    queryFn: ({ signal }) => loadOpenCount(signal),
    enabled,
    staleTime: 60_000,
    retry: false,
  })

  return {
    count: computed<number | null>(() => {
      if (!enabled.value) return 0
      if (query.isError.value) return null
      return query.data.value ?? 0
    }),
  }
}
