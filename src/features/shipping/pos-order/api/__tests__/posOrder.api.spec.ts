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

  // Shipping support T3 (S7, handoff 41 §4): presets, exclusive with chargeCents.
  it('adjusts the shipping charge with a preset (no chargeCents)', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { shippingChargeCents: 15000 } })
    await posOrderApi.adjustCharge('s1', { preset: 'PERCENT', value: 50, reason: 'Apoyo del 50 %' })
    expect(http.put).toHaveBeenCalledWith('/sales/s1/shipping-charge', { preset: 'PERCENT', value: 50, reason: 'Apoyo del 50 %' })
    await posOrderApi.adjustCharge('s1', { preset: 'FREE', reason: 'Compensación' })
    expect(http.put).toHaveBeenLastCalledWith('/sales/s1/shipping-charge', { preset: 'FREE', reason: 'Compensación' })
  })

  // Shipping support T3 (handoff 41 §1–§2): every option and the own route carry `support`, read leniently.
  it('reads the support block of each option and of the own route leniently', async () => {
    const support = {
      policyVersion: 1,
      breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: true }, { type: 9 }],
      winningRule: 'PER_PIECE',
      cappedBy: 'COST',
    }
    vi.mocked(http.post).mockResolvedValue({
      data: {
        quoteId: 'shq_1',
        ownRoute: { costCents: 9000, creditCents: 9000, customerChargeCents: 0, support },
        options: [
          { optionId: 'opt_1', costCents: 15000, support },
          { optionId: 'opt_2', costCents: 18000, support: 'broken' },
          { optionId: 'opt_3', costCents: 18000 },
        ],
      },
    })
    const quote = await posOrderApi.quote('s1', {})
    const expected = {
      policyVersion: 1,
      breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: true }],
      winningRule: 'PER_PIECE',
      cappedBy: 'COST',
      freeShippingRemainingCents: null,
    }
    expect(quote.ownRoute?.support).toEqual(expected)
    expect(quote.options[0]!.support).toEqual(expected)
    expect(quote.options[1]!.support).toBeNull()
    expect(quote.options[2]!.support).toBeUndefined()
    expect(quote.options[0]!.costCents).toBe(15000)
  })
})
