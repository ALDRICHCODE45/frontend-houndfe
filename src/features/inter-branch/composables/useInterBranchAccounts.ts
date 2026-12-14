/**
 * useInterBranchAccounts — «Cuentas entre sucursales» (handoff 76 §9.8, linked-customers T3a).
 *
 * Permissions, never roles: read:InterBranchBalance in ANY branch opens it, as answered by GET
 * /inter-branch/store-credit/access (L13-F1; the session check while it loads or failed). A settlement
 * needs create:InterBranchSettlement in the debtor OR the creditor branch: `canSettlePair` follows the
 * signal's `canSettleIn` (unknown → shown as before); the server still decides and a 403 is said in words.
 *
 * Movements come newest first by cursor. «Ver movimientos» of a pair filters the stream to that pair
 * (either direction); when a loaded page has none of the pair it keeps reading pages until it finds one
 * or the stream ends, so the list never says «sin movimientos» while there are more pages.
 */
import { computed, shallowRef, watch } from 'vue'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { interBranchQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { interBranchApi } from '../api/interBranch.api'
import type { InterBranchMovement, InterBranchRef, InterBranchSettlementPayload } from '../interfaces/interBranch.types'
import { movementInPair } from '../utils/interBranchCopy'
import { useInterBranchAccess } from './interBranchAccess'

export interface InterBranchPair {
  a: InterBranchRef
  b: InterBranchRef
}

export function useInterBranchAccounts() {
  const auth = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const access = useInterBranchAccess()
  const canRead = access.canRead
  const enabled = computed(() => canRead.value && tenantId.value.length > 0)

  const balances = useQuery({
    queryKey: computed(() => interBranchQueryKeys.balances(tenantId.value)),
    queryFn: () => interBranchApi.balances(),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const movementsQuery = useInfiniteQuery({
    queryKey: computed(() => interBranchQueryKeys.movements(tenantId.value, null)),
    queryFn: ({ pageParam }) => interBranchApi.movements({ cursor: pageParam ?? null, tenantId: null }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const pair = shallowRef<InterBranchPair | null>(null)

  const allMovements = computed<InterBranchMovement[]>(() => {
    const seen = new Set<string>()
    return (movementsQuery.data.value?.pages ?? []).flatMap((page) =>
      page.items.filter((row) => !seen.has(row.id) && !!seen.add(row.id)),
    )
  })
  const movements = computed(() => {
    const current = pair.value
    return current ? allMovements.value.filter((row) => movementInPair(row, current.a, current.b)) : allMovements.value
  })

  // A pair filter over a stream: keep reading while the loaded pages hold none of the pair.
  watch(
    [movements, pair, () => movementsQuery.hasNextPage.value, () => movementsQuery.isFetching.value],
    ([rows, current, hasNext, fetching]) => {
      if (current && rows.length === 0 && hasNext && !fetching) void movementsQuery.fetchNextPage()
    },
  )

  const settlement = useMutation({
    mutationFn: (payload: InterBranchSettlementPayload) => interBranchApi.settle(payload),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: interBranchQueryKeys.all(tenantId.value) })
    },
  })

  return {
    canRead,
    canSettlePair: access.canSettlePair,
    currentTenantId: tenantId,
    balances: computed(() => (enabled.value ? (balances.data.value ?? []) : [])),
    balancesLoading: computed(() => enabled.value && balances.isLoading.value),
    balancesError: computed(() => enabled.value && balances.isError.value),
    reloadBalances: () => balances.refetch(),
    pair,
    setPair: (next: InterBranchPair | null) => {
      pair.value = next
    },
    movements,
    movementsLoading: computed(() => enabled.value && movementsQuery.isLoading.value),
    movementsError: computed(() => enabled.value && movementsQuery.isError.value),
    hasMoreMovements: computed(() => enabled.value && movementsQuery.hasNextPage.value),
    loadingMoreMovements: movementsQuery.isFetchingNextPage,
    moreMovements: () => movementsQuery.fetchNextPage(),
    reloadMovements: () => movementsQuery.refetch(),
    settle: (payload: InterBranchSettlementPayload) => settlement.mutateAsync(payload),
    settling: settlement.isPending,
  }
}
