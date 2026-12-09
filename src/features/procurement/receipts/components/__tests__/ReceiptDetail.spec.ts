import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptDetail from '../ReceiptDetail.vue'
import type { GoodsReceipt } from '../../interfaces/goods-receipt.types'

const receipt: GoodsReceipt = {
  id: 'r', folio: 'C1', status: 'REVERSED', version: 2, orderId: 'o', supplierId: 's', supplierDisplaySnapshot: { id: 's', displayName: 'Distribuidora' },
  receivedAt: '2026-12-09T16:00:00.000Z', reversedAt: null, reverseReason: 'Factura equivocada', totals: { subtotalCents: 0, taxCents: 0, totalCents: 0 }, payment: { status: 'PAID', dueDate: null },
  lines: [{ orderLineId: null, outsideOrder: true, productId: 'p', variantId: 'v', productName: 'Playera', variantName: 'Chica', receivedQuantity: 1, unitCostNetCents: 100, costPolicyApplied: 'KEEP', previousCostNetCents: 100, newCostNetCents: 100, lots: [] }],
}
describe('receipt detail', () => {
  it('reads reverseReason and the frozen product and variant names', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt } })
    expect(wrapper.get('[data-testid="receipt-reversed-note"]').text()).toContain(': Factura equivocada.')
    expect(wrapper.text()).toContain('Playera · Chica')
    expect(wrapper.text()).toContain('Fuera de la orden')
  })
})
