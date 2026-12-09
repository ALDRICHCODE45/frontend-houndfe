import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import ReceiptDetailHeader from '../ReceiptDetailHeader.vue'
import type { GoodsReceipt } from '../../interfaces/goods-receipt.types'

const receipt = {
  id: 'r', folio: 'C4', status: 'ACTIVE', version: 2, orderId: 'o', supplierId: 's', supplierDisplaySnapshot: 'Distribuidora', receivedAt: '2026-12-09T16:00:00.000Z',
  totals: { subtotalCents: 3990, taxCents: 638, totalCents: 4628 }, payment: { status: 'OWED', dueDate: null, amountCents: 4628 }, lines: [],
} as GoodsReceipt
const mountHeader = (patch: Record<string, unknown> = {}) => mount(ReceiptDetailHeader, { props: { receipt, canChangePayment: true, canReverse: true, ...patch } })

describe('receipt detail header', () => {
  // Report 7.4: one primary, «Registrar pago…», and the reversal last in the ⋮, as a destructive item.
  it('never makes the reversal a primary: it is the last, destructive ⋮ item', () => {
    const wrapper = mountHeader()
    expect(wrapper.get('[data-testid="register-payment"]').classes()).toContain('hf-primary-control')
    expect(wrapper.findAll('.hf-primary-control')).toHaveLength(1)
    expect(wrapper.find('[data-testid="reverse-receipt"]').exists()).toBe(false)
    const items = wrapper.getComponent(RowActionsMenu).props('actions')
    expect(items.map(item => item.label)).toEqual(['Cambiar pago…', 'Revertir recepción…'])
    expect(items[items.length - 1]).toMatchObject({ destructive: true })
  })
  it('relays the ⋮ choices and the primary', async () => {
    const wrapper = mountHeader()
    wrapper.getComponent(RowActionsMenu).vm.$emit('select', 'reverse')
    wrapper.getComponent(RowActionsMenu).vm.$emit('select', 'payment')
    await wrapper.get('[data-testid="register-payment"]').trigger('click')
    expect(wrapper.emitted('reverse')).toHaveLength(1)
    expect(wrapper.emitted('payment')).toHaveLength(1)
    expect(wrapper.emitted('register-payment')).toHaveLength(1)
  })
  it('has no primary on a paid receipt, nor on the phone (it moves to the sticky bar)', () => {
    expect(mountHeader({ receipt: { ...receipt, payment: { ...receipt.payment, status: 'PAID' } } }).find('[data-testid="register-payment"]').exists()).toBe(false)
    expect(mountHeader({ mobile: true }).find('[data-testid="register-payment"]').exists()).toBe(false)
  })
  // Report 7.1 / 7.14: the badges sit in the header meta; a reversed receipt has one badge saying both things.
  it('shows «Revertida · sin adeudo» alone for a reversed receipt', () => {
    const wrapper = mountHeader({ receipt: { ...receipt, status: 'REVERSED', payment: { status: 'VOID', dueDate: null, amountCents: 4628 } }, canChangePayment: false, canReverse: false })
    expect(wrapper.get('[data-testid="receipt-payment"]').text()).toBe('Revertida · sin adeudo')
    expect(wrapper.find('[data-testid="receipt-status"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Por pagar')
  })
  it('shows «Revertida · pagada (reclamar reembolso)» when the supplier owes the refund', () => {
    const wrapper = mountHeader({ receipt: { ...receipt, status: 'REVERSED', refundDue: true, payment: { status: 'PAID', dueDate: null, amountCents: 4628 } } })
    expect(wrapper.get('[data-testid="receipt-payment"]').text()).toBe('Revertida · pagada (reclamar reembolso)')
  })
})
