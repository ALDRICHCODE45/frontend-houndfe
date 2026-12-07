// ODD owner-decisions-permissions T4 — handoff 63 §3: the driver cash custody endpoints.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { driverCashApi } from '../driver-cash.api'

vi.mock('@/core/shared/api/http')

beforeEach(() => vi.clearAllMocks())

describe('driverCashApi (handoff 63 §3)', () => {
  it('GET /driver-cash/me', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { pendingCents: 0 } })
    await expect(driverCashApi.getMine()).resolves.toEqual({ pendingCents: 0 })
    expect(http.get).toHaveBeenCalledWith('/driver-cash/me')
  })

  it('POST /driver-cash/handovers with the Idempotency-Key header and only declaredCents + notes', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'h1' } })
    await driverCashApi.createHandover(
      { declaredCents: 34500, notes: 'Faltó cambio', driverUserId: 'x' } as never,
      'attempt-1',
    )
    expect(http.post).toHaveBeenCalledWith(
      '/driver-cash/handovers',
      { declaredCents: 34500, notes: 'Faltó cambio' },
      { headers: { 'Idempotency-Key': 'attempt-1' } },
    )
  })

  it('never sends blank notes on a handover', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'h1' } })
    await driverCashApi.createHandover({ declaredCents: 0, notes: '   ' }, 'attempt-2')
    expect(http.post).toHaveBeenCalledWith(
      '/driver-cash/handovers',
      { declaredCents: 0 },
      { headers: { 'Idempotency-Key': 'attempt-2' } },
    )
  })

  it('GET /driver-cash/handovers?status=… and unwraps items', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [{ id: 'h1' }] } })
    await expect(driverCashApi.listHandovers('PENDING')).resolves.toEqual([{ id: 'h1' }])
    expect(http.get).toHaveBeenCalledWith('/driver-cash/handovers', { params: { status: 'PENDING' } })
  })

  it('POST /driver-cash/handovers/:id/receive with the Idempotency-Key and the whitelisted body', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'h1', status: 'RECEIVED' } })
    await driverCashApi.receiveHandover(
      'h1',
      { cashSessionId: 's1', receivedCents: 34500, notes: 'Conté 345', extra: true } as never,
      'attempt-3',
    )
    expect(http.post).toHaveBeenCalledWith(
      '/driver-cash/handovers/h1/receive',
      { cashSessionId: 's1', receivedCents: 34500, notes: 'Conté 345' },
      { headers: { 'Idempotency-Key': 'attempt-3' } },
    )
  })

  it('encodes the handover id in the receive URL', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await driverCashApi.receiveHandover('a/b', { cashSessionId: 's1', receivedCents: 1 }, 'attempt-4')
    expect(vi.mocked(http.post).mock.calls[0]![0]).toBe('/driver-cash/handovers/a%2Fb/receive')
  })

  it('GET /driver-cash/custody', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { totalPendingCents: 0, items: [] } })
    await expect(driverCashApi.getCustody()).resolves.toEqual({ totalPendingCents: 0, items: [] })
    expect(http.get).toHaveBeenCalledWith('/driver-cash/custody')
  })
})
