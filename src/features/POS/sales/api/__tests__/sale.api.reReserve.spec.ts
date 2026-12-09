// reserved-stock T2 (handoff 70 §8.5): POST /sales/:id/stock/re-reserve, no body.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { saleApi } from '../sale.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

describe('saleApi.reReserveStock', () => {
  beforeEach(() => vi.clearAllMocks())

  it('POSTs /sales/:id/stock/re-reserve without a body and answers the result', async () => {
    const result = { saleId: 'sale-1', hasStockShortage: false, reReserved: [{ productId: 'p1', variantId: null, quantity: 2 }] }
    vi.mocked(http.post).mockResolvedValue({ data: result })
    await expect(saleApi.reReserveStock('sale-1')).resolves.toEqual(result)
    expect(http.post).toHaveBeenCalledWith('/sales/sale-1/stock/re-reserve')
  })
})
