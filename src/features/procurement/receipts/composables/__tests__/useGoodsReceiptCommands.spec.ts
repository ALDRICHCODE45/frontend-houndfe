import { defineComponent, h, shallowRef } from 'vue'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { goodsReceiptsApi, receivingSettingsApi } from '../../api/goods-receipts.api'
import { useGoodsReceiptCommands, type GoodsReceiptCommandContext } from '../useGoodsReceiptCommands'
import type { CreateReceiptInput, GoodsReceipt, ReceivingSettings } from '../../interfaces/goods-receipt.types'

vi.mock('../../api/goods-receipts.api', () => ({
  goodsReceiptsApi: { create: vi.fn(), reverse: vi.fn(), updatePayment: vi.fn() },
  receivingSettingsApi: { update: vi.fn() },
}))
const input = (): CreateReceiptInput => ({
  orderId: 'order-1', supplierId: 'supplier-1', receivedAt: '2026-12-09T16:00:00.000Z', payment: { status: 'PAID' },
  lines: [{ orderLineId: 'l-1', productId: 'p-1', variantId: null, quantity: 2, unitCost: { amount: '10', taxBasis: 'EXCLUDES_TAX' },
    lots: [{ lotNumber: 'L', expirationDate: '2027-01-01', quantity: 2 }] }],
})
const receipt = { id: 'r-1', folio: 'C1', status: 'ACTIVE', version: 1 } as GoodsReceipt
const settings: ReceivingSettings = { folioPrefix: 'C', nextFolioNumber: 1, overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST', version: 1 }
const httpError = (status: number, error: string) => Object.assign(new Error(error), { response: { status, data: { error } } })

function setup(overrides: Partial<GoodsReceiptCommandContext> = {}) {
  const context = shallowRef<GoodsReceiptCommandContext>({ userId: 'u', tenantId: 't', ready: true, canCreate: true, canReverse: true, canUpdatePayment: true, canUpdateSettings: true, ...overrides })
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  let owner!: ReturnType<typeof useGoodsReceiptCommands>
  const wrapper = mount(defineComponent({ setup() { owner = useGoodsReceiptCommands(context); return () => h('div') } }), { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  const invalidated = () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0])
  return { context, owner, wrapper, invalidated }
}
beforeEach(() => vi.resetAllMocks())

describe('goods receipt commands (cloned from the purchase order pattern)', () => {
  it('creates with a frozen body and a fresh key, then invalidates orders, receipts, stock and kardex', async () => {
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue(receipt)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.create(input())).toEqual({ status: 'applied', kind: 'create', receipt })
    const [body, key, signal] = vi.mocked(goodsReceiptsApi.create).mock.calls[0]!
    expect(body).toEqual(input())
    expect(Object.isFrozen(body) && Object.isFrozen(body.lines[0]) && Object.isFrozen(body.lines[0]!.lots)).toBe(true)
    expect(key).toEqual(expect.any(String))
    expect(signal).toEqual(expect.any(AbortSignal))
    expect(invalidated()).toEqual(['procurement-purchase-orders', 'procurement-purchase-order', 'procurement-goods-receipts', 'procurement-goods-receipt', 'inventory-stock', 'inventory-movements'])
    await owner.create(input())
    expect(vi.mocked(goodsReceiptsApi.create).mock.calls[1]![1]).not.toBe(key)
    wrapper.unmount()
  })
  it('keeps an uncertain create and replays it only explicitly with the same body and key', async () => {
    vi.mocked(goodsReceiptsApi.create).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(receipt)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.create(input())).toEqual({ status: 'uncertain' })
    expect(owner.hasUncertainResult.value).toBe(true)
    expect(invalidated()).toEqual([])
    expect(await owner.create(input())).toEqual({ status: 'blocked' })
    expect(await owner.retry()).toEqual({ status: 'applied', kind: 'create', receipt })
    const [first, second] = vi.mocked(goodsReceiptsApi.create).mock.calls
    expect(second![0]).toBe(first![0])
    expect(second![1]).toBe(first![1])
    wrapper.unmount()
  })
  it('drops a rejected attempt so the next intent gets a new key, and keeps the error for the copy', async () => {
    vi.mocked(goodsReceiptsApi.reverse).mockRejectedValueOnce(httpError(409, 'RECEIPT_STOCK_CONSUMED')).mockResolvedValueOnce(receipt)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.reverse('r-1', { expectedVersion: 3, reason: 'Error' })).toEqual({ status: 'rejected' })
    expect((owner.error.value as { response: { data: { error: string } } }).response.data.error).toBe('RECEIPT_STOCK_CONSUMED')
    expect(await owner.retry()).toEqual({ status: 'blocked' })
    await owner.reverse('r-1', { expectedVersion: 3, reason: 'Error' })
    const calls = vi.mocked(goodsReceiptsApi.reverse).mock.calls
    expect(calls[0]![2]).not.toBe(calls[1]![2])
    expect(invalidated()).toContain('inventory-stock')
    wrapper.unmount()
  })
  it('invalidates only the receipts after a payment change, and only the settings after saving them', async () => {
    vi.mocked(goodsReceiptsApi.updatePayment).mockResolvedValue(receipt)
    vi.mocked(receivingSettingsApi.update).mockResolvedValue({ ...settings, version: 2 })
    const { owner, wrapper, invalidated } = setup()
    await owner.updatePayment('r-1', { expectedVersion: 1, status: 'OWED', dueDate: '2026-12-24' })
    expect(invalidated()).toEqual(['procurement-goods-receipts', 'procurement-goods-receipt'])
    expect(await owner.updateSettings(settings)).toEqual({ status: 'applied', kind: 'settings', settings: { ...settings, version: 2 } })
    expect(invalidated().slice(2)).toEqual(['procurement-receiving-settings'])
    wrapper.unmount()
  })
  it('refuses every command without its permission', async () => {
    const { owner, wrapper } = setup({ canCreate: false, canReverse: false, canUpdatePayment: false, canUpdateSettings: false })
    expect(await owner.create(input())).toEqual({ status: 'blocked' })
    expect(await owner.reverse('r', { expectedVersion: 1, reason: 'x' })).toEqual({ status: 'blocked' })
    expect(await owner.updatePayment('r', { expectedVersion: 1, status: 'PAID' })).toEqual({ status: 'blocked' })
    expect(await owner.updateSettings(settings)).toEqual({ status: 'blocked' })
    expect(goodsReceiptsApi.create).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('retires a pending attempt when the session or branch changes', async () => {
    vi.mocked(goodsReceiptsApi.create).mockRejectedValueOnce(new Error('network'))
    const { owner, context, wrapper } = setup()
    await owner.create(input())
    context.value = { ...context.value, tenantId: 'other' }
    expect(owner.hasUncertainResult.value).toBe(false)
    expect(await owner.retry()).toEqual({ status: 'blocked' })
    wrapper.unmount()
  })
})
