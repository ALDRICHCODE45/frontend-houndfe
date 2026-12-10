import { computed, readonly, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { saleApi } from '@/features/POS/sales/api/sale.api'
import type {
  RefundDetail,
  RefundBankDetails,
  RefundDeductionInput,
  RefundRemovedDeductionInput,
  RefundDestinationInput,
  RefundHistoryEntry,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import { isRefundsEndpointMissing, mapRefundError, type RefundErrorInfo } from '../utils/refundErrors'
import { toRefundView, type RefundView } from '../utils/refundView'
import { refundQueryKeys } from './refundQueryKeys'

export type RefundSaveOutcome =
  | { status: 'saved'; refund: RefundView }
  | { status: 'failed'; error: RefundErrorInfo }
  | { status: 'ignored' }

export interface UseRefundDetailOptions {
  tenantId: MaybeRefOrGetter<string | null | undefined>
  refundId: MaybeRefOrGetter<string | null>
  /** `userCan('read', 'SaleRefund')` and the panel is open. */
  enabled: MaybeRefOrGetter<boolean>
  /** The list row, shown while the detail loads and when the backend has no detail yet (§12). */
  fallback: () => RefundView | null
}

/**
 * One refund with its history (handoff 74 §5.3) and its edits: deductions (§5.4) and destination
 * (§5.5), both with the `expectedVersion` of the refund on screen.
 *
 * After a save, or after an error that means the refund changed (`VERSION_CONFLICT`, already
 * settled, gone, net below settled), the whole pending-refunds prefix is invalidated: the detail,
 * the list, the counts and the dashboard refetch, so the open form retries with the new version.
 */
export function useRefundDetail(options: UseRefundDetailOptions) {
  const queryClient = useQueryClient()
  const tenantId = computed(() => toValue(options.tenantId)?.trim() ?? '')
  const refundId = computed(() => toValue(options.refundId))
  const enabled = computed(
    () => tenantId.value.length > 0 && Boolean(refundId.value) && toValue(options.enabled) === true,
  )

  const query = useQuery({
    queryKey: computed(() => refundQueryKeys.detail(tenantId.value, refundId.value ?? '')),
    queryFn: async ({ signal }) => {
      try {
        return await saleApi.getRefund(refundId.value!, { signal })
      } catch (error) {
        // Before backend T3 there is no detail endpoint: the list row stands in for it.
        if (isRefundsEndpointMissing(error)) return null
        throw error
      }
    },
    enabled,
    staleTime: 15_000,
    retry: false,
  })

  const detail = computed(() => (enabled.value ? query.data.value : undefined))
  const error = computed(() => (enabled.value && query.isError.value ? mapRefundError(query.error.value) : null))
  const notFound = computed(() => error.value?.code === 'REFUND_NOT_FOUND')

  const refund = computed<RefundView | null>(() => {
    if (notFound.value) return null
    if (detail.value) return toRefundView(detail.value)
    return options.fallback()
  })
  const history = computed<RefundHistoryEntry[]>(() => detail.value?.history ?? [])

  const isSaving = shallowRef(false)

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.pendingRefundsPrefix(tenantId.value) })
    const saleId = refund.value?.saleId
    if (saleId) void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, saleId) })
  }

  /**
   * Doc 74 «Diferencias (T2)» #10/#11: a save answers the refund's new `version` (and balance). It is
   * written into the cached detail at once, so a next PATCH before the refetch lands never sends the
   * old version; the refetch then brings everything else (history, settlements…).
   */
  function adoptSaved(saved: Parameters<typeof toRefundView>[0]) {
    if (typeof saved.version !== 'number') return
    const key = refundQueryKeys.detail(tenantId.value, saved.id)
    queryClient.setQueryData<RefundDetail | null>(key, (old) =>
      old
        ? {
            ...old,
            version: saved.version!,
            status: saved.status,
            ...(saved.deductions ? { deductions: saved.deductions } : {}),
            ...(saved.grossCents !== undefined ? { grossCents: saved.grossCents } : {}),
            ...(saved.netCents !== undefined ? { netCents: saved.netCents } : {}),
            ...(saved.remainingCents !== undefined ? { remainingCents: saved.remainingCents } : {}),
            // T3 #7 / T4 #7: PATCH …/destination answers the full object; a STORE_CREDIT change comes
            // back SETTLED with the new destination and its automatic settlement.
            ...(saved.destination !== undefined ? { destination: saved.destination } : {}),
            ...(saved.settledAt !== undefined ? { settledAt: saved.settledAt } : {}),
            ...(saved.settlements !== undefined ? { settlements: saved.settlements } : {}),
            settledCents: saved.settledCents,
            amountCents: saved.amountCents,
            outstandingCents: saved.outstandingCents,
          }
        : old,
    )
  }

  async function save(
    send: (id: string, expectedVersion: number) => Promise<Parameters<typeof toRefundView>[0]>,
  ): Promise<RefundSaveOutcome> {
    const current = refund.value
    if (isSaving.value || !current || current.version === null) return { status: 'ignored' }
    isSaving.value = true
    try {
      const saved = await send(current.id, current.version)
      const updated = toRefundView(saved)
      adoptSaved(saved)
      refresh()
      return { status: 'saved', refund: updated }
    } catch (caught) {
      const mapped = mapRefundError(caught)
      if (mapped.refetch) refresh()
      return { status: 'failed', error: mapped }
    } finally {
      isSaving.value = false
    }
  }

  /** §5.4 + L3: `removedDeductions` only when an applied deduction was removed. */
  function saveDeductions(input: {
    reason: string
    deductions: RefundDeductionInput[]
    removedDeductions?: RefundRemovedDeductionInput[]
  }) {
    return save((id, expectedVersion) =>
      saleApi.updateRefundDeductions(id, {
        expectedVersion,
        reason: input.reason,
        deductions: input.deductions,
        ...(input.removedDeductions?.length ? { removedDeductions: input.removedDeductions } : {}),
      }),
    )
  }

  function saveDestination(input: { reason: string; destination: RefundDestinationInput }) {
    return save((id, expectedVersion) =>
      saleApi.updateRefundDestination(id, { expectedVersion, reason: input.reason, destination: input.destination }),
    )
  }

  return {
    refund,
    history,
    /** The detail endpoint answered (history and version are the server's). */
    hasDetail: computed(() => Boolean(detail.value)),
    isLoading: computed(() => enabled.value && query.isLoading.value),
    error,
    notFound,
    isSaving: readonly(isSaving),
    saveDeductions,
    saveDestination,
    refresh,
  }
}

