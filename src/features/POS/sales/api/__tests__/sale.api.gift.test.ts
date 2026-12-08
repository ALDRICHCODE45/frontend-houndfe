/** zero-price-lines T3 (handoff 67 S4): «Regalar» and «Quitar regalo» on a draft line. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saleApi } from '../sale.api'
import { http } from '@/core/shared/api/http'
import type { Sale } from '../../interfaces/sale.types'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const draft: Sale = {
  id: 'sale-1',
  userId: 'user-1',
  status: 'DRAFT',
  items: [],
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
}

describe('saleApi — gift a line', () => {
  beforeEach(() => vi.clearAllMocks())

  it('giftItem POSTs the approval (and the optional reason) and returns the draft', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: draft })
    const body = { approval: { approverUserId: 'mgr-1', pin: '2468' }, reason: 'Cliente frecuente' }

    const result = await saleApi.giftItem('sale-1', 'item-1', body)

    expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/gift', body)
    expect(result).toEqual(draft)
  })

  it('removeGift DELETEs the gift (no PIN) and returns the draft', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: draft })

    const result = await saleApi.removeGift('sale-1', 'item-1')

    expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/gift')
    expect(result).toEqual(draft)
  })
})
