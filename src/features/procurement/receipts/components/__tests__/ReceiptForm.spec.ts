import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptForm from '../ReceiptForm.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import type { CreateReceiptInput } from '../../interfaces/goods-receipt.types'

const picker = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  const list = () => ({ search: shallowRef(''), items: computed(() => picker.items), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() })
  return { usePurchaseOrderProducts: list, usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/suppliers/composables/useSuppliers', async () => {
  const { shallowRef } = await import('vue')
  return { useSuppliers: () => ({ search: shallowRef(''), items: shallowRef([{ id: 'varios', displayName: 'VARIOS' }]), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/purchase-orders/api/purchase-orders.api', () => ({ purchaseOrdersApi: { currentCost: vi.fn().mockResolvedValue({ amount: '12.00', taxBasis: 'EXCLUDES_TAX' }) } }))

const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  FormField: { props: ['label'], template: '<div><span>{{ label }}</span><slot/></div>' },
  HfCombobox: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  OrderReferencePicker: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="ref-picker" :data-label="label"><button v-for="item in items" :key="item.id" type="button" class="ref-item" @click="$emit(\'update:modelValue\', item)">{{ item.label }}</button></div>' },
  OrderTotals: true,
  HfSegmented: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  ReceiptDateField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  AppResponsiveDrawer: { props: ['open'], template: '<div v-if="open"><slot name="body"/><slot name="footer"/></div>' },
}
const context = { userId: 'u', tenantId: 't', ready: true, canReadProduct: true, canReadSupplier: true }
const order = {
  id: 'order-1', version: 2, status: 'CONFIRMED', supplierId: 'supplier-1',
  supplierDisplaySnapshot: { id: 'supplier-1', displayName: 'Distribuidora del Norte', status: 'ACTIVE' },
  lines: [
    { lineId: 'l-1', productId: 'p-1', variantId: null, orderedQuantity: '4', informedUnitCost: { amount: '10.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '0', pendingQuantity: '4', closedQuantity: '0', useLotsAndExpirations: true },
    { lineId: 'l-2', productId: 'p-2', variantId: null, orderedQuantity: '2', informedUnitCost: { amount: '5.50', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'INCLUDES_TAX' }, receivedQuantity: '0', pendingQuantity: '2', closedQuantity: '0', useLotsAndExpirations: false },
  ],
  lineDisplaySnapshots: [
    { lineId: 'l-1', productName: 'Amoxicilina', variantName: null, unit: 'UNIDAD' },
    { lineId: 'l-2', productName: 'Gasas', variantName: null, unit: 'UNIDAD' },
  ],
} as unknown as PurchaseOrder
const mountForm = (props: Record<string, unknown> = {}) => mount(ReceiptForm, { props: { order, context, settings: { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST' }, ...props }, global: { stubs } })
const pick = async (wrapper: ReturnType<typeof mountForm>, label: string, value: string) => wrapper.get(`.combo[data-label="${label}"] .combo-item[data-value="${value}"]`).trigger('click')
beforeEach(() => { picker.items = [] })

describe('receipt form from a purchase order', () => {
  it('shows the order supplier, prefills the pending lines and captures lots only where the product has them', () => {
    const wrapper = mountForm()
    expect(wrapper.find('.ref-picker[data-label="Elegir proveedor"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="line-quantity"]').map(input => (input.element as HTMLInputElement).value)).toEqual(['4', '2'])
    expect(wrapper.findAll('[data-testid="line-pending"]').map(node => node.text())).toEqual(['de 4 pendientes', 'de 2 pendientes'])
    expect(wrapper.findAll('[aria-label^="Lotes del renglón"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('La de la sucursal (Último costo)')
  })
  it('refuses to submit until payment, lots and an over-receipt note are right, then emits the contract body', async () => {
    const wrapper = mountForm()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.get('[data-testid="receipt-issues"]').text()).toContain('Revisa')
    // Report 7.7: the banner names what blocks (the payment first), not the quantities.
    expect(wrapper.get('[data-testid="receipt-issue-list"]').text()).toContain('Indica si la compra está pagada o por pagar.')
    expect(wrapper.text()).toContain('Indica si la compra está pagada o por pagar.')
    expect(wrapper.text()).toContain('Escribe el número de lote.')
    expect(wrapper.text()).toContain('Indica la fecha de caducidad del lote.')
    await pick(wrapper, 'Pago', 'OWED')
    await wrapper.get('[data-testid="receipt-due-date"]').setValue('2026-12-24')
    await wrapper.get('[data-testid="lot-number"]').setValue('L-1')
    await wrapper.get('[data-testid="lot-expiration"]').setValue('2027-06-30')
    expect((wrapper.get('[data-testid="lot-quantity"]').element as HTMLInputElement).value).toBe('4')
    await wrapper.findAll('[data-testid="line-quantity"]')[1]!.setValue('3')
    expect(wrapper.get('[data-testid="line-over-receipt"]').text()).toBe('Recibes 1 más de lo pendiente. La sucursal lo permite con una nota.')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.text()).toContain('Recibes 1 más de lo pendiente: escribe una nota que lo explique.')
    await wrapper.get('[data-testid="line-over-note"]').setValue('Llegó uno de más')
    await wrapper.get('form').trigger('submit')
    const [body] = wrapper.emitted('submit')![0] as [CreateReceiptInput]
    expect(body).toMatchObject({ orderId: 'order-1', supplierId: 'supplier-1', payment: { status: 'OWED', dueDate: '2026-12-24' } })
    expect(body).not.toHaveProperty('costPolicy')
    expect(body.lines).toEqual([
      { orderLineId: 'l-1', productId: 'p-1', variantId: null, quantity: 4, unitCost: { amount: '10.00', taxBasis: 'EXCLUDES_TAX' }, lots: [{ lotNumber: 'L-1', expirationDate: '2027-06-30', quantity: 4 }] },
      { orderLineId: 'l-2', productId: 'p-2', variantId: null, quantity: 3, unitCost: { amount: '5.50', taxBasis: 'INCLUDES_TAX' }, overReceiptNote: 'Llegó uno de más' },
    ])
  })
  it('blocks an over-receipt locally under BLOCK and keeps a per-line cost policy override', async () => {
    const wrapper = mountForm({ settings: { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null } })
    await wrapper.findAll('[data-testid="line-quantity"]')[1]!.setValue('3')
    expect(wrapper.find('[data-testid="line-over-note"]').exists()).toBe(false)
    await pick(wrapper, 'Política de costo de la recepción', 'KEEP')
    expect(wrapper.text()).toContain('El costo del producto no cambia.')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('La sucursal no permite recibir más de lo pendiente (2).')
  })
  it('marks a product added outside the order and proposes its current cost', async () => {
    picker.items = [{ id: 'p-9', name: 'Jeringas', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, useLotsAndExpirations: false }]
    const wrapper = mountForm()
    await wrapper.get('[data-testid="receipt-add-product"]').trigger('click')
    await wrapper.get('.ref-picker[data-label="Elegir producto"] .ref-item').trigger('click')
    await new Promise(resolve => setTimeout(resolve))
    expect(wrapper.findAll('[data-testid="line-outside"]')).toHaveLength(1)
    const amounts = wrapper.findAll('[data-testid="line-amount"]')
    expect((amounts[amounts.length - 1]!.element as HTMLInputElement).value).toBe('12.00')
  })
})

describe('direct purchase form', () => {
  it('requires a supplier and starts without lines', async () => {
    const wrapper = mountForm({ order: null, settings: null })
    expect(wrapper.text()).toContain('Agrega lo que llegó')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('Elige el proveedor.')
    expect(wrapper.text()).toContain('Agrega al menos un producto.')
    await wrapper.get('.ref-picker[data-label="Elegir proveedor"] .ref-item').trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).not.toContain('Elige el proveedor.')
  })
})

describe('order lines that are not prefilled (owner 2026-12-09)', () => {
  const received = { ...order, status: 'RECEIVED', lines: order.lines.map(line => ({ ...line, receivedQuantity: line.orderedQuantity, pendingQuantity: '0' })) } as unknown as PurchaseOrder
  it('opens a RECEIVED order with no lines and lets the user receive more on an order line, under the policy', async () => {
    const wrapper = mountForm({ order: received })
    expect(wrapper.findAll('[data-testid="line-quantity"]')).toHaveLength(0)
    expect(wrapper.text()).toContain('Ya llegó todo lo de esta orden')
    await wrapper.get('[data-testid="receipt-receive-additional"]').trigger('click')
    expect(wrapper.findAll('[data-testid="line-pending"]').map(node => node.text())).toEqual(['de 0 pendientes', 'de 0 pendientes'])
    await wrapper.findAll('[data-testid="line-quantity"]')[1]!.setValue('1')
    expect(wrapper.get('[data-testid="line-over-receipt"]').text()).toBe('Recibes 1 más de lo pendiente. La sucursal lo permite con una nota.')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('[data-testid="line-over-note"]').setValue('Bonificación del proveedor')
    await wrapper.get('form').trigger('submit')
    const [body] = wrapper.emitted('submit')![0] as [CreateReceiptInput]
    expect(body.lines).toEqual([{ orderLineId: 'l-2', productId: 'p-2', variantId: null, quantity: 1, unitCost: { amount: '5.50', taxBasis: 'INCLUDES_TAX' }, overReceiptNote: 'Bonificación del proveedor' }])
  })
  it('offers back an order line removed from the receipt, and only the lines not already in it', async () => {
    const wrapper = mountForm()
    expect(wrapper.find('.combo[data-label="Agregar renglón de la orden"]').exists()).toBe(false)
    await wrapper.findAll('[data-testid="line-toggle-detail"]')[1]!.trigger('click')
    await wrapper.get('[aria-label="Quitar Gasas de esta recepción"]').trigger('click')
    expect(wrapper.findAll('.combo[data-label="Agregar renglón de la orden"] .combo-item').map(item => item.text())).toEqual(['Gasas'])
    await pick(wrapper, 'Agregar renglón de la orden', 'l-2')
    expect(wrapper.findAll('[data-testid="line-quantity"]').map(input => (input.element as HTMLInputElement).value)).toEqual(['4', '2'])
  })
})

// N1 / N2: a direct purchase has no order columns nor «Fuera de la orden», and a new line waits neutrally for its quantity.
describe('direct purchase lines', () => {
  it('drops Pedido and Ya recibido, never says «Fuera de la orden», and keeps the empty quantity neutral until an attempt', async () => {
    picker.items = [{ id: 'p-9', name: 'Jeringas', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, useLotsAndExpirations: false }]
    const wrapper = mountForm({ order: null })
    await wrapper.get('[data-testid="receipt-empty-search"]').trigger('click')
    await wrapper.get('.ref-picker[data-label="Elegir producto"] .ref-item').trigger('click')
    const headers = wrapper.findAll('[role="columnheader"]').map(cell => cell.text())
    expect(headers).not.toContain('Pedido')
    expect(headers).not.toContain('Ya recibido')
    expect(wrapper.findAll('[data-testid="receipt-line"] [role="cell"]')).toHaveLength(5)
    expect(wrapper.find('[data-testid="line-outside"]').exists()).toBe(false)
    const result = wrapper.getComponent(StatusBadge)
    expect(result.props('label')).toBe('Sin cantidad')
    expect(result.props('tone')).toBe('neutral')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.getComponent(StatusBadge).props()).toMatchObject({ label: 'Falta cantidad', tone: 'danger' })
    await wrapper.get('[data-testid="line-quantity"]').setValue('3')
    expect(wrapper.getComponent(StatusBadge).props('label')).toBe('Listo')
  })
})
