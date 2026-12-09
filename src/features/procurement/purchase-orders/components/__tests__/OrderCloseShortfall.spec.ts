import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OrderCloseShortfall from '../OrderCloseShortfall.vue'
import type { PurchaseOrder } from '../../interfaces/purchase-order.types'

const order = {
  lines: [
    { lineId: 'a', productId: 'p1', variantId: null, orderedQuantity: '48', pendingQuantity: '28', receivedQuantity: '20', closedQuantity: '0', informedUnitCost: { amount: '39.90', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' } },
    { lineId: 'b', productId: 'p2', variantId: null, orderedQuantity: '18', pendingQuantity: '0', receivedQuantity: '18', closedQuantity: '0', informedUnitCost: { amount: '120.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' } },
    { lineId: 'c', productId: 'p3', variantId: null, orderedQuantity: '5', pendingQuantity: '1', receivedQuantity: '4', closedQuantity: '0', informedUnitCost: { amount: '10.50', currency: 'MXN', unit: 'CAJA', taxBasis: 'EXCLUDES_TAX' } },
  ],
  lineDisplaySnapshots: [
    { lineId: 'a', productName: 'Arena aglutinante', variantName: '9 kg', unit: 'UNIDAD' },
    { lineId: 'b', productName: 'Arenero cubierto', variantName: null, unit: 'UNIDAD' },
    { lineId: 'c', productName: 'Galletas', variantName: null, unit: 'CAJA' },
  ],
} as unknown as PurchaseOrder

// Report 7.5: the close-with-shortfall dialog says what it cancels, never the whole order again.
describe('close with shortfall: what gets cancelled', () => {
  it('lists each pending line with its units and approximate amount, and the cancelled total', () => {
    const wrapper = mount(OrderCloseShortfall, { props: { order, lineIds: null } })
    const lines = wrapper.findAll('[data-testid="close-shortfall-line"]').map(line => line.text())
    expect(lines).toEqual(['Arena aglutinante · 9 kg28 unidades≈ $1,117.20 sin imp.', 'Galletas1 caja≈ $10.50 sin imp.'])
    expect(wrapper.text()).not.toContain('Arenero cubierto')
    expect(wrapper.get('[data-testid="close-shortfall-total"]').text()).toBe('Total cancelado≈ $1,127.70 sin imp.')
  })
  it('narrows to the chosen lines, and asks for them while none is chosen', async () => {
    const wrapper = mount(OrderCloseShortfall, { props: { order, lineIds: ['c'] } })
    expect(wrapper.findAll('[data-testid="close-shortfall-line"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="close-shortfall-total"]').text()).toContain('$10.50')
    await wrapper.setProps({ lineIds: [] })
    expect(wrapper.get('[data-testid="close-shortfall-empty"]').text()).toBe('Elige los renglones para ver lo que se cancela.')
  })
})
