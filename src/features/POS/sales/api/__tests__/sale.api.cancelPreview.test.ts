// bot-cancellations-refunds T5 (handoff 74 §3, §3.2, Log L2/L3): the cancel preview and the new
// optional fields of `POST /sales/:id/cancel` (deductions[], removedDeductions[], refundDestination).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saleApi } from '../sale.api'
import { http } from '@/core/shared/api/http'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const PREVIEW = {
  cancellable: true,
  cancelBlockReason: null,
  paidCents: 89800,
  expectedDeductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
  expectedNetCents: 79900,
  policy: { type: 'SHIPPING', percent: null },
}

const CANCELLED = { saleId: 'sale-1', status: 'CANCELED', refundedCents: 89800, restockedItems: [], canceledAt: '2026-12-10T18:00:00.000Z' }

describe('saleApi.getCancelPreview (§3.2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('GETs /sales/:id/cancel-preview and returns the preview', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PREVIEW })
    const preview = await saleApi.getCancelPreview('sale-1')
    expect(http.get).toHaveBeenCalledWith('/sales/sale-1/cancel-preview')
    expect(preview).toEqual(PREVIEW)
  })

  it('keeps only SHIPPING / PERCENT expected deductions with valid cents', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        ...PREVIEW,
        expectedDeductions: [
          { kind: 'PERCENT', amountCents: 4490, percent: 5 },
          { kind: 'MANUAL', amountCents: 100 },
          { kind: 'SHIPPING', amountCents: -1 },
        ],
      },
    })
    const preview = await saleApi.getCancelPreview('sale-1')
    expect(preview.expectedDeductions).toEqual([{ kind: 'PERCENT', amountCents: 4490, percent: 5 }])
  })

  it('rejects a payload without the contract fields (the dialog falls back)', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { foo: 1 } })
    await expect(saleApi.getCancelPreview('sale-1')).rejects.toThrow()
  })
})

describe('saleApi.cancelSale — refund fields (§3, §3.2, L3)', () => {
  beforeEach(() => vi.clearAllMocks())

  // T9 / doc 74 «Diferencias (T2)» #2: SHIPPING and PERCENT amounts are always the server's (a sent
  // amount is ignored), so none goes; MANUAL carries its amount and an optional note (≤ 200).
  it('sends deductions[] rebuilt: SHIPPING bare, PERCENT with percent, MANUAL with amount and note; reason only when given', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: CANCELLED })
    await saleApi.cancelSale('sale-1', {
      reason: 'CUSTOMER_REQUEST',
      deductions: [
        { kind: 'SHIPPING', amountCents: 9900 } as never,
        { kind: 'PERCENT', amountCents: 4490, percent: 5, reason: ' Se acordó 5 % ' } as never,
        { kind: 'MANUAL', amountCents: 2000, note: ' Bolsa abierta ', reason: 'Bolsa de regalo abierta', extra: 1 } as never,
      ],
    })
    expect(vi.mocked(http.post).mock.calls[0]).toEqual([
      '/sales/sale-1/cancel',
      {
        reason: 'CUSTOMER_REQUEST',
        deductions: [
          { kind: 'SHIPPING' },
          { kind: 'PERCENT', percent: 5, reason: 'Se acordó 5 %' },
          { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
        ],
      },
    ])
  })

  it('sends removedDeductions[] {kind, reason} and an empty deductions list', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: CANCELLED })
    await saleApi.cancelSale('sale-1', {
      reason: 'OTHER',
      deductions: [],
      removedDeductions: [{ kind: 'SHIPPING', reason: ' Recogió en tienda ' }],
    })
    expect(vi.mocked(http.post).mock.calls[0]?.[1]).toEqual({
      reason: 'OTHER',
      deductions: [],
      removedDeductions: [{ kind: 'SHIPPING', reason: 'Recogió en tienda' }],
    })
  })

  it('sends a BANK_TRANSFER destination with the 18 digits and the trimmed holder', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: CANCELLED })
    await saleApi.cancelSale('sale-1', {
      reason: 'OTHER',
      refundDestination: { type: 'BANK_TRANSFER', clabe: '0021 8070 0123 4567 88', holderName: '  Juan Pérez López ' },
    })
    expect(vi.mocked(http.post).mock.calls[0]?.[1]).toEqual({
      reason: 'OTHER',
      refundDestination: { type: 'BANK_TRANSFER', clabe: '002180700123456788', holderName: 'Juan Pérez López' },
    })
  })

  it('sends a bare STORE_CREDIT destination, and nothing without one', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: CANCELLED })
    await saleApi.cancelSale('sale-1', { reason: 'OTHER', refundDestination: { type: 'STORE_CREDIT', holderName: 'x' } as never })
    await saleApi.cancelSale('sale-1', { reason: 'OTHER', refundDestination: null })
    expect(vi.mocked(http.post).mock.calls.map((call) => call[1])).toEqual([
      { reason: 'OTHER', refundDestination: { type: 'STORE_CREDIT' } },
      { reason: 'OTHER' },
    ])
  })
})
