import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptCreated from '../ReceiptCreated.vue'
import type { GoodsReceipt } from '../../interfaces/goods-receipt.types'

const stubs = { Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true }
const receipt = {
  id: 'r-2', folio: 'C2', totals: { subtotalCents: 725236, taxCents: 116038, totalCents: 841274 }, payment: { status: 'OWED', dueDate: '2026-12-24', amountCents: 841274 },
  lines: [
    { productName: 'Arena Ever Clean 9 kg', variantName: null, receivedQuantity: 28, previousCostNetCents: 27540, newCostNetCents: 3990, lots: [] },
    { productName: 'Amoxicilina 250 mg', variantName: null, receivedQuantity: 30, previousCostNetCents: 8650, newCostNetCents: 8650, lots: [{ lotId: 'x', lotNumber: 'AMX-2611', expirationDate: '2027-06-30', manufactureDate: null, quantity: 30, lotCreated: true }] },
  ],
} as unknown as GoodsReceipt

describe('registered receipt (design 04 · 6)', () => {
  it('shows the folio, what entered, the cost that changed, the new lot and the total with the payment', () => {
    const wrapper = mount(ReceiptCreated, { props: { receipt, canView: true, fromOrder: true }, global: { stubs } })
    const text = wrapper.text()
    expect(text).toContain('Recepción C2 registrada')
    expect(text).toContain('58 piezas · 2 productos')
    expect(text).toContain('Arena Ever Clean 9 kg · $275.40 → $39.90')
    expect(text).not.toContain('Amoxicilina 250 mg · $86.50')
    expect(text).toContain('AMX-2611 · cad. 30 jun 2027')
    expect(text).toContain('$8,412.74 con imp. · por pagar · vence 24 dic 2026')
    expect(wrapper.find('[data-testid="view-created-receipt"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="another-receipt"]').exists()).toBe(false)
  })
  it('keeps to the folio when the answer carries no lines, and offers another direct purchase', async () => {
    const wrapper = mount(ReceiptCreated, { props: { receipt: { id: 'r', folio: 'C1' } as GoodsReceipt, canView: false, fromOrder: false }, global: { stubs } })
    expect(wrapper.find('[aria-label="Resumen de la recepción"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="view-created-receipt"]').exists()).toBe(false)
    await wrapper.get('[data-testid="another-receipt"]').trigger('click')
    expect(wrapper.emitted('another')).toHaveLength(1)
  })
})
