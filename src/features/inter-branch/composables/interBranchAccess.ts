/**
 * interBranchAccess.ts — the «Cuentas entre sucursales» access signal (handoff 76 §9.8, linked-customers
 * fix unit L13-F1).
 *
 * GET /inter-branch/store-credit/access answers whether the user can read the report in ANY branch
 * (`canRead`) and where they can record settlements (`canSettleIn`). The session permissions are the
 * session branch's only, so they cannot answer it. One vue-query entry per session branch:
 * - cached for the session (`staleTime: Infinity`); a branch switch clears the shared cache
 *   (`useAuthStore.switchTenant`), so the next read asks again;
 * - while it loads or when it failed, callers keep the session-permission check (never more than
 *   before); the routes stay the authority (a later 403 is still said in words).
 *
 * The menu and the route guard are not components, so they read the shared `queryClient` here:
 * `peekInterBranchAccess` is reactive (a cache subscription bumps a version) and asks once when the
 * entry is missing; `loadInterBranchAccess` waits for it (bounded) for the route guard. The view reads
 * the same entry with `useInterBranchAccess` (same key, same options).
 */
import { computed, shallowRef } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { queryClient } from '@/core/shared/api/queryClient'
import { interBranchQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { interBranchApi } from '../api/interBranch.api'
import type { InterBranchAccess } from '../interfaces/interBranch.types'

/** How long the route guard waits for the signal before keeping the session check. */
export const INTER_BRANCH_ACCESS_GUARD_WAIT_MS = 4000

export function interBranchAccessQueryOptions(tenantId: string) {
  return {
    queryKey: interBranchQueryKeys.access(tenantId),
    queryFn: () => interBranchApi.access(),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  }
}

const isAccessKey = (key: readonly unknown[]) => key[0] === 'inter-branch' && key[2] === 'access'

// Reactivity for non-component readers: any change of an access entry (added, fetched, failed,
// removed by `queryClient.clear()`) bumps the version, so a `computed` that peeked re-evaluates.
const version = shallowRef(0)
let unsubscribe: (() => void) | null = null
function track() {
  if (!unsubscribe) {
    unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (isAccessKey(event.query.queryKey)) version.value += 1
    })
  }
  return version.value
}

function ask(tenantId: string) {
  return queryClient.prefetchQuery(interBranchAccessQueryOptions(tenantId))
}

/**
 * The cached signal for `tenantId`, `undefined` while it loads or after it failed. Reactive. A missing
 * entry is asked once, off the current evaluation (a microtask), so reading never writes during a render.
 */
export function peekInterBranchAccess(tenantId: string): InterBranchAccess | undefined {
  track()
  const key = interBranchQueryKeys.access(tenantId)
  const state = queryClient.getQueryState<InterBranchAccess>(key)
  if (!state) {
    queueMicrotask(() => {
      if (!queryClient.getQueryState(key)) void ask(tenantId)
    })
    return undefined
  }
  return state.status === 'success' ? state.data : undefined
}

/** For the route guard: the signal once it settles (bounded wait), `undefined` when it failed or took too long. */
export async function loadInterBranchAccess(
  tenantId: string,
  waitMs = INTER_BRANCH_ACCESS_GUARD_WAIT_MS,
): Promise<InterBranchAccess | undefined> {
  const key = interBranchQueryKeys.access(tenantId)
  if (queryClient.getQueryState(key)?.status !== 'success') {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      ask(tenantId),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs)
      }),
    ])
    if (timer !== undefined) clearTimeout(timer)
  }
  const state = queryClient.getQueryState<InterBranchAccess>(key)
  return state?.status === 'success' ? state.data : undefined
}

/**
 * For the report view: `canRead` from the signal (session check while it loads or failed) and whether a
 * pair can be settled here (`null` = unknown → show the action as before; the server decides).
 */
export function useInterBranchAccess() {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const query = useQuery(
    computed(() => ({ ...interBranchAccessQueryOptions(tenantId.value), enabled: tenantId.value.length > 0 })),
  )
  const access = computed<InterBranchAccess | undefined>(() => (query.isSuccess.value ? query.data.value : undefined))
  const canRead = computed(() => access.value?.canRead ?? auth.userCan('read', 'InterBranchBalance'))
  const canSettlePair = (debtorTenantId: string, creditorTenantId: string): boolean => {
    const settleIn = access.value?.canSettleIn
    if (!settleIn) return true
    return settleIn.includes(debtorTenantId) || settleIn.includes(creditorTenantId)
  }
  return { access, canRead, canSettlePair }
}
