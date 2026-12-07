// ODD owner-decisions-permissions T4 — handoff 63: each driver cash query runs only with its own
// permission (the server answers 403 otherwise), and the commands refresh every driver cash slot.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { driverCashQueryKeys } from '@/core/shared/constants/query-keys'
import { cashQueryKeys } from '@/features/POS/cash-register/composables/cashQueryKeys'

const grants = vi.hoisted(() => ({ value: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 't-1',
    user: { id: 'u-1' },
    userCan: (action: string, subject: string) => grants.value.has(`${action}:${subject}`),
  }),
}))

const api = vi.hoisted(() => ({
  getMine: vi.fn(),
  createHandover: vi.fn(),
  listHandovers: vi.fn(),
  receiveHandover: vi.fn(),
  getCustody: vi.fn(),
}))
vi.mock('../../api/driver-cash.api', () => ({ driverCashApi: api }))

import {
  useCreateDriverCashHandover,
  useDriverCashCustody,
  useDriverCashHandovers,
  useMyDriverCash,
  useReceiveDriverCashHandover,
} from '../useDriverCash'

function run<T>(factory: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  let result!: T
  mount(defineComponent({ setup() { result = factory(); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { result, queryClient }
}

beforeEach(() => {
  vi.clearAllMocks()
  grants.value = new Set()
  api.getMine.mockResolvedValue({ pendingCents: 100, availableCents: 100, inPendingHandoverCents: 0 })
  api.listHandovers.mockResolvedValue([])
  api.getCustody.mockResolvedValue({ totalPendingCents: 0, items: [] })
})

describe('driver cash queries are gated by their own permission', () => {
  it('GET /driver-cash/me needs create:DriverCashHandover', async () => {
    const { result } = run(() => useMyDriverCash())
    await flushPromises()
    expect(result.allowed.value).toBe(false)
    expect(api.getMine).not.toHaveBeenCalled()

    grants.value = new Set(['create:DriverCashHandover'])
    const allowed = run(() => useMyDriverCash())
    await flushPromises()
    expect(allowed.result.allowed.value).toBe(true)
    expect(api.getMine).toHaveBeenCalledTimes(1)
    expect(allowed.result.data.value?.pendingCents).toBe(100)
  })

  it('GET /driver-cash/handovers needs update:DriverCashHandover (create is not enough)', async () => {
    grants.value = new Set(['create:DriverCashHandover', 'read:DriverCashCustody'])
    run(() => useDriverCashHandovers())
    await flushPromises()
    expect(api.listHandovers).not.toHaveBeenCalled()

    grants.value = new Set(['update:DriverCashHandover'])
    run(() => useDriverCashHandovers())
    await flushPromises()
    expect(api.listHandovers).toHaveBeenCalledWith('PENDING')
  })

  it('GET /driver-cash/custody needs read:DriverCashCustody', async () => {
    grants.value = new Set(['create:DriverCashHandover', 'update:DriverCashHandover'])
    run(() => useDriverCashCustody())
    await flushPromises()
    expect(api.getCustody).not.toHaveBeenCalled()

    grants.value = new Set(['read:DriverCashCustody'])
    run(() => useDriverCashCustody())
    await flushPromises()
    expect(api.getCustody).toHaveBeenCalledTimes(1)
  })
})

describe('driver cash commands', () => {
  it('a handover forwards the caller key and refreshes every driver cash slot of the tenant', async () => {
    grants.value = new Set(['create:DriverCashHandover'])
    api.createHandover.mockResolvedValue({ id: 'h1' })
    const { result, queryClient } = run(() => useCreateDriverCashHandover())
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    await result.mutateAsync({ payload: { declaredCents: 100 }, idempotencyKey: 'attempt-1' })
    expect(api.createHandover).toHaveBeenCalledWith({ declaredCents: 100 }, 'attempt-1')
    expect(spy).toHaveBeenCalledWith({ queryKey: driverCashQueryKeys.all('t-1') })
  })

  it('a receipt forwards the caller key and refreshes driver cash and the tenant cash slots', async () => {
    grants.value = new Set(['update:DriverCashHandover'])
    api.receiveHandover.mockResolvedValue({ id: 'h1' })
    const { result, queryClient } = run(() => useReceiveDriverCashHandover())
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    await result.mutateAsync({ id: 'h1', payload: { cashSessionId: 's1', receivedCents: 100 }, idempotencyKey: 'attempt-2' })
    expect(api.receiveHandover).toHaveBeenCalledWith('h1', { cashSessionId: 's1', receivedCents: 100 }, 'attempt-2')
    expect(spy).toHaveBeenCalledWith({ queryKey: driverCashQueryKeys.all('t-1') })
    expect(spy).toHaveBeenCalledWith({ queryKey: cashQueryKeys.tenantPrefix('t-1') })
  })
})
