/**
 * linked-customers T4 (board 06, handoff 76 §5.4; S3, S4): the possible-duplicates inbox of this
 * branch — pages of ≤50 pairs (newest first, by cursor) per tab («Por revisar» = PENDING, «Marcados
 * como distintos» = DISTINCT), «Son el mismo» / «Son distintos» (resolve), «Deshacer» (DELETE), and
 * «Vincular los N…» for the exact group, one pair after the other (two links into one group must
 * not race). Each pair keeps its result in words in place; a refusal (GROUP_CONFLICT,
 * CUSTOMERS_DO_NOT_MATCH, DECISION_NOT_FOUND) is said, never retried blindly.
 */
import { computed, reactive, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useInfiniteQuery, useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerLinksApi, inboxErrorMessage, linkErrorCode, linkErrorStatus } from '../api/customer-links.api'
import type { InboxPage, InboxPair, InboxStatus } from '../interfaces/customer-links.types'
import { inboxResolvedText, type InboxAction } from '../utils/duplicatesInbox'

export interface InboxOutcome {
  state: 'busy' | 'done' | 'failed'
  action: InboxAction
  text: string
  /** «Reintentar» only for a race or a failed request, never for a refusal. */
  retryable: boolean
}

const REFUSALS = new Set(['GROUP_CONFLICT', 'CUSTOMERS_DO_NOT_MATCH', 'DECISION_NOT_FOUND', 'ALREADY_LINKED', 'CUSTOMER_NOT_FOUND', 'NO_PERMISSION', 'NOT_A_MEMBER', 'TENANT_INACTIVE'])

export function useDuplicatesInbox(status: MaybeRefOrGetter<InboxStatus>, enabled: MaybeRefOrGetter<boolean>) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => authStore.currentTenantId ?? '')

  const query = useInfiniteQuery({
    queryKey: computed(() => customerQueryKeys.duplicatesInbox(tenantId.value, toValue(status))),
    queryFn: ({ pageParam }) => customerLinksApi.listDecisions({ status: toValue(status), cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: InboxPage) => last.nextCursor ?? undefined,
    enabled: computed(() => Boolean(tenantId.value) && toValue(enabled)),
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: false,
  })

  const pairs = computed<InboxPair[]>(() => {
    const seen = new Set<string>()
    return (query.data.value?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((pair) => (seen.has(pair.id) ? false : (seen.add(pair.id), true)))
  })
  const hasMore = computed(() => query.hasNextPage.value === true)

  /** Results of this visit, per pair id (kept in place until the tab is read again). */
  const outcomes = reactive(new Map<string, InboxOutcome>())
  const counts = reactive({ linked: 0, distinct: 0, undone: 0 })
  watch(
    () => toValue(status),
    () => outcomes.clear(),
  )

  const state = computed<'loading' | 'error' | 'empty' | 'done' | 'ready'>(() => {
    if (pairs.value.length > 0) {
      const allDone = pairs.value.every((pair) => outcomes.get(pair.id)?.state === 'done')
      return allDone && !hasMore.value && toValue(status) === 'PENDING' ? 'done' : 'ready'
    }
    if (query.isError.value) return 'error'
    if (query.isPending.value || query.isFetching.value) return 'loading'
    return 'empty'
  })

  async function afterChange() {
    const tenant = tenantId.value
    await Promise.all([
      // The other tab and the customers' pages («Mismo cliente», «Distinto de …») follow.
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.duplicatesInboxAll(tenant), refetchType: 'none' }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.linkedAll(tenant) }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenant) }),
    ])
  }

  async function act(pair: InboxPair, action: InboxAction): Promise<boolean> {
    if (outcomes.get(pair.id)?.state === 'busy') return false
    outcomes.set(pair.id, { state: 'busy', action, text: '', retryable: false })
    try {
      if (action === 'UNDO') await customerLinksApi.undoDecision(pair.id)
      else await customerLinksApi.resolveDecision(pair.id, action)
      outcomes.set(pair.id, { state: 'done', action, text: inboxResolvedText(pair, action), retryable: false })
      if (action === 'SAME') counts.linked += 1
      else if (action === 'DISTINCT') counts.distinct += 1
      else counts.undone += 1
      return true
    } catch (error) {
      const code = linkErrorCode(error)
      const refused = (code !== null && REFUSALS.has(code)) || linkErrorStatus(error) === 404 || linkErrorStatus(error) === 403
      outcomes.set(pair.id, { state: 'failed', action, text: inboxErrorMessage(error), retryable: !refused })
      return false
    }
  }

  async function resolve(pair: InboxPair, answer: 'SAME' | 'DISTINCT') {
    const ok = await act(pair, answer)
    if (ok) void afterChange()
    return ok
  }

  async function undo(pair: InboxPair) {
    const ok = await act(pair, 'UNDO')
    if (ok) void afterChange()
    return ok
  }

  /** «Vincular N pares»: one after the other; returns how many linked. */
  async function linkAll(selected: readonly InboxPair[]): Promise<{ linked: number; failed: InboxPair[] }> {
    const failed: InboxPair[] = []
    let linked = 0
    for (const pair of selected) {
      if (await act(pair, 'SAME')) linked += 1
      else failed.push(pair)
    }
    if (linked > 0) void afterChange()
    return { linked, failed }
  }

  /** «Reintentar» the last action of that pair. */
  async function retry(pair: InboxPair) {
    const last = outcomes.get(pair.id)
    if (!last || last.state !== 'failed' || !last.retryable) return
    if (last.action === 'UNDO') await undo(pair)
    else await resolve(pair, last.action)
  }

  return Object.assign(query, { pairs, hasMore, outcomes, counts, state, resolve, undo, linkAll, retry })
}
