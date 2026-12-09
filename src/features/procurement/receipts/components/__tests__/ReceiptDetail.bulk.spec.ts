import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptCreated from '../ReceiptCreated.vue'
import ReceiptDetail from '../ReceiptDetail.vue'
import type { GoodsReceipt, GoodsReceiptLine } from '../../interfaces/goods-receipt.types'

// bulk-selling T3 (S4, handoff 73 §10.1): the receipt answer carries grams with quantityScale and the display text;
// the screen writes «1.250 kg» from the text and never adds grams to pieces.
const base: Omit<GoodsReceiptLine, 'id' | 'productId' | 'productName' | 'receivedQuantity'> = {
  orderLineId: null, outsideOrder: false, variantId: null, variantName: null, unit: 'UNIDAD', unitCost: { amount: '10.00', taxBasis: 'EXCLUDES_TAX' },
  unitCostNetCents: 1000, costPolicyApplied: 'LAST_COST', previousCostNetCents: 1000, newCostNetCents: 1000, subtotalCents: 3000, taxCents: 0,
  overReceiptQuantity: 0, overReceiptNote: null, stockApplied: true, lots: [],
}
const unitLine: GoodsReceiptLine = { ...base, id: 'l-1', productId: 'p-1', productName: 'Collar', receivedQuantity: 3, quantityScale: 1, displayUnit: null, receivedQuantityDisplay: '3' }
const bulkLine: GoodsReceiptLine = {
  ...base, id: 'l-2', productId: 'p-2', productName: 'Croqueta granel', unit: 'KILOGRAMO', receivedQuantity: 1250, quantityScale: 1000, displayUnit: 'kg', receivedQuantityDisplay: '1.250',
  unitCost: { amount: '80.00', taxBasis: 'EXCLUDES_TAX' }, subtotalCents: 10000,
  lots: [{ lotId: 'lot', lotNumber: 'L-1', expirationDate: '2027-01-31', manufactureDate: null, quantity: 1250, quantityDisplay: '1.250', lotCreated: true }],
}
const receipt: GoodsReceipt = {
  id: 'r', folio: 'C9', status: 'ACTIVE', version: 1, orderId: null, supplierId: 's', supplierDisplaySnapshot: 'VARIOS', receivedAt: '2026-12-09T16:00:00.000Z',
  totals: { subtotalCents: 13000, taxCents: 0, totalCents: 13000 }, payment: { status: 'PAID', dueDate: null, amountCents: 13000 }, lines: [unitLine, bulkLine],
}

describe('receipt detail of a bulk line', () => {
  it('writes the received kg, the cost per kg and the lot in kg', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt } })
    const [unit, bulk] = wrapper.findAll('[data-testid="receipt-line"]')
    expect(unit!.text()).toContain('3 × $10.00 sin imp.')
    expect(bulk!.text()).toContain('1.250 kg × $80.00 por kg sin imp.')
    expect(bulk!.text()).toContain('Lote L-1 · 1.250 kg')
    expect(bulk!.text()).not.toContain('1250')
  })
})

describe('receipt created with a bulk line', () => {
  it('counts pieces apart from kg (never 1253 piezas)', () => {
    const wrapper = mount(ReceiptCreated, { props: { receipt, canView: true, fromOrder: false } })
    expect(wrapper.text()).toContain('3 piezas · 1.250 kg de Croqueta granel · 2 productos')
    expect(wrapper.text()).not.toContain('1253')
  })
})
