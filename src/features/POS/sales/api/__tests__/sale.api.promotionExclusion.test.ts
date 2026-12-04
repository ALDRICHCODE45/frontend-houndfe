// ODD pos-sale-ux-redesign T4i (handoff 44 §6.2–§6.3) + T4h2 (§4.1): removal body, restore route
// and the quantity PATCH with approval.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { saleApi } from '../sale.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const sale = { id: 'sale-1', userId: 'u-1', status: 'DRAFT', items: [] }

describe('saleApi — promotion exclusion', () => {
  beforeEach(() => vi.clearAllMocks())

  it('vetoAutoPromotion with a reason sends DELETE …/promotions/:id with body { reason }', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: sale })
    await saleApi.vetoAutoPromotion('sale-1', 'promo-1', 'Cliente no aplica')
    expect(http.delete).toHaveBeenCalledTimes(1)
    expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/promotions/promo-1', {
      data: { reason: 'Cliente no aplica' },
    })
  })

  it('vetoAutoPromotion without a reason keeps the bodiless call (manual opt-out)', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: sale })
    await saleApi.vetoAutoPromotion('sale-1', 'promo-1')
    expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/promotions/promo-1')
  })

  it('restorePromotion POSTs …/promotions/:id/restore once', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: sale })
    const result = await saleApi.restorePromotion('sale-1', 'promo-1')
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/promotions/promo-1/restore', {})
    expect(result).toEqual(sale)
  })

  it('updateItemQty sends the quantity body with reason and approval as given', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: sale })
    const body = { quantity: 1, reason: 'Precio pactado', approval: { approverUserId: 'mgr-1', pin: '4821' } }
    await saleApi.updateItemQty('sale-1', 'item-1', body)
    expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1', body)
  })
})
