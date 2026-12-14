/**
 * interBranchAccess.ts — the «Cuentas entre sucursales» access signal (handoff 76 §9.8, linked-customers
 * fix unit L13-F1).
 *
 * GET /inter-branch/store-credit/access answers whether the user can read the report in ANY branch
 * (`canRead`) and where they can record settlements (`canSettleIn`). The session permissions are the
 * session branch's only, so they cannot answer it. One vue-query entry per session branch AND user (S6:
 * a shared terminal never hands one user's answer to the next):
 * - cached for the session (`staleTime: Infinity`) for the menu and the route guard; a branch switch
 *   clears the shared cache (`useAuthStore.switchTenant`), so the next read asks again; the report view
 *   asks again every time it opens (`refetchOnMount: 'always'`);
 * - no user id, or a single-branch user (memberships known, ≤ 1), never asks: the session check;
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

/**
 * Whose answer it is (linked-customers S6): the session branch AND the user, so on a shared terminal a
 * cashier never inherits a manager's `canRead` (nor the reverse) even before the cache is cleared.
 */
export interface InterBranchAccessScope {
  readonly tenantId: string
  readonly userId: string
}

/**
 * The scope to ask for, or `null` to keep the session check without asking:
 * - no session branch or no user id (logged out, expired session, global mode);
 * - a user with one branch or none, when the branch list is known (nothing beyond the session).
 */
export function interBranchAccessScope(input: {
  tenantId?: string | null
  userId?: string | null
  memberships?: readonly unknown[] | null
}): InterBranchAccessScope | null {
  if (!input.tenantId || !input.userId) return null
  if (Array.isArray(input.memberships) && input.memberships.length <= 1) return null
  return { tenantId: input.tenantId, userId: input.userId }
}

export function interBranchAccessQueryOptions(scope: InterBranchAccessScope) {
  return {
    queryKey: interBranchQueryKeys.access(scope.tenantId, scope.userId),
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

function ask(scope: InterBranchAccessScope) {
  return queryClient.prefetchQuery(interBranchAccessQueryOptions(scope))
}

/**
 * The cached signal for this user on this branch, `undefined` while it loads or after it failed.
 * Reactive. A missing entry is asked once, off the current evaluation (a microtask), so reading never
 * writes during a render.
 */
export function peekInterBranchAccess(scope: InterBranchAccessScope): InterBranchAccess | undefined {
  track()
  const key = interBranchQueryKeys.access(scope.tenantId, scope.userId)
  const state = queryClient.getQueryState<InterBranchAccess>(key)
  if (!state) {
    queueMicrotask(() => {
      if (!queryClient.getQueryState(key)) void ask(scope)
    })
    return undefined
  }
  return state.status === 'success' ? state.data : undefined
}

/** For the route guard: the signal once it settles (bounded wait), `undefined` when it failed or took too long. */
export async function loadInterBranchAccess(
  scope: InterBranchAccessScope,
  waitMs = INTER_BRANCH_ACCESS_GUARD_WAIT_MS,
): Promise<InterBranchAccess | undefined> {
  const key = interBranchQueryKeys.access(scope.tenantId, scope.userId)
  if (queryClient.getQueryState(key)?.status !== 'success') {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      ask(scope),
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
  const scope = computed(() =>
    interBranchAccessScope({
      tenantId: auth.currentTenantId,
      userId: auth.user?.id,
      memberships: auth.memberships,
    }),
  )
  // The menu keeps its session answer; opening the report asks again (§9.8: a permission changed
  // mid-session shows here), keeping the cached answer on screen while it does.
  const query = useQuery(
    computed(() => ({
      ...interBranchAccessQueryOptions(scope.value ?? { tenantId: '', userId: '' }),
      enabled: scope.value !== null,
      refetchOnMount: 'always' as const,
    })),
  )
  const access = computed<InterBranchAccess | undefined>(() =>
    scope.value !== null && query.isSuccess.value ? query.data.value : undefined,
  )
  const canRead = computed(() => access.value?.canRead ?? auth.userCan('read', 'InterBranchBalance'))
  const canSettlePair = (debtorTenantId: string, creditorTenantId: string): boolean => {
    const settleIn = access.value?.canSettleIn
    if (!settleIn) return true
    return settleIn.includes(debtorTenantId) || settleIn.includes(creditorTenantId)
  }
  return { access, canRead, canSettlePair }
}
