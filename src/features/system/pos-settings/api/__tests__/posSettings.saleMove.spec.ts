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

  // The selling flow (useReservedStockPolicy) parses this same response: a drifted value of this one
  // key must never break the read of the other settings (verify T4 L3). It reads as the server
  // default (30); the backend enforces 0–3650 on save.
  it('a drifted value (out of 0–3650 or not an integer) reads as 30 and never breaks the other settings', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 4000, updatedAt: null } })
    await expect(posSettingsApi.get('t')).resolves.toMatchObject({ manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 30 })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 2.5, updatedAt: null } })
    await expect(posSettingsApi.get('t')).resolves.toMatchObject({ manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 30 })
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
