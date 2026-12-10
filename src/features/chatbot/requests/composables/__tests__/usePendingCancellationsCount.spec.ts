// T8 (Log L3, handoff 74 §4.3): pending CANCELLATION approvals for the «Solicitudes» nav badge, from
// counts.bySubtype.CANCELLATION, only for users who can decide them (approve:SaleCancellation).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { withQuery } from './withQuery'
import { countsFixture } from '../../interfaces/__tests__/chatbot-request.fixture'
import { chatbotRequestKeys } from '../../constants/queryKeys'

vi.mock('../../api/chatbot-request.api', () => ({ chatbotRequestApi: { getCounts: vi.fn() } }))

const auth = vi.hoisted(() => ({ grants: new Set<string>(), tenantId: 'tenant-1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    get currentTenantId() {
      return auth.tenantId
    },
    userCan: (action: string, subject: string) => auth.grants.has(`${action}:${subject}`),
  }),
}))

import { chatbotRequestApi } from '../../api/chatbot-request.api'
import { usePendingCancellationsCount } from '../usePendingCancellationsCount'

const getCounts = vi.mocked(chatbotRequestApi.getCounts)

beforeEach(() => {
  getCounts.mockReset()
  auth.grants = new Set(['read:ChatbotRequest', 'approve:SaleCancellation'])
  getCounts.mockResolvedValue({ ...countsFixture, bySubtype: { CANCELLATION: 3, RESTOCK: 9 } } as never)
})

describe('usePendingCancellationsCount', () => {
  it('reads counts.bySubtype.CANCELLATION from the shared counts query', async () => {
    const { result, client } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(result.count.value).toBe(3)
    expect(client.getQueryData(chatbotRequestKeys.counts('tenant-1'))).toBeDefined()
  })

  // T9 / doc 74 «Diferencias (T2)» #8: bySubtype maps every subtype (0 when none is open).
  it('reads CANCELLATION from the full T2 map of every subtype', async () => {
    getCounts.mockResolvedValue({
      ...countsFixture,
      bySubtype: {
        RESTOCK: 4, EXPIRATION: 0, DELIVERY_ZONE: 1, TRANSFER_RECEIPT: 0, TALK_TO_HUMAN: 2, COMPLAINT: 0,
        UNKNOWN_QUESTION: 5, DISCOUNT: 0, SHIPPING_CHARGE: 0, CANCELLATION: 2,
      },
    } as never)
    const { result } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(result.count.value).toBe(2)
  })

  it('reads 0 when the T2 map says no CANCELLATION is open', async () => {
    getCounts.mockResolvedValue({ ...countsFixture, bySubtype: { RESTOCK: 4, CANCELLATION: 0 } } as never)
    const { result } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(result.count.value).toBe(0)
  })

  it('reads 0 on a backend without bySubtype', async () => {
    getCounts.mockResolvedValue(countsFixture)
    const { result } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(result.count.value).toBe(0)
  })

  it('without approve:SaleCancellation asks nothing and reads 0 (today\'s behavior)', async () => {
    auth.grants = new Set(['read:ChatbotRequest'])
    const { result } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(getCounts).not.toHaveBeenCalled()
    expect(result.count.value).toBe(0)
  })

  it('reads null (error chip) when the counts fail', async () => {
    getCounts.mockRejectedValue(new Error('boom'))
    const { result } = withQuery(() => usePendingCancellationsCount())
    await flushPromises()
    expect(result.count.value).toBeNull()
  })
})
