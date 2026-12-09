import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptForm from '../ReceiptForm.vue'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import type { CreateReceiptInput } from '../../interfaces/goods-receipt.types'

// bulk-selling T3 (S4, handoff 73 §10.1): the receipt checklist with a bulk line (kg input, kg readings, cost per kg).
const picker = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  const list = () => ({ search: shallowRef(''), items: computed(() => picker.items), resultsFor: shallowRef(''), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() })
  return { usePurchaseOrderProducts: list, usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/suppliers/composables/useSuppliers', async () => {
  const { shallowRef } = await import('vue')
  return { useSuppliers: () => ({ search: shallowRef(''), items: shallowRef([{ id: 'varios', displayName: 'VARIOS' }]), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/purchase-orders/api/purchase-orders.api', () => ({ purchaseOrdersApi: { currentCost: vi.fn().mockResolvedValue(null) } }))

const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  HfCombobox: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  OrderReferencePicker: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="ref-picker" :data-label="label"><button v-for="item in items" :key="item.id" type="button" class="ref-item" @click="$emit(\'update:modelValue\', item)">{{ item.label }}</button></div>' },
  OrderTotals: true,
  HfSegmented: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  ReceiptDateField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}
const context = { userId: 'u', tenantId: 't', ready: true, canReadProduct: true, canReadSupplier: true }
const order = {
  id: 'order-1', version: 2, status: 'PARTIALLY_RECEIVED', supplierId: 'supplier-1',
  supplierDisplaySnapshot: { id: 'supplier-1', displayName: 'Distribuidora del Norte', status: 'ACTIVE' },
  lines: [
    { lineId: 'l-1', productId: 'p-1', variantId: null, orderedQuantity: '4', informedUnitCost: { amount: '10.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '0', pendingQuantity: '4', closedQuantity: '0', useLotsAndExpirations: false },
    { lineId: 'l-k', productId: 'p-k', variantId: null, orderedQuantity: '2.5', informedUnitCost: { amount: '80.00', currency: 'MXN', unit: 'KILOGRAMO', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '1.25', pendingQuantity: '1.25', closedQuantity: '0', useLotsAndExpirations: false },
  ],
  lineDisplaySnapshots: [
    { lineId: 'l-1', productName: 'Collar', variantName: null, unit: 'UNIDAD' },
    { lineId: 'l-k', productName: 'Croqueta granel', variantName: null, unit: 'KILOGRAMO' },
  ],
} as unknown as PurchaseOrder
const bulkProducts = { 'p-k': { scale: 1000, unit: 'kg' as const } }
const mountForm = (props: Record<string, unknown> = {}) => mount(ReceiptForm, { props: { order, context, bulkProducts, settings: { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST' }, ...props }, global: { stubs } })
const pick = async (wrapper: ReturnType<typeof mountForm>, label: string, value: string) => wrapper.get(`.combo[data-label="${label}"] .combo-item[data-value="${value}"]`).trigger('click')
beforeEach(() => { picker.items = [] })

describe('a bulk line on the receipt checklist', () => {
  it('uses a kg field with its «kg» suffix instead of the ± stepper, and keeps the stepper for units', () => {
    const wrapper = mountForm()
    const [unitRow, bulkRow] = wrapper.findAll('[data-testid="receipt-line"]')
    expect(unitRow!.find('[data-testid="line-step-up"]').exists()).toBe(true)
    expect(bulkRow!.find('[data-testid="line-step-up"]').exists()).toBe(false)
    const input = bulkRow!.get('[data-testid="line-quantity"]')
    expect((input.element as HTMLInputElement).value).toBe('1.250')
    expect(input.attributes('inputmode')).toBe('decimal')
    expect(bulkRow!.get('[data-testid="line-quantity-unit"]').text()).toBe('kg')
    expect(input.attributes('aria-label')).toBe('Llega ahora de Croqueta granel en kg, pendiente 1.250 kg')
  })
  it('writes Pedido, Ya recibido, pendiente and the cost in kg', () => {
    const wrapper = mountForm()
    const bulkRow = wrapper.findAll('[data-testid="receipt-line"]')[1]!
    expect(bulkRow.findAll('.rc-num').map(cell => cell.text())).toEqual(['2.500 kg', '1.250 kg'])
    expect(wrapper.findAll('[data-testid="line-pending"]').map(node => node.text())).toEqual(['de 4 pendientes', 'de 1.250 kg pendientes'])
    expect(bulkRow.text()).toContain('$80.00 por kg')
    expect(wrapper.findAll('[data-testid="receipt-line"]')[0]!.text()).not.toContain('por kg')
  })
  it('reads the cost field as «Costo por kg» behind ▾', async () => {
    const wrapper = mountForm()
    await wrapper.findAll('[data-testid="line-toggle-detail"]')[1]!.trigger('click')
    expect(wrapper.get('[data-testid="line-detail"]').text()).toContain('Costo por kg (MXN)')
  })
  it('shows a kg result and refuses more than 3 decimals', async () => {
    const wrapper = mountForm()
    const input = () => wrapper.findAll('[data-testid="line-quantity"]')[1]!
    await input().setValue('1')
    expect(wrapper.text()).toContain('Faltan 0.250 kg')
    await input().setValue('1.2345')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.text()).toContain('Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales (por ejemplo 1.250).')
  })
  it('emits the body with kg for the bulk line and the same integer body for the unit line', async () => {
    const wrapper = mountForm()
    await wrapper.findAll('[data-testid="line-quantity"]')[1]!.setValue('1.1')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('form').trigger('submit')
    const [body] = wrapper.emitted('submit')![0] as [CreateReceiptInput]
    expect(body.lines).toEqual([
      { orderLineId: 'l-1', productId: 'p-1', variantId: null, quantity: 4, unitCost: { amount: '10.00', taxBasis: 'EXCLUDES_TAX' } },
      { orderLineId: 'l-k', productId: 'p-k', variantId: null, quantity: 1.1, unitCost: { amount: '80.00', taxBasis: 'EXCLUDES_TAX' } },
    ])
  })
  it('adds a bulk product to a direct purchase with an empty kg field', async () => {
    picker.items = [{ id: 'p-d', name: 'Alpiste granel', type: 'PRODUCT', unit: 'KILOGRAMO', hasVariants: false, useStock: true, useLotsAndExpirations: false, soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' }]
    const wrapper = mountForm({ order: null })
    await wrapper.get('[data-testid="receipt-empty-search"]').trigger('click')
    await wrapper.get('.ref-picker[data-label="Elegir producto"] .ref-item').trigger('click')
    expect(wrapper.get('[data-testid="line-quantity-unit"]').text()).toBe('kg')
    await wrapper.get('[data-testid="line-quantity"]').setValue('1.250')
    expect(wrapper.get('.rc-total').text()).toContain('1 producto a granel · total estimado')
    expect(wrapper.get('.rc-total').text()).not.toContain('0 piezas')
    await wrapper.get('[data-testid="line-amount"]').setValue('80')
    await pick(wrapper, 'Impuestos', 'EXCLUDES_TAX')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('.ref-picker[data-label="Elegir proveedor"] .ref-item').trigger('click')
    await wrapper.get('form').trigger('submit')
    const [body] = wrapper.emitted('submit')![0] as [CreateReceiptInput]
    expect(body.lines).toEqual([{ orderLineId: null, productId: 'p-d', variantId: null, quantity: 1.25, unitCost: { amount: '80', taxBasis: 'EXCLUDES_TAX' } }])
  })
})
