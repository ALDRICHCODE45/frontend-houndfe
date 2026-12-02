import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { posOrderApi } from '../posOrder.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}))

describe('posOrderApi (handoff 35 §2–§5)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sets the fulfillment of a draft', async () => {
    const body = { saleId: 's1', deliveryMethod: 'CARRIER' }
    vi.mocked(http.put).mockResolvedValue({ data: body })
    await expect(posOrderApi.setFulfillment('s1', { method: 'CARRIER' })).resolves.toEqual(body)
    expect(http.put).toHaveBeenCalledWith('/sales/s1/fulfillment', { method: 'CARRIER' })
  })

  it('clears the fulfillment (back to a counter sale)', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: '' })
    await posOrderApi.clearFulfillment('s1')
    expect(http.delete).toHaveBeenCalledWith('/sales/s1/fulfillment')
  })

  it('quotes with the abort signal so a newer quote can cancel it', async () => {
    const controller = new AbortController()
    vi.mocked(http.post).mockResolvedValue({ data: { quoteId: 'shq_1' } })
    await expect(
      posOrderApi.quote('s1', { declaredValueCents: 150000 }, controller.signal),
    ).resolves.toEqual({ quoteId: 'shq_1' })
    expect(http.post).toHaveBeenCalledWith(
      '/sales/s1/shipping-quotes',
      { declaredValueCents: 150000 },
      { signal: controller.signal },
    )
  })

  it('writes the selection with the insurance choice', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { totalCents: 1 } })
    const payload = { quoteId: 'shq_1', optionId: 'opt_1', insurance: { enabled: true, chargeToCustomer: false } }
    await posOrderApi.select('s1', payload)
    expect(http.put).toHaveBeenCalledWith('/sales/s1/shipping-selection', payload)
  })

  it('adjusts the shipping charge with a reason', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { shippingChargeCents: 0 } })
    await posOrderApi.adjustCharge('s1', { chargeCents: 0, reason: 'Cliente frecuente' })
    expect(http.put).toHaveBeenCalledWith('/sales/s1/shipping-charge', { chargeCents: 0, reason: 'Cliente frecuente' })
  })
})