/**
 * «Ver CLABE» (§5.3, `read:RefundBankDetails`): the full CLABE lives only in this ref while the
 * panel is open, never in the query cache; `hide()` forgets it (the panel calls it on close and
 * when it moves to another refund). Each reveal is audited by the backend, so the detail is
 * refreshed afterwards to show the `BANK_DETAILS_REVEALED` entry.
 */
export function useBankDetailsReveal(options: { onRevealed?: () => void } = {}) {
  const revealed = shallowRef<RefundBankDetails | null>(null)
  const isRevealing = shallowRef(false)
  const error = shallowRef<string | null>(null)
  let generation = 0

  async function reveal(refundId: string) {
    if (isRevealing.value) return
    const mine = ++generation
    isRevealing.value = true
    error.value = null
    try {
      const details = await saleApi.revealRefundBankDetails(refundId)
      // A hide() while the request was in flight wins: never show it after the panel closed.
      if (mine === generation) {
        revealed.value = details
        options.onRevealed?.()
      }
    } catch (caught) {
      if (mine === generation) error.value = mapRefundError(caught).message
    } finally {
      if (mine === generation) isRevealing.value = false
    }
  }

  function hide() {
    generation += 1
    revealed.value = null
    error.value = null
    isRevealing.value = false
  }

  return { revealed: readonly(revealed), isRevealing: readonly(isRevealing), error: readonly(error), reveal, hide }
}
