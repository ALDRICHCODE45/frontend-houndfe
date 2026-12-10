import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { apiError, listResponse } from '../../__tests__/fixtures'
import { withQuery } from './withQuery'

vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: { listPendingRefunds: vi.fn(), listRefunds: vi.fn() },
}))

const auth = vi.hoisted(() => ({ canRead: true, tenantId: 'tenant-1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    get currentTenantId() {
      return auth.tenantId
    },
    userCan: (action: string, subject: string) => auth.canRead && action === 'read' && subject === 'SaleRefund',
  }),
}))

import { saleApi } from '@/features/POS/sales/api/sale.api'
import { usePendingRefundsCount } from '../usePendingRefundsCount'

const listPending = vi.mocked(saleApi.listPendingRefunds)
const listRefunds = vi.mocked(saleApi.listRefunds)

describe('usePendingRefundsCount (nav badge)', () => {
  beforeEach(() => {
    listPending.mockReset()
    listRefunds.mockReset()
    auth.canRead = true
    listRefunds.mockResolvedValue(listResponse([], { pagination: { page: 1, limit: 1, total: 0, totalPages: 0 } }) as never)
    listPending.mockResolvedValue({ data: [], pagination: { page: 1, limit: 1, total: 4, totalPages: 4 } })
  })

  it('reads pending + partiallySettled from the counts of the lightest list page (§5.2)', async () => {
    const { result, client } = withQuery(() => usePendingRefundsCount())
    await flushPromises()

    expect(listRefunds).toHaveBeenCalledWith({ page: 1, limit: 1, status: 'OPEN' }, expect.anything())
    expect(listPending).not.toHaveBeenCalled()
    expect(result.count.value).toBe(7)
    // Under the prefix a settlement invalidates, so the badge refetches with the list.
    const prefix = saleQueryKeys.pendingRefundsPrefix('tenant-1')
    const keys = client.getQueryCache().getAll().map((query) => query.queryKey)
    expect(keys.some((key) => prefix.every((part, index) => key[index] === part))).toBe(true)
  })

  it('falls back to pagination.total of /pending before backend T3', async () => {
    listRefunds.mockRejectedValue(apiError(404, {}))
    const { result } = withQuery(() => usePendingRefundsCount())
    await flushPromises()

    expect(listPending).toHaveBeenCalledWith({ page: 1, limit: 1 }, expect.anything())
    expect(result.count.value).toBe(4)
  })

  // F2: a payload the FE cannot read (ZodError) is an error state (null), never a silent 0.
  it('reads null (error) when the list cannot be read, instead of 0', async () => {
    const { ZodError } = await import('zod')
    listRefunds.mockRejectedValue(new ZodError([]))
    const { result } = withQuery(() => usePendingRefundsCount())
    await flushPromises()
    expect(listPending).not.toHaveBeenCalled()
    expect(result.count.value).toBeNull()
  })

  it('does not fire without SaleRefund read and reads 0', async () => {
    auth.canRead = false
    const { result } = withQuery(() => usePendingRefundsCount())
    await flushPromises()

    expect(listRefunds).not.toHaveBeenCalled()
    expect(listPending).not.toHaveBeenCalled()
    expect(result.count.value).toBe(0)
  })
})
