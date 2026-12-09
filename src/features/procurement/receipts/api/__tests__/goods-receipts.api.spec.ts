import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { goodsReceiptsApi, receivingSettingsApi } from '../goods-receipts.api'
import { purchaseOrdersApi } from '@/features/procurement/purchase-orders/api/purchase-orders.api'
import type { CreateReceiptInput } from '../../interfaces/goods-receipt.types'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
beforeEach(() => vi.resetAllMocks())
const signal = new AbortController().signal
const headers = { 'Idempotency-Key': 'key-1' }

const fromOrder: CreateReceiptInput = {
  orderId: 'order-1', supplierId: 'supplier-1', supplierInvoiceNumber: 'FAC-1234', receivedAt: '2026-12-09T16:00:00.000Z',
  note: 'Llegó en la mañana', costPolicy: 'WEIGHTED_AVERAGE', payment: { status: 'OWED', dueDate: '2026-12-24' },
  lines: [
    { orderLineId: 'line-1', productId: 'p-1', variantId: null, quantity: 6, unitCost: { amount: '125.50', taxBasis: 'EXCLUDES_TAX' },
      costPolicy: 'LAST_COST', overReceiptNote: 'llegaron 2 de más',
      lots: [{ lotNumber: 'L-2026-11', expirationDate: '2027-06-30', manufactureDate: '2026-11-01', quantity: 4 }, { lotNumber: 'L-2026-12', expirationDate: '2027-08-31', quantity: 2 }] },
    { orderLineId: null, productId: 'p-2', variantId: 'v-2', quantity: 1, unitCost: { amount: '10', taxBasis: 'INCLUDES_TAX' } },
  ],
}

describe('goods receipt adapter (handoff 69 §3)', () => {
  it('creates a receipt against an order with the contract body and the attempt key', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'r-1' } })
    const injected = { ...fromOrder, extra: 'never sent', lines: fromOrder.lines.map(line => ({ ...line, name: 'view state' })) }
    expect(await goodsReceiptsApi.create(injected as CreateReceiptInput, 'key-1', signal)).toEqual({ id: 'r-1' })
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/procurement/goods-receipts', fromOrder, { headers, signal })
  })
  it('creates a direct purchase with orderId null and omits every absent optional field', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'r-2' } })
    const direct: CreateReceiptInput = {
      orderId: null, supplierId: 'varios', receivedAt: '2026-12-09T16:00:00.000Z', payment: { status: 'PAID' },
      lines: [{ orderLineId: null, productId: 'p-1', variantId: null, quantity: 3, unitCost: { amount: '20.00', taxBasis: 'EXCLUDES_TAX' } }],
    }
    await goodsReceiptsApi.create(direct, 'key-1', signal)
    const body = vi.mocked(http.post).mock.calls[0]![1] as Record<string, unknown>
    expect(body).toEqual(direct)
    expect(Object.keys(body)).toEqual(['orderId', 'supplierId', 'receivedAt', 'payment', 'lines'])
    expect(Object.keys((body.lines as object[])[0]!)).toEqual(['orderLineId', 'productId', 'variantId', 'quantity', 'unitCost'])
  })
  it('reverses with expectedVersion and reason', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'r/1', status: 'REVERSED', costReverted: false } })
    await goodsReceiptsApi.reverse('r/1', { expectedVersion: 3, reason: 'Factura equivocada', ...{ junk: 1 } } as never, 'key-1', signal)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/procurement/goods-receipts/r%2F1/reverse', { expectedVersion: 3, reason: 'Factura equivocada' }, { headers, signal })
  })
  it('changes the payment with PATCH, sending the due date only for OWED', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: {} })
    await goodsReceiptsApi.updatePayment('r-1', { expectedVersion: 3, status: 'OWED', dueDate: '2026-12-24' }, 'key-1', signal)
    expect(http.patch).toHaveBeenLastCalledWith('/procurement/goods-receipts/r-1/payment', { expectedVersion: 3, status: 'OWED', dueDate: '2026-12-24' }, { headers, signal })
    await goodsReceiptsApi.updatePayment('r-1', { expectedVersion: 4, status: 'PAID', dueDate: '2026-12-24' }, 'key-1', signal)
    expect(http.patch).toHaveBeenLastCalledWith('/procurement/goods-receipts/r-1/payment', { expectedVersion: 4, status: 'PAID' }, { headers, signal })
    // L2.7: null clears the due date, an omitted one keeps it.
    await goodsReceiptsApi.updatePayment('r-1', { expectedVersion: 5, status: 'OWED', dueDate: null }, 'key-1', signal)
    expect(http.patch).toHaveBeenLastCalledWith('/procurement/goods-receipts/r-1/payment', { expectedVersion: 5, status: 'OWED', dueDate: null }, { headers, signal })
    await goodsReceiptsApi.updatePayment('r-1', { expectedVersion: 6, status: 'OWED' }, 'key-1', signal)
    expect(http.patch).toHaveBeenLastCalledWith('/procurement/goods-receipts/r-1/payment', { expectedVersion: 6, status: 'OWED' }, { headers, signal })
  })
  it('lists with the contract filters and reads one receipt', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [], total: 0, page: 1, limit: 25 } })
    await goodsReceiptsApi.list({ orderId: 'order-1', paymentStatus: 'OWED', page: 2, limit: 25 }, signal)
    expect(http.get).toHaveBeenLastCalledWith('/procurement/goods-receipts', {
      params: { supplierId: undefined, orderId: 'order-1', paymentStatus: 'OWED', status: undefined, from: undefined, to: undefined, page: 2, limit: 25 }, signal,
    })
    vi.mocked(http.get).mockResolvedValue({ data: { id: 'r-1' } })
    await goodsReceiptsApi.get('r-1', signal)
    expect(http.get).toHaveBeenLastCalledWith('/procurement/goods-receipts/r-1', { signal })
  })
})

