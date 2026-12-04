// GET / PUT /pos-settings/approval-pin (handoff 44 §3): the caller's own approval PIN.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { approvalPinApi } from '../approval-pin.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => {
  vi.mocked(http.get).mockReset()
  vi.mocked(http.put).mockReset()
})

describe('approvalPinApi', () => {
  it('GETs the status { hasPin, lockedUntil, pinSetAt }', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { hasPin: true, lockedUntil: null, pinSetAt: '2026-12-05T16:25:00.000Z' } })
    await expect(approvalPinApi.getStatus()).resolves.toEqual({
      hasPin: true,
      lockedUntil: null,
      pinSetAt: '2026-12-05T16:25:00.000Z',
    })
    expect(http.get).toHaveBeenCalledWith('/pos-settings/approval-pin')
  })

  it('PUTs exactly { currentPassword, pin } with the PIN as a string', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { hasPin: true, lockedUntil: null, pinSetAt: '2026-12-06T10:00:00.000Z' } })
    await approvalPinApi.setPin({ currentPassword: 'secreta', pin: '0042', extra: 'x' } as never)
    expect(http.put).toHaveBeenCalledWith('/pos-settings/approval-pin', { currentPassword: 'secreta', pin: '0042' })
  })
})
