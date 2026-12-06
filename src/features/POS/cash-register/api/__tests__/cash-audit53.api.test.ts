/**
 * Handoff 53 (CAJA-14) — `GET /cash-handovers/received`: the handovers the
 * logged-in user already received. Recipient-scoped by the JWT; only
 * page/limit/kind/from/to travel.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cashApi } from '../cash.api'
import { http } from '@/core/shared/api/http'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const PAGE = {
  items: [
    {
      id: 'h-1',
      sessionId: 's-1',
      kind: 'WITHDRAWAL',
      declaredCents: 66350,
      receivedCents: 66350,
      differenceCents: 0,
      senderUserId: 'u-1',
      senderDisplayName: 'Audit Cajero',
      sourceRegisterId: 'r-1',
      sourceRegisterName: 'Audit Caja A',
      declaredAt: '2026-12-05T20:00:00.000Z',
      receivedAt: '2026-12-05T20:05:00.000Z',
      notes: null,
      receiptNotes: null,
    },
  ],
  page: 1,
  limit: 25,
  total: 1,
}

beforeEach(() => {
  vi.mocked(http.get).mockReset()
})

describe('cashApi.listReceivedHandovers (CAJA-14)', () => {
  it('GETs /cash-handovers/received with only the documented filters and returns the page untouched', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PAGE })
    const leaked = {
      page: 2,
      limit: 10,
      kind: 'FLOAT',
      from: '2026-12-05T06:00:00.000Z',
      to: '2026-12-06T06:00:00.000Z',
      receiverUserId: 'leak',
      tenantId: 'leak',
    } as never

    const result = await cashApi.listReceivedHandovers(leaked)

    expect(http.get).toHaveBeenCalledWith('/cash-handovers/received', {
      params: {
        page: 2,
        limit: 10,
        kind: 'FLOAT',
        from: '2026-12-05T06:00:00.000Z',
        to: '2026-12-06T06:00:00.000Z',
      },
    })
    expect(result).toEqual(PAGE)
  })

  it('sends no query keys when no filter is given', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PAGE })

    await cashApi.listReceivedHandovers()

    expect(http.get).toHaveBeenCalledWith('/cash-handovers/received', { params: {} })
  })
})
