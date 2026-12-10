/**
 * T9 / doc 74 «Diferencias (T2)» #10 and #11: the refund `version` goes up with each deductions PATCH
 * and each settlement. After either, the detail and the list refresh, and the next PATCH carries the
 * new version even before the refetch lands (a stale one would earn a VERSION_CONFLICT).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { REFUND_ID, refundDetail, t2PatchResponse } from '../../__tests__/fixtures'
import { refundQueryKeys } from '../refundQueryKeys'
import { withQuery } from './withQuery'

vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: { getRefund: vi.fn(), updateRefundDeductions: vi.fn(), settleRefund: vi.fn() },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', async () => {
  const { computed } = await vi.importActual<typeof import('vue')>('vue')
  return { useSafeTenantId: () => computed(() => 'tenant-1') }
})

import { saleApi } from '@/features/POS/sales/api/sale.api'
import { useRefundDetail } from '../useRefundDetail'
import { useSettleRefund } from '../useSettleRefund'

const getRefund = vi.mocked(saleApi.getRefund)
const patchDeductions = vi.mocked(saleApi.updateRefundDeductions)
const settle = vi.mocked(saleApi.settleRefund)

function setup() {
  const refundId = ref<string | null>(REFUND_ID)
  return withQuery(() => ({
    detail: useRefundDetail({ tenantId: 'tenant-1', refundId, enabled: true, fallback: () => null }),
    settle: useSettleRefund({ retryDelayMs: 0, now: () => new Date('2026-12-11T10:00:00.000Z') }),
  }))
}

const SETTLED = {
  settlementId: '1cd165f0-6aa9-4001-8441-b8648ca54b07',
  refundId: REFUND_ID,
  saleId: '6f1d2c3b-4a5e-4f60-8172-93a4b5c6d7e8',
  amountCents: 10000,
  method: 'bank_transfer' as const,
  reference: 'SPEI 1',
  settledAt: '2026-12-11T10:00:00.000Z',
  settledCents: 50000,
  outstandingCents: 29900,
  status: 'PARTIALLY_SETTLED' as const,
  version: 4,
}

describe('refund version after a PATCH or a settlement', () => {
  beforeEach(() => {
    getRefund.mockReset()
    patchDeductions.mockReset()
    settle.mockReset()
    getRefund.mockResolvedValueOnce(refundDetail() as never)
  })

  it('after a deductions PATCH the detail and the list refresh, and the next PATCH sends the new version', async () => {
    const { result, client } = setup()
    await flushPromises()
    const listKey = refundQueryKeys.list('tenant-1', { status: 'OPEN' })
    client.setQueryData(listKey, { data: [] })
    getRefund.mockReturnValue(new Promise(() => {}) as never)
    patchDeductions.mockResolvedValue(t2PatchResponse() as never)

    expect((await result.detail.saveDeductions({ reason: 'Acuerdo', deductions: [] })).status).toBe('saved')
    expect(client.getQueryState(listKey)?.isInvalidated).toBe(true)
    expect(getRefund).toHaveBeenCalledTimes(2)

    patchDeductions.mockResolvedValue(t2PatchResponse({ version: 5 }) as never)
    await result.detail.saveDeductions({ reason: 'Otro', deductions: [] })
    expect(patchDeductions.mock.calls[1]![1]).toMatchObject({ expectedVersion: 4 })
  })

  it('after a settlement the next PATCH sends the version the settlement answered', async () => {
    const { result } = setup()
    await flushPromises()
    getRefund.mockReturnValue(new Promise(() => {}) as never)
    settle.mockResolvedValue(SETTLED as never)

    const outcome = await result.settle.submit(
      REFUND_ID,
      { amount: '100.00', method: 'bank_transfer', reference: 'SPEI 1', settledAt: null, useCashSession: false },
      { cashSessionId: null },
    )
    expect(outcome.status).toBe('settled')
    patchDeductions.mockResolvedValue(t2PatchResponse({ version: 5 }) as never)
    await result.detail.saveDeductions({ reason: 'Acuerdo', deductions: [] })
    expect(patchDeductions.mock.calls[0]![1]).toMatchObject({ expectedVersion: 4 })
  })
})
