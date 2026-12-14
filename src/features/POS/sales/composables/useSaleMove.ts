/**
 * ODD move-sale T2 (doc 79 §2, §3): the state of the «Mover venta a otra sucursal» panel.
 *
 * - Nothing is asked while the panel is closed (single-branch users never open it).
 * - On open: eligibility (sale blockers and destinations). The only movable destination is chosen
 *   by itself; with several, the person picks before any preview (board 02-b note).
 * - The preview is read once per destination and kept until «Revisar de nuevo» (no silent refetch
 *   that would swap the token); it expires at `expiresAt` (15 min).
 * - The reason and the choices survive «Revisar de nuevo» (board 04 «tus elecciones siguen aquí");
 *   choosing another destination resets the choices (they belong to that branch), not the reason.
 */
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { saleMoveQueryKeys } from '@/core/shared/constants/query-keys'
import { saleMoveApi } from '../api/saleMove.api'
import type { SaleMoveCustomerChoice, SaleMoveLineChoice, SaleMovePreview } from '../interfaces/sale-move.types'
import {
  emptyMoveChoices,
  movePending,
  previewDeadline,
  reasonState,
  reconcileMoveChoices,
  type MoveChoices,
} from '../utils/saleMove.utils'

/** setTimeout cannot wait longer than this (≈24.8 days). */
const MAX_TIMEOUT = 2 ** 31 - 1

export function useSaleMove(saleId: Ref<string>, open: Ref<boolean>) {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const userId = computed(() => (auth.user as { id?: string } | null | undefined)?.id ?? '')
  const originName = computed(
    () => (auth.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === auth.currentTenantId)?.name ?? null,
  )

  const targetTenantId = ref<string | null>(null)
  const reason = ref('')
  const choices = ref<MoveChoices>(emptyMoveChoices())
  const expired = ref(false)

  const eligibilityQuery = useQuery({
    queryKey: computed(() => saleMoveQueryKeys.eligibility(tenantId.value, userId.value, saleId.value)),
    queryFn: () => saleMoveApi.eligibility(saleId.value),
    enabled: computed(() => open.value && saleId.value !== ''),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })

  const eligibility = computed(() => eligibilityQuery.data.value ?? null)
  const saleBlockers = computed(() => eligibility.value?.blockers ?? [])
  const targets = computed(() => eligibility.value?.targets ?? [])
  const movableTargets = computed(() => targets.value.filter((target) => target.canMoveHere))
  const target = computed(() => targets.value.find((item) => item.tenantId === targetTenantId.value) ?? null)

  // The only movable destination is chosen by itself; a chosen one that stopped being movable is dropped.
  watch(
    eligibility,
    (value) => {
      if (!value) return
      const current = value.targets.find((item) => item.tenantId === targetTenantId.value)
      if (current?.canMoveHere) return
      const movable = value.targets.filter((item) => item.canMoveHere)
      targetTenantId.value = movable.length === 1 ? movable[0]!.tenantId : null
    },
    { immediate: true },
  )

  const previewEnabled = computed(
    () =>
      open.value
      && saleId.value !== ''
      && eligibilityQuery.isSuccess.value
      && saleBlockers.value.length === 0
      && target.value?.canMoveHere === true,
  )

  const previewQuery = useQuery({
    queryKey: computed(() => saleMoveQueryKeys.preview(tenantId.value, userId.value, saleId.value, targetTenantId.value ?? '')),
    queryFn: () => saleMoveApi.preview(saleId.value, targetTenantId.value ?? ''),
    enabled: previewEnabled,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const preview = computed<SaleMovePreview | null>(() => (previewEnabled.value ? (previewQuery.data.value ?? null) : null))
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
      choices.value = reconcileMoveChoices(value, choices.value)
      const wait = previewDeadline(value.expiresAt, receivedAt.value) - Date.now()
      if (wait <= 0) expired.value = true
      else
        timer = setTimeout(() => {
          timer = null
          expired.value = true
        }, Math.min(wait, MAX_TIMEOUT))
    },
    { immediate: true },
  )

  // Another destination: its choices start from scratch (the reason stays).
  watch(targetTenantId, (next, previous) => {
    if (next !== previous) choices.value = emptyMoveChoices()
  })

  // Closing forgets everything: a new opening is a fresh review.
  watch(open, (isOpen) => {
    if (isOpen) return
    clearTimer()
    expired.value = false
    reason.value = ''
    choices.value = emptyMoveChoices()
    targetTenantId.value = null
  })

  onScopeDispose(clearTimer)

  const reasonInfo = computed(() => reasonState(reason.value))
  const pending = computed(() => (preview.value ? movePending(preview.value, choices.value, reasonInfo.value, originName.value) : []))

  function chooseTarget(tenant: string) {
    const item = targets.value.find((candidate) => candidate.tenantId === tenant)
    if (item?.canMoveHere) targetTenantId.value = tenant
  }

  function setLineChoice(lineId: string, choice: SaleMoveLineChoice) {
    choices.value = { ...choices.value, lines: { ...choices.value.lines, [lineId]: choice } }
  }

  function setCustomerChoice(choice: SaleMoveCustomerChoice) {
    choices.value = { ...choices.value, customer: choice }
  }

  function setMethodChoice(paymentId: string, paymentMethodId: string) {
    choices.value = { ...choices.value, methods: { ...choices.value.methods, [paymentId]: paymentMethodId } }
  }

  function setTill(cashSessionId: string) {
    choices.value = { ...choices.value, tillId: cashSessionId }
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
    saleBlockers,
    targets,
    movableTargets,
    target,
    targetTenantId,
    preview,
    previewEnabled,
    receivedAt,
    expired,
    reason,
    reasonInfo,
    choices,
    pending,
    chooseTarget,
    setLineChoice,
    setCustomerChoice,
    setMethodChoice,
    setTill,
    recheck,
  }
}
