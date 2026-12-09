import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import PurchaseOrderReceipts from '../PurchaseOrderReceipts.vue'
import { goodsReceiptsApi } from '../../api/goods-receipts.api'
import type { GoodsReceiptSummary } from '../../interfaces/goods-receipt.types'

vi.mock('../../api/goods-receipts.api', () => ({ goodsReceiptsApi: { list: vi.fn() } }))
const row = (n: number): GoodsReceiptSummary => ({ id: `r-${n}`, folio: `C${n}`, status: 'ACTIVE', version: 1, orderId: 'o', supplierId: 's', supplierDisplaySnapshot: { id: 's', displayName: 'X' }, receivedAt: '2026-12-09T16:00:00.000Z', totals: { subtotalCents: 100, taxCents: 0, totalCents: 100 }, payment: { status: 'PAID', dueDate: null } })
describe('receipts of an order (L2.3)', () => {
  it('counts every receipt from total, not the first page', async () => {
    vi.mocked(goodsReceiptsApi.list).mockResolvedValue({ items: Array.from({ length: 25 }, (_, n) => row(n)), total: 30, page: 1, limit: 25 })
    const wrapper = mount(PurchaseOrderReceipts, { props: { orderId: 'o', context: { userId: 'u', tenantId: 't', ready: true, canRead: true } }, global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]], stubs: { Button: true } } })
    await flushPromises()
    expect(wrapper.get('h2').text()).toBe('Recepciones · 30')
    expect(wrapper.text()).toContain('Se muestran las 25 más recientes.')
    wrapper.unmount()
  })
})
