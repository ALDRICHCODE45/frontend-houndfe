// ODD move-sale T4 Part B item 7 (doc 79 §6, §7.2): `saleMoveClosedTillCorrectionMaxDays` — 30 by default,
// `null` = no limit, an integer 0–3650. The PUT sends it only when given (null included); every other
// key and payload stays exactly as before.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { posSettingsApi } from '../posSettings.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => {
  vi.mocked(http.get).mockReset()
  vi.mocked(http.put).mockReset()
})

describe('posSettingsApi · closed-till correction limit', () => {
  it('reads it; 30 when the server omits it; null = no limit', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: null, saleMoveClosedTillCorrectionMaxDays: 7, updatedAt: null } })
    await expect(posSettingsApi.get('t')).resolves.toMatchObject({ saleMoveClosedTillCorrectionMaxDays: 7 })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: null, updatedAt: null } })
    await expect(posSettingsApi.get('t')).resolves.toMatchObject({ saleMoveClosedTillCorrectionMaxDays: 30 })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: null, saleMoveClosedTillCorrectionMaxDays: null, updatedAt: null } })
    await expect(posSettingsApi.get('t')).resolves.toMatchObject({ saleMoveClosedTillCorrectionMaxDays: null })
  })

  it('rejects a drifted value (out of 0–3650 or not an integer)', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: null, saleMoveClosedTillCorrectionMaxDays: 4000, updatedAt: null } })
    await expect(posSettingsApi.get('t')).rejects.toThrow()
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: null, saleMoveClosedTillCorrectionMaxDays: 2.5, updatedAt: null } })
    await expect(posSettingsApi.get('t')).rejects.toThrow()
  })

  it('PUT sends the key only when given, null included', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: 15, updatedAt: null } })
    await posSettingsApi.put('t', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 45 })
    await posSettingsApi.put('t', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: null })
    await posSettingsApi.put('t', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 0 })
    await posSettingsApi.put('t', { manualPriceManagerApprovalPercent: 15 })
    expect(vi.mocked(http.put).mock.calls.map((call) => call[1])).toEqual([
      { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 45 },
      { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: null },
      { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 0 },
      { manualPriceManagerApprovalPercent: 15 },
    ])
  })
})
