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
    await expect(posSettingsApi.get('tenant-1')).resolves.toEqual({
      manualPriceManagerApprovalPercent: null,
      stockDeductionMode: 'AT_SALE',
      reservedStockPolicy: 'BLOCK',
      defaultCreditDays: 15,
      defaultCreditLimitCents: null,
      creditOverLimitPolicy: 'WARN',
      creditOverduePolicy: 'OFF',
      creditRemindersEnabled: false,
      creditReminderOffsetsDays: [-3, 0, 7],
      updatedAt: null,
    })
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

  // reserved-stock T1 (handoff 70 §2): stock deduction mode and reserved stock policy.
  it('reads stockDeductionMode and reservedStockPolicy', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: { manualPriceManagerApprovalPercent: null, stockDeductionMode: 'AT_DELIVERY', reservedStockPolicy: 'ALLOW_WITH_PIN', updatedAt: null },
    })
    await expect(posSettingsApi.get('tenant-1')).resolves.toMatchObject({
      stockDeductionMode: 'AT_DELIVERY',
      reservedStockPolicy: 'ALLOW_WITH_PIN',
    })
  })

  it('defaults to AT_SALE / BLOCK when the response omits them', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: 15, updatedAt: null } })
    await expect(posSettingsApi.get('tenant-1')).resolves.toEqual({
      manualPriceManagerApprovalPercent: 15,
      stockDeductionMode: 'AT_SALE',
      reservedStockPolicy: 'BLOCK',
      defaultCreditDays: 15,
      defaultCreditLimitCents: null,
      creditOverLimitPolicy: 'WARN',
      creditOverduePolicy: 'OFF',
      creditRemindersEnabled: false,
      creditReminderOffsetsDays: [-3, 0, 7],
      updatedAt: null,
    })
  })

  it('rejects an unknown stock mode', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: null, stockDeductionMode: 'LATER', updatedAt: null } })
    await expect(posSettingsApi.get('tenant-1')).rejects.toThrow()
  })

  it('PUTs the two stock fields only when given (allow-list, the threshold stays required)', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: 15, updatedAt: null } })
    await posSettingsApi.put('tenant-1', {
      manualPriceManagerApprovalPercent: 15,
      stockDeductionMode: 'AT_DELIVERY',
      reservedStockPolicy: 'ALLOW_WITH_PIN',
      extra: 'x',
    } as never)
    expect(http.put).toHaveBeenCalledWith('/tenants/tenant-1/pos-settings', {
      manualPriceManagerApprovalPercent: 15,
      stockDeductionMode: 'AT_DELIVERY',
      reservedStockPolicy: 'ALLOW_WITH_PIN',
    })
  })

  // customer-credit T1 (handoff 72 §2): the six branch credit fields.
  it('reads the credit fields as the server sends them', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        manualPriceManagerApprovalPercent: null,
        defaultCreditDays: 30,
        defaultCreditLimitCents: 500000,
        creditOverLimitPolicy: 'ALLOW_WITH_PIN',
        creditOverduePolicy: 'BLOCK',
        creditRemindersEnabled: true,
        creditReminderOffsetsDays: [0],
        updatedAt: null,
      },
    })
    await expect(posSettingsApi.get('tenant-1')).resolves.toMatchObject({
      defaultCreditDays: 30,
      defaultCreditLimitCents: 500000,
      creditOverLimitPolicy: 'ALLOW_WITH_PIN',
      creditOverduePolicy: 'BLOCK',
      creditRemindersEnabled: true,
      creditReminderOffsetsDays: [0],
    })
  })

  it('rejects an unknown credit policy', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: { manualPriceManagerApprovalPercent: null, creditOverLimitPolicy: 'MAYBE', updatedAt: null },
    })
    await expect(posSettingsApi.get('tenant-1')).rejects.toThrow()
  })

  it('PUTs the credit fields when given; a null limit is sent (no limit), a null policy never', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { manualPriceManagerApprovalPercent: 15, updatedAt: null } })
    await posSettingsApi.put('tenant-1', {
      manualPriceManagerApprovalPercent: 15,
      defaultCreditDays: 20,
      defaultCreditLimitCents: null,
      creditOverLimitPolicy: 'BLOCK',
      creditOverduePolicy: 'WARN',
      creditRemindersEnabled: true,
      creditReminderOffsetsDays: [-3, 0],
    })
    expect(http.put).toHaveBeenLastCalledWith('/tenants/tenant-1/pos-settings', {
      manualPriceManagerApprovalPercent: 15,
      defaultCreditDays: 20,
      defaultCreditLimitCents: null,
      creditOverLimitPolicy: 'BLOCK',
      creditOverduePolicy: 'WARN',
      creditRemindersEnabled: true,
      creditReminderOffsetsDays: [-3, 0],
    })

    await posSettingsApi.put('tenant-1', {
      manualPriceManagerApprovalPercent: 15,
      creditOverLimitPolicy: null,
      creditOverduePolicy: null,
      reservedStockPolicy: null,
      stockDeductionMode: null,
      defaultCreditDays: null,
      creditRemindersEnabled: null,
      creditReminderOffsetsDays: null,
    } as never)
    expect(http.put).toHaveBeenLastCalledWith('/tenants/tenant-1/pos-settings', { manualPriceManagerApprovalPercent: 15 })
  })
})