describe('receiving settings adapter (handoff 69 §3.4)', () => {
  const settings = { folioPrefix: 'C', nextFolioNumber: 3036, overReceiptPolicy: 'ALLOW_WITH_TOLERANCE', overReceiptTolerancePercent: 10, defaultCostPolicy: 'LAST_COST', version: 1 } as const
  it('reads the version and writes it back as expectedVersion (L2.4), with the contract keys only', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: settings })
    expect(await receivingSettingsApi.get(signal)).toEqual(settings)
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/receiving-settings', { signal })
    vi.mocked(http.put).mockResolvedValue({ data: { ...settings, version: 2 } })
    await receivingSettingsApi.update({ ...settings, extra: true } as never, 'key-1', signal)
    const { version, ...rest } = settings
    expect(http.put).toHaveBeenCalledExactlyOnceWith('/procurement/receiving-settings', { ...rest, expectedVersion: version }, { headers, signal })
  })
})

describe('optional receivedAt (§3.1, §9.6)', () => {
  it('omits receivedAt so the server uses its own time', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'r' } })
    const { receivedAt: _, ...rest } = fromOrder
    await goodsReceiptsApi.create(rest, 'key-1', signal)
    expect(vi.mocked(http.post).mock.calls[0]![1]).not.toHaveProperty('receivedAt')
  })
})

describe('close with shortfall (handoff 69 §2)', () => {
  it('posts expectedVersion and reason to /close with the attempt key', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'o/1', status: 'CLOSED' } })
    await purchaseOrdersApi.close('o/1', { expectedVersion: 5, reason: 'El proveedor ya no surtirá', ...{ junk: 1 } } as never, 'key-1', signal)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/procurement/purchase-orders/o%2F1/close', { expectedVersion: 5, reason: 'El proveedor ya no surtirá' }, { headers, signal })
  })
})

describe('close individual lines with shortfall (§9.1)', () => {
  it('sends lineIds only when given', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'o-1' } })
    await purchaseOrdersApi.close('o-1', { expectedVersion: 5, reason: 'Ya no se surtirá', lineIds: ['l-1', 'l-2'] }, 'key-1', signal)
    expect(http.post).toHaveBeenLastCalledWith('/procurement/purchase-orders/o-1/close', { expectedVersion: 5, reason: 'Ya no se surtirá', lineIds: ['l-1', 'l-2'] }, { headers, signal })
    await purchaseOrdersApi.close('o-1', { expectedVersion: 6, reason: 'Toda', lineIds: [] }, 'key-1', signal)
    expect(http.post).toHaveBeenLastCalledWith('/procurement/purchase-orders/o-1/close', { expectedVersion: 6, reason: 'Toda' }, { headers, signal })
  })
})
