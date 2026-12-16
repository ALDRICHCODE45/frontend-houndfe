/**
 * ODD move-user-customer T3 (S2–S4; doc 80 §3.1–3.2; board 01): the state of «Mover a otra
 * sucursal».
 *
 * - Nothing is asked while the panel is closed.
 * - On open: eligibility (the person's blockers and every destination). The only movable
 *   destination is chosen by itself; with several, the person picks.
 * - «Sale de Centro» comes chosen (S2). Each destination × «sale / se queda» has its own preview,
 *   read once and kept until «Revisar de nuevo»; it expires at `expiresAt` (10 min).
 * - The reason, the roles and the work decisions survive a new preview when they still make sense
 *   (board 04); another destination starts its roles and decisions from scratch (they belong to it).
 */
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { staffMoveApi } from '../api/staffMove.api'
import type { StaffMovePreview, StaffWorkGroup, StaffWorkKind, StaffWorkResolution } from '../interfaces/staff-move.types'
import {
  emptyStaffChoices,
  reconcileStaffChoices,
  setGroupChoice,
  setItemChoice,
  staffPreviewDeadline,
  staffReasonState,
  type StaffMoveChoices,
} from '../utils/staffMove.utils'

const MAX_TIMEOUT = 2 ** 31 - 1

export function useStaffMove(userId: Ref<string>, open: Ref<boolean>) {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const actorId = computed(() => (auth.user as { id?: string } | null | undefined)?.id ?? '')

  const targetTenantId = ref<string | null>(null)
  const keepOrigin = ref(false)
  const reason = ref('')
  const choices = ref<StaffMoveChoices>(emptyStaffChoices())
  const expired = ref(false)

  const eligibilityQuery = useQuery({
    queryKey: computed(() => ['staff-move', 'eligibility', tenantId.value, actorId.value, userId.value]),
    queryFn: () => staffMoveApi.eligibility(userId.value),
    enabled: computed(() => open.value && userId.value !== ''),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })

  const eligibility = computed(() => eligibilityQuery.data.value ?? null)
  const personBlockers = computed(() => eligibility.value?.blockers ?? [])
  const targets = computed(() => eligibility.value?.targets ?? [])
  const movableTargets = computed(() => targets.value.filter((target) => target.canMoveHere))
  const target = computed(() => targets.value.find((item) => item.tenantId === targetTenantId.value) ?? null)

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
    () => open.value && userId.value !== '' && eligibilityQuery.isSuccess.value && personBlockers.value.length === 0 && target.value?.canMoveHere === true,
  )

  const previewQuery = useQuery({
    queryKey: computed(() => ['staff-move', 'preview', tenantId.value, actorId.value, userId.value, targetTenantId.value ?? '', keepOrigin.value]),
    queryFn: () => staffMoveApi.preview(userId.value, { targetTenantId: targetTenantId.value ?? '', keepOrigin: keepOrigin.value }),
    enabled: previewEnabled,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const preview = computed<StaffMovePreview | null>(() => (previewEnabled.value ? (previewQuery.data.value ?? null) : null))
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
      choices.value = reconcileStaffChoices(value, choices.value)
      const wait = staffPreviewDeadline(value.expiresAt, receivedAt.value) - Date.now()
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
    if (next !== previous) choices.value = emptyStaffChoices()
  })

  watch(open, (isOpen) => {
    if (isOpen) return
    clearTimer()
    expired.value = false
    reason.value = ''
    keepOrigin.value = false
    choices.value = emptyStaffChoices()
    targetTenantId.value = null
  })

  onScopeDispose(clearTimer)

  const reasonInfo = computed(() => staffReasonState(reason.value))

  function chooseTarget(tenant: string) {
    if (targets.value.find((candidate) => candidate.tenantId === tenant)?.canMoveHere) targetTenantId.value = tenant
  }

  function setRoles(ids: string[]) {
    choices.value = { ...choices.value, roleIds: [...ids] }
  }

  function chooseGroup(group: StaffWorkGroup, resolution: StaffWorkResolution) {
    choices.value = setGroupChoice(choices.value, group, resolution)
  }

  function chooseItem(kind: StaffWorkKind, id: string, resolution: StaffWorkResolution) {
    choices.value = setItemChoice(choices.value, kind, id, resolution)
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
    personBlockers,
    targets,
    movableTargets,
    target,
    targetTenantId,
    keepOrigin,
    preview,
    previewEnabled,
    receivedAt,
    expired,
    reason,
    reasonInfo,
    choices,
    chooseTarget,
    setRoles,
    chooseGroup,
    chooseItem,
    recheck,
  }
}
