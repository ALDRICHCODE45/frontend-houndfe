// GET / PUT /tenants/:tenantId/pos-settings (handoff 44 §2).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { posSettingsApi } from '../posSettings.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.mocked(http.get).mockReset() && vi.mocked(http.put).mockReset())

describe('posSettingsApi', () => {
  it('GETs the tenant settings', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: null, updatedAt: null } })
    await expect(posSettingsApi.get('tenant-1')).resolves.toEqual({ manualPriceManagerApprovalPercent: null, updatedAt: null })
    expect(http.get).toHaveBeenCalledWith('/tenants/tenant-1/pos-settings')
  })

  it('PUTs exactly { manualPriceManagerApprovalPercent } (the key is required, null turns it off)', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: 15, updatedAt: '2026-12-05T16:20:11.512Z' } })
    await posSettingsApi.put('tenant-1', { manualPriceManagerApprovalPercent: 15 })
    expect(http.put).toHaveBeenCalledWith('/tenants/tenant-1/pos-settings', { manualPriceManagerApprovalPercent: 15 })

    await posSettingsApi.put('tenant-1', { manualPriceManagerApprovalPercent: null, updatedAt: 'x' } as never)
    expect(vi.mocked(http.put).mock.calls[1]).toEqual(['/tenants/tenant-1/pos-settings', { manualPriceManagerApprovalPercent: null }])
  })

  it('rejects a response with a drifted percent', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: '15', updatedAt: null } })
    await expect(posSettingsApi.get('tenant-1')).rejects.toThrow(/expected number/i)
  })
})
