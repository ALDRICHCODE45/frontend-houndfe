/**
 * useCustomerStoreCredit — the customer page's «Saldo a favor» (handoff 74 §7, §8.1–§8.3, §10;
 * bot-cancellations-refunds T6).
 *
 * Permissions, never roles: the balance comes with the customer (no extra permission); the
 * movements need read:CustomerStoreCredit; «Ajustar saldo» and «Pasar a transferencia» need
 * update:CustomerStoreCredit. Each write answers with the new balance, which replaces the customer
 * page cache at once; the movements and the customer list refresh by prefix.
 */
import { readStoreCreditError } from '@/core/shared/payments/storeCredit'
import { refreshStoreCreditReadings } from '../utils/storeCreditReadings'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import {
  customerStoreCreditApi,
  customerStoreCreditQueryKeys,
  STORE_CREDIT_MOVEMENTS_PAGE_SIZE,
} from '../api/customer-store-credit.api'
import type { CustomerDetail } from '../interfaces/customer.types'
import type {
  StoreCreditAdjustmentPayload,
  StoreCreditMovement,
  StoreCreditPayoutPayload,
} from '../interfaces/customer-store-credit.types'

export function useCustomerStoreCreditAccess() {
  const auth = useAuthStore()
  return {
    canReadMovements: computed(() => auth.userCan('read', 'CustomerStoreCredit')),
    canUpdate: computed(() => auth.userCan('update', 'CustomerStoreCredit')),
  }
}

export function useStoreCreditMovements(customerId: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean>) {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const isEnabled = computed(() => toValue(enabled) && !!toValue(customerId))

  const query = useInfiniteQuery({
    queryKey: computed(() => customerStoreCreditQueryKeys.movements(tenantId.value, toValue(customerId))),
    queryFn: ({ pageParam }) =>
      customerStoreCreditApi.getMovements(
        toValue(customerId),
        pageParam ? { cursor: pageParam, limit: STORE_CREDIT_MOVEMENTS_PAGE_SIZE } : { limit: STORE_CREDIT_MOVEMENTS_PAGE_SIZE },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: isEnabled,
    retry: false,
  })

  const movements = computed<StoreCreditMovement[]>(() => {
    if (!isEnabled.value) return []
    const seen = new Set<string>()
    return (query.data.value?.pages ?? []).flatMap((page) =>
      page.items.filter((row) => !seen.has(row.id) && !!seen.add(row.id)),
    )
  })

  return {
    movements,
    /** Known only once the first page came back. */
    hasAny: computed(() => movements.value.length > 0),
    isLoading: computed(() => isEnabled.value && query.isLoading.value),
    isError: computed(() => isEnabled.value && query.isError.value),
    hasNextPage: computed(() => isEnabled.value && query.hasNextPage.value),
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: () => query.fetchNextPage(),
    reload: () => query.refetch(),
  }
}

export function useStoreCreditWrites(customerId: MaybeRefOrGetter<string>) {
  const auth = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => auth.currentTenantId ?? '')

  function applyBalance(balanceCents: number) {
    const id = toValue(customerId)
    queryClient.setQueryData<CustomerDetail>(customerQueryKeys.detail(tenantId.value, id), (current) =>
      current ? { ...current, storeCreditBalanceCents: balanceCents } : current,
    )
    void queryClient.invalidateQueries({ queryKey: customerStoreCreditQueryKeys.all(tenantId.value, id) })
    void queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) })
  }

  /**
   * Live check T4 D2: a STORE_CREDIT_INSUFFICIENT {availableCents} means the cached balance was old.
   * The cached customer takes the available balance at once (card, dialog header and error agree)
   * and refreshes; nothing was written.
   */
  function onRefused(error: unknown) {
    const refusal = readStoreCreditError(error)
    if (refusal?.code !== 'STORE_CREDIT_INSUFFICIENT' || refusal.availableCents === undefined) return
    refreshStoreCreditReadings(queryClient, tenantId.value, toValue(customerId), refusal.availableCents)
  }

  const adjustment = useMutation({
    mutationFn: ({ payload, key }: { payload: StoreCreditAdjustmentPayload; key: string }) =>
      customerStoreCreditApi.adjust(toValue(customerId), payload, key),
    onSuccess: (result) => applyBalance(result.balanceCents),
    onError: onRefused,
  })

  const payout = useMutation({
    mutationFn: ({ payload, key }: { payload: StoreCreditPayoutPayload; key: string }) =>
      customerStoreCreditApi.payout(toValue(customerId), payload, key),
    onSuccess: (result) => {
      applyBalance(result.balanceCents)
      // §8.3: the payout creates a refund in «Reembolsos»; its list, counts and detail live under
      // the pending-refunds prefix (refunds/composables/refundQueryKeys.ts).
      void queryClient.invalidateQueries({ queryKey: saleQueryKeys.pendingRefundsPrefix(tenantId.value) })
    },
    onError: onRefused,
  })

  return {
    adjust: (payload: StoreCreditAdjustmentPayload, key: string) => adjustment.mutateAsync({ payload, key }),
    adjusting: adjustment.isPending,
    payout: (payload: StoreCreditPayoutPayload, key: string) => payout.mutateAsync({ payload, key }),
    paying: payout.isPending,
  }
}
