/**
 * ODD move-user-customer T4 (doc 80 §4.1, §4.2): the state of the «Mover a otra sucursal» panel of a
 * customer (same shape as move-sale's useSaleMove).
 *
 * - Nothing is asked while the panel is closed.
 * - On open: eligibility (mode, money, blockers, destinations). The only possible destination is
 *   chosen by itself; with several, the person picks before any preview.
 * - The preview (MOVE and USE_LINKED only; COPY_AND_LINK has none) is read once per destination and
 *   kept until «Revisar de nuevo»; it expires at `expiresAt` (10 minutes).
 * - The reason survives «Revisar de nuevo» and a change of destination; the duplicate decision
 *   belongs to the destination and starts empty (S11: nothing preselected).
 */
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { reasonState } from '@/features/POS/sales/utils/saleMove.utils'
import { customerMoveApi } from '../api/customer-move.api'
import type { CustomerMoveOnDuplicate, CustomerMovePreview, CustomerMoveTarget } from '../interfaces/customer-move.types'
import { customerMovePending, effectiveMoveMode, movePreviewDeadline } from '../utils/customerMove.utils'

const MAX_TIMEOUT = 2 ** 31 - 1

/** Local keys (the shared registry is outside this feature): tenant + user scoped, never cached. */
export const customerMoveQueryKeys = {
  eligibility: (tenantId: string, userId: string, customerId: string) => ['customer-move', tenantId, userId, customerId, 'eligibility'] as const,
  preview: (tenantId: string, userId: string, customerId: string, targetTenantId: string) =>
    ['customer-move', tenantId, userId, customerId, 'preview', targetTenantId] as const,
}

/** Blockers of a destination that stop a copy too (a missing «Mover clientes a otra sucursal» there does not). */
const COPY_STOPPERS = new Set(['NOT_A_MEMBER', 'TARGET_INACTIVE', 'SAME_BRANCH'])

export function useCustomerMove(customerId: Ref<string>, open: Ref<boolean>) {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const userId = computed(() => (auth.user as { id?: string } | null | undefined)?.id ?? '')

  const targetTenantId = ref<string | null>(null)
  const reason = ref('')
  const duplicate = ref<CustomerMoveOnDuplicate | null>(null)
  const expired = ref(false)

  const eligibilityQuery = useQuery({
    queryKey: computed(() => customerMoveQueryKeys.eligibility(tenantId.value, userId.value, customerId.value)),
    queryFn: () => customerMoveApi.eligibility(customerId.value),
    enabled: computed(() => open.value && customerId.value !== ''),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })

  const eligibility = computed(() => eligibilityQuery.data.value ?? null)
  const copyMode = computed(() => eligibility.value?.mode === 'COPY_AND_LINK')
  /** Blockers of the customer itself; the money ones are the COPY_AND_LINK mode, not a dead end. */
  const customerBlockers = computed(() => (eligibility.value?.blockers ?? []).filter((blocker) => !blocker.code.startsWith('CUSTOMER_HAS_')))
  const targets = computed(() => eligibility.value?.targets ?? [])
  const choosable = (item: CustomerMoveTarget) => (copyMode.value ? !item.blockers.some((blocker) => COPY_STOPPERS.has(blocker.code)) : item.canMoveHere)
  const choosableTargets = computed(() => targets.value.filter(choosable))
  const target = computed(() => targets.value.find((item) => item.tenantId === targetTenantId.value) ?? null)
  const targetMode = computed(() => (eligibility.value ? effectiveMoveMode(eligibility.value, target.value) : 'MOVE'))

  watch(
    eligibility,
    (value) => {
      if (!value) return
      const current = value.targets.find((item) => item.tenantId === targetTenantId.value)
      if (current && choosable(current)) return
      const options = value.targets.filter(choosable)
      targetTenantId.value = options.length === 1 ? options[0]!.tenantId : null
    },
    { immediate: true },
  )

  const previewEnabled = computed(
    () =>
      open.value
      && customerId.value !== ''
      && eligibilityQuery.isSuccess.value
      && !copyMode.value
      && customerBlockers.value.length === 0
      && target.value?.canMoveHere === true,
  )

  const previewQuery = useQuery({
    queryKey: computed(() => customerMoveQueryKeys.preview(tenantId.value, userId.value, customerId.value, targetTenantId.value ?? '')),
    queryFn: () => customerMoveApi.preview(customerId.value, targetTenantId.value ?? ''),
    enabled: previewEnabled,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const preview = computed<CustomerMovePreview | null>(() => (previewEnabled.value ? (previewQuery.data.value ?? null) : null))
  /** Phase 3: the preview says its own mode (MOVE or USE_LINKED); it wins over the destination's. */
  const mode = computed(() => (targetMode.value !== 'COPY_AND_LINK' && preview.value?.mode ? preview.value.mode : targetMode.value))
  const receivedAt = ref<number | null>(null)

  let timer: ReturnType<typeof setTimeout> | null = null
  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  watch(
    () => [previewQuery.data.value, previewQuery.dataUpdatedAt.value] as const,
    ([value]) => {
      clearTimer()
      expired.value = false
      if (!value) {
        receivedAt.value = null
        return
      }
      receivedAt.value = Date.now()
      // A chosen match that is no longer offered is dropped; CREATE_NEW stays a valid answer.
      const chosen = duplicate.value
      if (chosen?.action === 'LINK_EXISTING' && !value.targetMatches.some((match) => match.customerId === chosen.customerId)) duplicate.value = null
      if (value.targetMatches.length === 0) duplicate.value = null
      const wait = movePreviewDeadline(value.expiresAt, receivedAt.value) - Date.now()
      if (wait <= 0) expired.value = true
      else
        timer = setTimeout(() => {
          timer = null
          expired.value = true
        }, Math.min(wait, MAX_TIMEOUT))
    },
    { immediate: true },
  )

  watch(targetTenantId, (next, previous) => {
    if (next !== previous) duplicate.value = null
  })

  watch(open, (isOpen) => {
    if (isOpen) return
    clearTimer()
    expired.value = false
    reason.value = ''
    duplicate.value = null
    targetTenantId.value = null
  })

  onScopeDispose(clearTimer)

  const reasonInfo = computed(() => reasonState(reason.value))
  const pending = computed(() =>
    preview.value ? customerMovePending(preview.value, mode.value, duplicate.value, reasonInfo.value, target.value?.name ?? null) : [],
  )

  function chooseTarget(tenant: string) {
    const item = targets.value.find((candidate) => candidate.tenantId === tenant)
    if (item && choosable(item)) targetTenantId.value = tenant
  }

  function chooseDuplicate(choice: CustomerMoveOnDuplicate) {
    duplicate.value = choice
  }

  /** «Revisar de nuevo»: re-reads the destinations and, when still possible, the preview. */
  async function recheck() {
    expired.value = false
    await eligibilityQuery.refetch()
    if (previewEnabled.value) await previewQuery.refetch()
  }

  return {
    eligibilityQuery,
    previewQuery,
    eligibility,
    copyMode,
    customerBlockers,
    targets,
    choosableTargets,
    choosable,
    target,
    targetTenantId,
    mode,
    preview,
    previewEnabled,
    receivedAt,
    expired,
    reason,
    reasonInfo,
    duplicate,
    pending,
    chooseTarget,
    chooseDuplicate,
    recheck,
  }
}
