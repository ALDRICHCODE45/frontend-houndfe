import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptDetail from '../ReceiptDetail.vue'
import type { GoodsReceipt } from '../../interfaces/goods-receipt.types'

const receipt: GoodsReceipt = {
  id: 'r', folio: 'C1', status: 'REVERSED', version: 2, orderId: 'o', supplierId: 's', supplierDisplaySnapshot: 'Distribuidora',
  receivedAt: '2026-12-09T16:00:00.000Z', reversedAt: null, reverseReason: 'Factura equivocada', totals: { subtotalCents: 1250, taxCents: 200, totalCents: 1450 }, payment: { status: 'PAID', dueDate: null, amountCents: 1450 },
  lines: [{ id: 'line-1', orderLineId: null, outsideOrder: true, productId: 'p', variantId: 'v', productName: 'Playera', variantName: 'Chica', unit: 'UNIDAD', receivedQuantity: 100, unitCost: { amount: '0.125', taxBasis: 'EXCLUDES_TAX' }, unitCostNetCents: 13, costPolicyApplied: 'LAST_COST', previousCostNetCents: 10, newCostNetCents: 13, subtotalCents: 1250, taxCents: 200, overReceiptQuantity: 0, overReceiptNote: null, stockApplied: true, lots: [] }],
}
describe('receipt detail', () => {
  it('reads reverseReason and the frozen product and variant names', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt } })
    expect(wrapper.get('[data-testid="receipt-reversed-note"]').text()).toContain(': Factura equivocada.')
    expect(wrapper.text()).toContain('Playera · Chica')
    expect(wrapper.text()).toContain('Fuera de la orden')
  })
  // N1: a direct purchase (no order) never says «Fuera de la orden».
  it('does not mark lines of a direct purchase as outside an order', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, orderId: null } } })
    expect(wrapper.text()).not.toContain('Fuera de la orden')
  })
})

describe('receipt detail amounts and cost (§3.1, §3.2, §9.11)', () => {
  it('shows the supplier string, the line amounts as the server sent them and the cost before and after', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, status: 'ACTIVE' } } })
    expect(wrapper.text()).toContain('Distribuidora')
    const line = wrapper.get('[data-testid="receipt-line"]').text()
    // 0.125 × 100 is 12.50 exact: never 0.13 × 100 = 13.00.
    expect(line).toContain('100 × $0.125 sin imp.')
    expect(wrapper.get('[data-testid="receipt-line-subtotal"]').text()).toBe('$12.50')
    expect(wrapper.get('[data-testid="receipt-line-tax"]').text()).toBe('Impuestos $2.00')
    expect(line).not.toContain('$13.00')
    expect(wrapper.get('[data-testid="receipt-line-cost"]').text()).toBe('Costo antes $0.10 / después $0.13 · Último costo')
    expect(wrapper.get('[data-testid="receipt-total"]').text()).toBe('$14.50')
  })
  it('says the cost did not change with KEEP and when stock was not applied', () => {
    const keep = { ...receipt, lines: [{ ...receipt.lines[0]!, costPolicyApplied: 'KEEP' as const, newCostNetCents: 10, stockApplied: false }] }
    const wrapper = mount(ReceiptDetail, { props: { receipt: keep } })
    expect(wrapper.get('[data-testid="receipt-line-cost"]').text()).toBe('Costo antes $0.10 / después $0.10 (sin cambio) · Conservar el costo actual')
    expect(wrapper.text()).toContain('No mueve existencias')
  })
  it('shows the owed amount from payment.amountCents', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, status: 'ACTIVE', payment: { status: 'OWED', dueDate: '2026-12-24', amountCents: 1450 } } } })
    expect(wrapper.get('[data-testid="receipt-owed"]').text()).toBe('Adeudo $14.50 · vence 24 dic 2026')
  })
})

// Report 7.1: a reversed receipt is never presented as a pending debt.
describe('reversed receipt payment', () => {
  it('shows a voided payment as «Sin adeudo (revertida)», never as a debt', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, payment: { status: 'VOID', dueDate: null, amountCents: 1450 } } } })
    expect(wrapper.get('[data-testid="receipt-owed"]').text()).toBe('Sin adeudo (revertida)')
    expect(wrapper.text()).not.toContain('Por pagar')
    expect(wrapper.text()).not.toContain('Adeudo $')
  })
  it('keeps a reversed receipt still OWED (before the migration) without debt', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, payment: { status: 'OWED', dueDate: '2026-12-24', amountCents: 1450 } } } })
    expect(wrapper.get('[data-testid="receipt-owed"]').text()).toBe('Sin adeudo (revertida)')
  })
  it('asks to claim the refund of a paid receipt that was reversed', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, refundDue: true } } })
    expect(wrapper.get('[data-testid="receipt-owed"]').text()).toBe('Pagada $14.50 · reclama el reembolso al proveedor')
  })
  it('says the reversal once, in one notice', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt } })
    expect(wrapper.findAll('[data-testid="receipt-reversed-note"]')).toHaveLength(1)
  })
})

// Report 7.14: totals as right-aligned rows, like a sale.
describe('receipt totals', () => {
  it('lists subtotal, taxes and total as rows labelled with the tax basis', () => {
    const wrapper = mount(ReceiptDetail, { props: { receipt: { ...receipt, status: 'ACTIVE' } } })
    const rows = wrapper.findAll('[data-testid="receipt-totals"] > div').map(row => row.text())
    expect(rows).toEqual(['Subtotal sin imp.$12.50', 'Impuestos$2.00', 'Total con imp.$14.50'])
  })
})
