// bot-cancellations-refunds T6 (handoff 74 §7, §8.1–§8.3): the store-credit balance on customer reads
// and the movements, adjustment and payout requests (bodies and Idempotency-Key).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
const httpPost = vi.fn()
beforeEach(() => vi.clearAllMocks())

vi.mock('@/core/shared/api/http', () => ({
  http: {
    get: (...args: unknown[]) => httpGet(...args),
    post: (...args: unknown[]) => httpPost(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

const { customerApi } = await import('../customer.api')
const { customerStoreCreditApi } = await import('../customer-store-credit.api')

const detail = (over: Record<string, unknown> = {}) => ({
  id: 'c-1',
  firstName: 'Ana',
  lastName: 'López',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
})

const MOVEMENT = {
  id: 'm-1',
  kind: 'REFUND_CREDIT',
  amountCents: 79900,
  balanceAfterCents: 92400,
  reason: 'Reembolso de A-2612-000031',
  sale: { id: 's-1', folio: 'A-2612-000031' },
  refundId: 'r-1',
  byUser: null,
  at: '2026-12-10T18:02:11.000Z',
}

describe('storeCreditBalanceCents on customer reads (§7)', () => {
  it('GET /customers/:id carries the balance', async () => {
    httpGet.mockResolvedValue({ data: detail({ storeCreditBalanceCents: 12500 }) })
    expect((await customerApi.getById('c-1')).storeCreditBalanceCents).toBe(12500)
  })

  it('absent or malformed reads 0', async () => {
    httpGet.mockResolvedValueOnce({ data: detail() })
    expect((await customerApi.getById('c-1')).storeCreditBalanceCents).toBe(0)
    httpGet.mockResolvedValueOnce({ data: detail({ storeCreditBalanceCents: -5 }) })
    expect((await customerApi.getById('c-1')).storeCreditBalanceCents).toBe(0)
  })

  it('each GET /customers/listing row carries it (0 when absent)', async () => {
    httpGet.mockResolvedValue({
      data: {
        data: [
          { ...detail({ id: 'a', storeCreditBalanceCents: 900 }), primaryAddress: null },
          { ...detail({ id: 'b' }), primaryAddress: null },
        ],
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      },
    })
    const page = await customerApi.listCustomersListing({ page: 1, limit: 20 } as never)
    expect(page.data.map((row) => row.storeCreditBalanceCents)).toEqual([900, 0])
  })
})

describe('GET /customers/:id/store-credit/movements (§8.1)', () => {
  it('sends the cursor and limit, and maps the page', async () => {
    httpGet.mockResolvedValue({ data: { items: [MOVEMENT], nextCursor: 'abc' } })
    const page = await customerStoreCreditApi.getMovements('c 1', { cursor: 'xyz', limit: 20 })
    expect(httpGet).toHaveBeenCalledWith('/customers/c%201/store-credit/movements', {
      params: { cursor: 'xyz', limit: 20 },
    })
    expect(page).toEqual({ items: [MOVEMENT], nextCursor: 'abc' })
  })

  it('omits an absent cursor and drops malformed rows', async () => {
    httpGet.mockResolvedValue({ data: { items: [MOVEMENT, { id: 'bad' }], nextCursor: undefined } })
    const page = await customerStoreCreditApi.getMovements('c-1', { limit: 20 })
    expect(httpGet).toHaveBeenCalledWith('/customers/c-1/store-credit/movements', { params: { limit: 20 } })
    expect(page).toEqual({ items: [MOVEMENT], nextCursor: null })
  })
})

describe('POST /customers/:id/store-credit/adjustments (§8.2)', () => {
  it('sends the signed amount and the reason with the Idempotency-Key', async () => {
    httpPost.mockResolvedValue({ data: { balanceCents: 87400, movement: { ...MOVEMENT, kind: 'MANUAL_SUBTRACT', amountCents: -5000 } } })
    const result = await customerStoreCreditApi.adjust('c-1', { amountCents: -5000, reason: 'Corrección' }, 'key-1')
    expect(httpPost).toHaveBeenCalledWith(
      '/customers/c-1/store-credit/adjustments',
      { amountCents: -5000, reason: 'Corrección' },
      { headers: { 'Idempotency-Key': 'key-1' } },
    )
    expect(result.balanceCents).toBe(87400)
  })
})

describe('POST /customers/:id/store-credit/payouts (§8.3)', () => {
  it('sends amount, reason and the BANK_TRANSFER destination with the Idempotency-Key; returns the refund id', async () => {
    httpPost.mockResolvedValue({
      data: { balanceCents: 37400, movement: { ...MOVEMENT, kind: 'PAYOUT', amountCents: -50000 }, refund: { id: 'r-9', origin: 'STORE_CREDIT_PAYOUT' } },
    })
    const body = {
      amountCents: 50000,
      reason: 'El cliente pidió su dinero',
      destination: { type: 'BANK_TRANSFER' as const, clabe: '012180001234567899', holderName: 'Juan Pérez López' },
    }
    const result = await customerStoreCreditApi.payout('c-1', body, 'key-2')
    expect(httpPost).toHaveBeenCalledWith('/customers/c-1/store-credit/payouts', body, {
      headers: { 'Idempotency-Key': 'key-2' },
    })
    expect(result).toEqual({ balanceCents: 37400, refundId: 'r-9' })
  })
})
