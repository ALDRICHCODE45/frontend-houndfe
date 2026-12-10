import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { apiError, legacyRow, listResponse, newRefund } from '../../__tests__/fixtures'
import { withQuery } from './withQuery'

vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: { listRefunds: vi.fn(), listPendingRefunds: vi.fn(), listConfirmed: vi.fn() },
}))

import { saleApi } from '@/features/POS/sales/api/sale.api'
import { useRefundsList, type RefundsListFilters } from '../useRefundsList'

const listRefunds = vi.mocked(saleApi.listRefunds)
const listPending = vi.mocked(saleApi.listPendingRefunds)
const listConfirmed = vi.mocked(saleApi.listConfirmed)

function setup(initial: Partial<RefundsListFilters> = {}) {
  const filters = ref<RefundsListFilters>({ tab: 'OPEN', destination: null, canceledVia: null, ...initial })
  const search = ref('')
  const page = ref(1)
  const { result, client } = withQuery(() =>
    useRefundsList({
      tenantId: 'tenant-1',
      enabled: true,
      filters,
      search,
      page,
      limit: 20,
      debounceMs: 0,
    }),
  )
  return { result, client, filters, search, page }
}

describe('useRefundsList (GET /sales/refunds, §5.2)', () => {
  beforeEach(() => {
    listRefunds.mockReset()
    listPending.mockReset()
    listConfirmed.mockReset()
    listRefunds.mockResolvedValue(listResponse() as never)
  })

  it('asks for the open tab with page and limit, and reads the branch counts', async () => {
    const { result } = setup()
    await flushPromises()

    expect(listRefunds).toHaveBeenCalledWith({ page: 1, limit: 20, status: 'OPEN' }, expect.anything())
    expect(result.mode.value).toBe('full')
    expect(result.openCount.value).toBe(7)
    expect(result.rows.value[0]).toMatchObject({ folioLabel: 'A-2612-000031', customerLabel: 'Juan Pérez' })
  })

  // L3: counts.settled feeds the «Pagados» tab; absent (older backend) it is unknown, never 0.
  it('reads counts.settled, and null without it', async () => {
    listRefunds.mockResolvedValue(listResponse(undefined, { counts: { pending: 5, partiallySettled: 2, settled: 31 } }) as never)
    const { result } = setup()
    await flushPromises()
    expect(result.settledCount.value).toBe(31)

    listRefunds.mockResolvedValue(listResponse() as never)
    const second = setup({ tab: 'SETTLED' })
    await flushPromises()
    expect(second.result.settledCount.value).toBeNull()
  })

  it('sends the tab, the destination and channel filters and the server search q', async () => {
    const { filters, search } = setup()
    await flushPromises()
    filters.value = { tab: 'SETTLED', destination: 'STORE_CREDIT', canceledVia: 'BOT' }
    search.value = '  Juan '
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    expect(listRefunds).toHaveBeenLastCalledWith(
      { page: 1, limit: 20, status: 'SETTLED', destination: 'STORE_CREDIT', canceledVia: 'BOT', q: 'Juan' },
      expect.anything(),
    )
  })

  it('keys the list under the pending-refunds prefix, so a settlement refreshes it', async () => {
    const { client } = setup()
    await flushPromises()
    const keys = client.getQueryCache().getAll().map((query) => query.queryKey)
    const prefix = saleQueryKeys.pendingRefundsPrefix('tenant-1')
    expect(keys.some((key) => prefix.every((part, index) => key[index] === part))).toBe(true)
  })

  it('falls back to /sales/refunds/pending before backend T3 (§12) and searches the loaded page', async () => {
    listRefunds.mockRejectedValue(apiError(404, { statusCode: 404, error: 'Not Found' }))
    listPending.mockResolvedValue({
      data: [newRefund(), newRefund({ id: 'r2', sale: { id: 's2', folio: 'A-2', deliveryMethod: null }, customer: { id: 'c', name: 'Ana', phone: null } })],
      pagination: { page: 1, limit: 20, total: 9, totalPages: 1 },
    } as never)
    const { result, search } = setup()
    await flushPromises()

    expect(listPending).toHaveBeenCalledWith({ page: 1, limit: 20 }, expect.anything())
    expect(result.mode.value).toBe('legacy')
    expect(result.openCount.value).toBe(9)
    search.value = 'ana'
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()
    expect(result.rows.value.map((row) => row.id)).toEqual(['r2'])
  })

  it('joins the folio of a pre-T1 row from the cancelled sales', async () => {
    listRefunds.mockRejectedValue(apiError(404, {}))
    listPending.mockResolvedValue({
      data: [legacyRow()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    } as never)
    listConfirmed.mockResolvedValue({
      data: [{ id: '291e8f35-0c17-46df-8c87-6ad6cbfdcd46', folio: 'A-1', customer: { name: 'María' } }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    } as never)
    const { result } = setup()
    await flushPromises()
    expect(result.rows.value[0]).toMatchObject({ folioLabel: 'A-1', customerLabel: 'María' })
  })

  // T10 / T3 #5: an unknown filter value answers a validation 400; it is an error, never /pending.
  it('a 400 from GET /sales/refunds is an error and never switches to the /pending fallback', async () => {
    listRefunds.mockRejectedValue(apiError(400, { statusCode: 400, error: 'Bad Request', message: 'q must be shorter than or equal to 100 characters' }))
    const { result } = setup()
    await flushPromises()
    expect(listPending).not.toHaveBeenCalled()
    expect(result.mode.value).toBe('full')
    expect(result.isError.value).toBe(true)
  })

  it('shows the error state for any other failure', async () => {
    listRefunds.mockRejectedValue(apiError(500, {}))
    const { result } = setup()
    await flushPromises()
    expect(listPending).not.toHaveBeenCalled()
    expect(result.isError.value).toBe(true)
  })
})
