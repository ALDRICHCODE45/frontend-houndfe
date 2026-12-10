// Handoff 74 §8.3 (bot-cancellations-refunds T5 Part B-4): a store-credit payout creates a refund in
// «Reembolsos», so the refunds list, counts and detail (all under the pending-refunds prefix) refresh.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

vi.mock('../../api/customer-store-credit.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-store-credit.api')>()
  return { ...actual, customerStoreCreditApi: { ...actual.customerStoreCreditApi, payout: vi.fn(), adjust: vi.fn() } }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

import { customerStoreCreditApi } from '../../api/customer-store-credit.api'
import { useStoreCreditWrites } from '../useCustomerStoreCredit'

function mountWrites() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  let writes!: ReturnType<typeof useStoreCreditWrites>
  mount(
    defineComponent({
      setup() {
        writes = useStoreCreditWrites('cust-1')
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  const keys = () => invalidate.mock.calls.map((call) => (call[0] as { queryKey: unknown[] }).queryKey)
  return { writes, keys }
}

describe('useStoreCreditWrites — refunds refresh', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a payout invalidates the refunds queries (pending-refunds prefix)', async () => {
    vi.mocked(customerStoreCreditApi.payout).mockResolvedValue({ balanceCents: 0, refundId: 'r-1' })
    const { writes, keys } = mountWrites()
    await writes.payout({ amountCents: 1000, clabe: '002180700123456788', holderName: 'Juan Pérez', reason: 'Lo pidió' } as never, 'key-1')
    expect(keys()).toContainEqual(['sales', 'tenant-1', 'pending-refunds'])
  })

  it('an adjustment does not touch the refunds', async () => {
    vi.mocked(customerStoreCreditApi.adjust).mockResolvedValue({ balanceCents: 500, movement: null })
    const { writes, keys } = mountWrites()
    await writes.adjust({ amountCents: 500, reason: 'Ajuste' } as never, 'key-2')
    expect(keys()).not.toContainEqual(['sales', 'tenant-1', 'pending-refunds'])
  })
})
