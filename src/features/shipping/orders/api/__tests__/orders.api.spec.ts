// T4b: wire calls of the «Pedidos» screen (handoff 36 §2, §4).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http }))

import { ordersApi } from '../orders.api'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ordersApi.list', () => {
  it('GETs /sales with the order filters and forwards the abort signal', async () => {
    const page = { data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }
    http.get.mockResolvedValue({ data: page })
    const signal = new AbortController().signal

    const result = await ordersApi.list({ page: 1, limit: 20, deliveryMethod: 'ANY', shipmentStatus: 'NONE' }, { signal })

    expect(http.get).toHaveBeenCalledWith('/sales', {
      params: { page: 1, limit: 20, deliveryMethod: 'ANY', shipmentStatus: 'NONE' },
      signal,
    })
    expect(result).toBe(page)
  })

  it('sends pickupOverdue as the string "true" only when set', async () => {
    http.get.mockResolvedValue({ data: { data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } } })
    await ordersApi.list({ page: 1, limit: 20, deliveryMethod: 'ANY', pickupOverdue: true })
    expect(http.get.mock.calls[0]![1].params.pickupOverdue).toBe('true')

    await ordersApi.list({ page: 1, limit: 20, deliveryMethod: 'ANY', pickupOverdue: false })
    expect(http.get.mock.calls[1]![1].params).not.toHaveProperty('pickupOverdue')
  })
})

describe('ordersApi.list — stock shortage (handoff 70 §8.3)', () => {
  it('sends hasStockShortage as the string "true" only when set', async () => {
    http.get.mockResolvedValue({ data: { data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } } })
    await ordersApi.list({ page: 1, limit: 20, deliveryMethod: 'ANY', hasStockShortage: true })
    expect(http.get.mock.calls[0]![1].params.hasStockShortage).toBe('true')
    await ordersApi.list({ page: 1, limit: 20, deliveryMethod: 'ANY', hasStockShortage: false })
    expect(http.get.mock.calls[1]![1].params).not.toHaveProperty('hasStockShortage')
  })
})

describe('ordersApi.handover', () => {
  it('POSTs /sales/:id/handover with the Idempotency-Key and the optional payments', async () => {
    const response = { saleId: 's-1', deliveryStatus: 'DELIVERED', totalCents: 1000, paidCents: 1000, debtCents: 0, paymentStatus: 'PAID', paymentIds: [] }
    http.post.mockResolvedValue({ data: response })

    const result = await ordersApi.handover('s-1', { payments: [{ method: 'cash', amountCents: 700 }], cashSessionId: 'cs-1' }, 'key-1')

    expect(http.post).toHaveBeenCalledWith(
      '/sales/s-1/handover',
      { payments: [{ method: 'cash', amountCents: 700 }], cashSessionId: 'cs-1' },
      { headers: { 'Idempotency-Key': 'key-1' } },
    )
    expect(result).toEqual(response)
  })

  it('sends an empty body when nothing is paid', async () => {
    http.post.mockResolvedValue({ data: {} })
    await ordersApi.handover('s-1', {}, 'key-2')
    expect(http.post).toHaveBeenCalledWith('/sales/s-1/handover', {}, { headers: { 'Idempotency-Key': 'key-2' } })
  })
})
