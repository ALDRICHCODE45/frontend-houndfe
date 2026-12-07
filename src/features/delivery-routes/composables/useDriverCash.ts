/**
 * useDriverCash — driver cash custody data and commands (handoff 63, ODD owner-decisions-permissions T4).
 *
 * Every query runs ONLY with its own permission — the server answers 403 otherwise and the UI
 * shows only what the server allows:
 *   - useMyDriverCash         GET /driver-cash/me          create:DriverCashHandover
 *   - useDriverCashHandovers  GET /driver-cash/handovers   update:DriverCashHandover
 *   - useDriverCashCustody    GET /driver-cash/custody     read:DriverCashCustody
 * `allowed` is the gate the components render behind. Slots are tenant + user scoped.
 *
 * Commands take the caller-owned `Idempotency-Key` (one per attempt, see createAttemptKeys) and,
 * on success, refresh every driver cash slot of the tenant (balance, pending handovers and custody
 * move together). A receipt also refreshes the tenant's cash slots: the money enters the till.
 * Errors are left to the caller, which shows them inline.
 */
import { computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { driverCashQueryKeys } from '@/core/shared/constants/query-keys'
import { cashQueryKeys } from '@/features/POS/cash-register/composables/cashQueryKeys'
import { driverCashApi } from '../api/driver-cash.api'
import type {
  DriverCashCustody,
  DriverCashHandover,
  DriverCashHandoverPayload,
  DriverCashHandoverStatus,
  DriverCashMine,
  DriverCashReceivePayload,
} from '../interfaces/driver-cash.types'

function useScope() {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  const userId = computed(() => authStore.user?.id ?? '')
  const ready = computed(() => tenantId.value !== '' && userId.value !== '')
  return { authStore, tenantId, userId, ready }
}

export function useMyDriverCash() {
  const { authStore, tenantId, userId, ready } = useScope()
  const allowed = computed(() => authStore.userCan('create', 'DriverCashHandover'))
  const query = useQuery<DriverCashMine>({
    queryKey: computed(() => driverCashQueryKeys.mine(tenantId.value, userId.value)),
    queryFn: () => driverCashApi.getMine(),
    enabled: computed(() => allowed.value && ready.value),
    refetchOnWindowFocus: false,
  })
  return {
    allowed,
    data: computed(() => (allowed.value ? query.data.value ?? null : null)),
    isLoading: computed(() => allowed.value && query.isLoading.value),
    isError: computed(() => allowed.value && query.isError.value),
    refetch: () => (allowed.value ? query.refetch() : Promise.resolve(undefined)),
  }
}

export function useDriverCashHandovers(status: DriverCashHandoverStatus = 'PENDING') {
  const { authStore, tenantId, userId, ready } = useScope()
  const allowed = computed(() => authStore.userCan('update', 'DriverCashHandover'))
  const query = useQuery<DriverCashHandover[]>({
    queryKey: computed(() => driverCashQueryKeys.handovers(tenantId.value, userId.value, status)),
    queryFn: () => driverCashApi.listHandovers(status),
    enabled: computed(() => allowed.value && ready.value),
    refetchOnWindowFocus: false,
  })
  return {
    allowed,
    items: computed(() => (allowed.value ? query.data.value ?? [] : [])),
    isLoading: computed(() => allowed.value && query.isLoading.value),
    isError: computed(() => allowed.value && query.isError.value),
    refetch: () => (allowed.value ? query.refetch() : Promise.resolve(undefined)),
  }
}

export function useDriverCashCustody() {
  const { authStore, tenantId, userId, ready } = useScope()
  const allowed = computed(() => authStore.userCan('read', 'DriverCashCustody'))
  const query = useQuery<DriverCashCustody>({
    queryKey: computed(() => driverCashQueryKeys.custody(tenantId.value, userId.value)),
    queryFn: () => driverCashApi.getCustody(),
    enabled: computed(() => allowed.value && ready.value),
    refetchOnWindowFocus: false,
  })
  return {
    allowed,
    data: computed(() => (allowed.value ? query.data.value ?? null : null)),
    isLoading: computed(() => allowed.value && query.isLoading.value),
    isError: computed(() => allowed.value && query.isError.value),
    refetch: () => (allowed.value ? query.refetch() : Promise.resolve(undefined)),
  }
}

export interface CreateDriverCashHandoverInput {
  payload: DriverCashHandoverPayload
  idempotencyKey: string
}

export function useCreateDriverCashHandover() {
  const queryClient = useQueryClient()
  const { tenantId } = useScope()
  const mutation = useMutation<DriverCashHandover, AxiosError, CreateDriverCashHandoverInput>({
    mutationFn: ({ payload, idempotencyKey }) => driverCashApi.createHandover(payload, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: driverCashQueryKeys.all(tenantId.value) })
    },
  })
  return { mutateAsync: mutation.mutateAsync, isPending: mutation.isPending }
}

export interface ReceiveDriverCashHandoverInput {
  id: string
  payload: DriverCashReceivePayload
  idempotencyKey: string
}

export function useReceiveDriverCashHandover() {
  const queryClient = useQueryClient()
  const { tenantId } = useScope()
  const mutation = useMutation<DriverCashHandover, AxiosError, ReceiveDriverCashHandoverInput>({
    mutationFn: ({ id, payload, idempotencyKey }) => driverCashApi.receiveHandover(id, payload, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: driverCashQueryKeys.all(tenantId.value) })
      // The money entered the cashier's till: its detail, movements and corte figures change.
      void queryClient.invalidateQueries({ queryKey: cashQueryKeys.tenantPrefix(tenantId.value) })
    },
  })
  return { mutateAsync: mutation.mutateAsync, isPending: mutation.isPending }
}
