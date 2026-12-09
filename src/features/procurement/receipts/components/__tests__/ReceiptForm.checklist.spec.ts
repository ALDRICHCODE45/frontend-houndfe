import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptForm from '../ReceiptForm.vue'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import type { CreateReceiptInput } from '../../interfaces/goods-receipt.types'

// Design 01 «Lista de verificación» and 04 «Móvil y estados» (odd/tasks/po-receiving.md T5, S7).
const viewport = vi.hoisted(() => ({ mobile: { value: false } }))
vi.mock('@vueuse/core', async importOriginal => {
  const { shallowRef } = await import('vue')
  viewport.mobile = shallowRef(false)
  return { ...await importOriginal<typeof import('@vueuse/core')>(), useBreakpoints: () => ({ smaller: () => viewport.mobile }) }
})
const picker = vi.hoisted(() => ({ items: [] as unknown[], search: { value: '' } }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  const list = () => {
    const search = shallowRef('')
    picker.search = search
    return { search, items: computed(() => picker.items), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }
  }
  return { usePurchaseOrderProducts: list, usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/suppliers/composables/useSuppliers', async () => {
  const { shallowRef } = await import('vue')
  return { useSuppliers: () => ({ search: shallowRef(''), items: shallowRef([{ id: 'varios', displayName: 'VARIOS' }]), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }
})
const costs = vi.hoisted(() => ({ byProduct: {} as Record<string, { amount: string; taxBasis: string } | null> }))
vi.mock('@/features/procurement/purchase-orders/api/purchase-orders.api', () => ({
  purchaseOrdersApi: { currentCost: vi.fn(async (productId: string) => costs.byProduct[productId] ?? null) },
}))
const productsApi = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('@/features/procurement/purchase-orders/api/purchase-order-products.api', () => ({ purchaseOrderProductsApi: productsApi }))

const combo = (cls: string) => ({ props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: `<div class="${cls}" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit('update:modelValue', item.value)">{{ item.label }}</button></div>` })
const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  FormField: { props: ['label'], template: '<div><span>{{ label }}</span><slot/></div>' },
  HfCombobox: combo('combo'),
  HfSegmented: { props: ['modelValue', 'items', 'label', 'columns'], emits: ['update:modelValue'], template: `<div class="combo" :data-label="label" :data-value="modelValue" :data-columns="columns"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit('update:modelValue', item.value)">{{ item.label }}</button></div>` },
  OrderReferencePicker: { props: ['modelValue', 'items', 'label', 'autoOpen'], emits: ['update:modelValue'], template: '<div class="ref-picker" :data-label="label" :data-open="String(Boolean(autoOpen))"><button v-for="item in items" :key="item.id" type="button" class="ref-item" @click="$emit(\'update:modelValue\', item)">{{ item.label }}</button></div>' },
  OrderTotals: true,
  AppResponsiveDrawer: { props: ['open', 'title'], template: '<div v-if="open" data-testid="sheet" :data-title="title"><slot name="body"/><slot name="footer"/></div>' },
  ReceiptDateField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}
const context = { userId: 'u', tenantId: 't', ready: true, canReadProduct: true, canReadSupplier: true }
const line = (id: string, ordered: string, received: string, amount: string, lots = false) => ({
  lineId: id, productId: `p-${id}`, variantId: null, orderedQuantity: ordered, informedUnitCost: { amount, currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' },
  receivedQuantity: received, pendingQuantity: String(Number(ordered) - Number(received)), closedQuantity: '0', useLotsAndExpirations: lots,
})
const order = {
  id: 'order-1', version: 2, status: 'PARTIALLY_RECEIVED', supplierId: 'supplier-1',
  supplierDisplaySnapshot: { id: 'supplier-1', displayName: 'Accesorios y Juguetes Patitas', status: 'ACTIVE' },
  lines: [line('arena', '48', '20', '39.90'), line('catit', '18', '0', '120.00'), line('amox', '30', '0', '86.50', true), line('arnes', '12', '0', '145.00')],
  lineDisplaySnapshots: [
    { lineId: 'arena', productName: 'Arena aglutinante para gato Ever Clean 9 kg', variantName: null, unit: 'UNIDAD' },
    { lineId: 'catit', productName: 'Arenero cubierto para gato Catit', variantName: null, unit: 'UNIDAD' },
    { lineId: 'amox', productName: 'Antibiótico Veterinario Amoxicilina 250 mg', variantName: null, unit: 'UNIDAD' },
    { lineId: 'arnes', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano', unit: 'UNIDAD' },
  ],
} as unknown as PurchaseOrder
const noteSettings = { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST' } as const
async function mountForm(props: Record<string, unknown> = {}) {
  const wrapper = mount(ReceiptForm, { props: { order, context, settings: noteSettings, ...props }, global: { stubs }, attachTo: document.body })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof mountForm>>
const rows = (wrapper: Wrapper) => wrapper.findAll('[data-testid="receipt-line"]')
const quantities = (wrapper: Wrapper) => wrapper.findAll('[data-testid="line-quantity"]').map(input => (input.element as HTMLInputElement).value)
const expanded = (wrapper: Wrapper) => rows(wrapper).map(row => row.attributes('data-expanded'))
const results = (wrapper: Wrapper) => wrapper.findAll('[data-testid="line-result"]').map(badge => badge.text())
const pick = (wrapper: Wrapper, label: string, value: string) => wrapper.get(`.combo[data-label="${label}"] .combo-item[data-value="${value}"]`).trigger('click')

beforeEach(() => {
  viewport.mobile.value = false
  picker.items = []
  costs.byProduct = { 'p-arena': { amount: '275.40', taxBasis: 'EXCLUDES_TAX' }, 'p-catit': { amount: '120.00', taxBasis: 'EXCLUDES_TAX' }, 'p-amox': { amount: '86.50', taxBasis: 'EXCLUDES_TAX' }, 'p-arnes': { amount: '145', taxBasis: 'EXCLUDES_TAX' } }
  productsApi.list.mockReset()
  document.body.innerHTML = ''
})

describe('«Llega ahora» starts at what is pending', () => {
  it('prefills every order line with its pending quantity, says so, and offers «Empezar en cero»', async () => {
    const wrapper = await mountForm()
    expect(rows(wrapper)).toHaveLength(4)
    expect(quantities(wrapper)).toEqual(['28', '18', '30', '12'])
    expect(wrapper.get('[data-testid="receipt-quick-message"]').text()).toContain('Supusimos que llegó todo lo pendiente')
    expect(wrapper.get('[data-testid="receipt-all-in"]').attributes('disabled')).toBeDefined()
    expect(results(wrapper)).toEqual(['Completo', 'Completo', 'Falta lote', 'Completo'])
  })
  it('«Empezar en cero» leaves every row at 0, «Todo llegó completo» puts the pending back', async () => {
    const wrapper = await mountForm()
    await wrapper.get('[data-testid="receipt-all-zero"]').trigger('click')
    expect(quantities(wrapper)).toEqual(['0', '0', '0', '0'])
    expect(results(wrapper)[0]).toBe('No llegó · faltan 28')
    expect(wrapper.get('[data-testid="receipt-quick-message"]').text()).toContain('4 productos con cantidad distinta a lo pendiente')
    await wrapper.get('[data-testid="receipt-all-in"]').trigger('click')
    expect(quantities(wrapper)).toEqual(['28', '18', '30', '12'])
  })
  it('leaves a row at 0 out of the body, keeping the body of the rows that arrive', async () => {
    const wrapper = await mountForm()
    await wrapper.get('[data-testid="receipt-all-zero"]').trigger('click')
    await wrapper.findAll('[data-testid="line-step-up"]')[1]!.trigger('click')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('form').trigger('submit')
    const [body] = wrapper.emitted('submit')![0] as [CreateReceiptInput]
    expect(body).toEqual({ orderId: 'order-1', supplierId: 'supplier-1', payment: { status: 'PAID' }, lines: [{ orderLineId: 'catit', productId: 'p-catit', variantId: null, quantity: 1, unitCost: { amount: '120.00', taxBasis: 'EXCLUDES_TAX' } }] })
  })
  it('refuses a receipt where every row is at 0', async () => {
    const wrapper = await mountForm()
    await wrapper.get('[data-testid="receipt-all-zero"]').trigger('click')
    await pick(wrapper, 'Pago', 'PAID')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.text()).toContain('Todos los productos están en cero: indica cuántas piezas llegaron.')
  })
})

describe('rows that need attention open by themselves', () => {
  it('opens the cost change and the lot rows and keeps the others behind ▾', async () => {
    const wrapper = await mountForm()
    expect(expanded(wrapper)).toEqual(['true', 'false', 'true', 'false'])
    expect(wrapper.findAll('[data-testid="line-detail"]')).toHaveLength(2)
    await wrapper.findAll('[data-testid="line-toggle-detail"]')[1]!.trigger('click')
    expect(expanded(wrapper)[1]).toBe('true')
    expect(wrapper.findAll('[data-testid="line-toggle-detail"]')[1]!.attributes('aria-expanded')).toBe('true')
  })
  it('opens a row when it starts receiving more than pending, asking for the note', async () => {
    const wrapper = await mountForm()
    await wrapper.findAll('[data-testid="line-step-up"]')[3]!.trigger('click')
    expect(quantities(wrapper)[3]).toBe('13')
    expect(expanded(wrapper)[3]).toBe('true')
    expect(results(wrapper)[3]).toBe('Sobra 1 · nota')
    expect(wrapper.find('[data-testid="line-over-note"]').exists()).toBe(true)
  })
  it('shows the cost change against the current cost, as «$275.40 → $39.90 (−85.5 %)»', async () => {
    const wrapper = await mountForm()
    const change = wrapper.findAll('[data-testid="line-cost-change"]')
    expect(change[0]!.text()).toContain('$275.40 → $39.90 (−85.5 %)')
    expect(change[1]!.text()).toContain('Costo sin cambio')
    await pick(wrapper, 'Política de costo de la recepción', 'KEEP')
    expect(wrapper.findAll('[data-testid="line-cost-change"]')[0]!.text()).toContain('se conserva')
  })
})

describe('sticky footer summary', () => {
  it('counts complete rows, missing pieces and cost changes, and links what blocks', async () => {
    const wrapper = await mountForm()
    await wrapper.findAll('[data-testid="line-step-down"]')[1]!.trigger('click')
    const summary = wrapper.get('[data-testid="receipt-summary"]')
    expect(summary.text()).toContain('2 de 4 productos completos')
    expect(summary.text()).toContain('Falta mercancía en 1 producto')
    expect(summary.text()).toContain('Costo cambia en 1')
    const blockers = wrapper.findAll('[data-testid="summary-blocker"]')
    expect(blockers.map(item => item.text())).toEqual(['Captura el lote de Antibiótico Veterinario Amoxicilina 250 mg'])
    await wrapper.findAll('[data-testid="line-toggle-detail"]')[2]!.trigger('click')
    expect(expanded(wrapper)[2]).toBe('false')
    await blockers[0]!.trigger('click'); await flushPromises()
    expect(expanded(wrapper)[2]).toBe('true')
    expect(document.activeElement?.getAttribute('data-testid')).toBe('lot-number')
  })
})

describe('scan or search to add one', () => {
  it('adds one to the row whose name matches, ignoring case and accents', async () => {
    const wrapper = await mountForm()
    const scan = wrapper.get('[data-testid="receipt-scan"]')
    await scan.setValue('arnes')
    await scan.trigger('keydown', { key: 'Enter' })
    expect(quantities(wrapper)[3]).toBe('13')
    expect((scan.element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-testid="receipt-scan-status"]').text()).toContain('13')
  })
  it('looks up a barcode in the catalog and adds one to the order line of that product', async () => {
    productsApi.list.mockResolvedValue([{ id: 'p-catit', name: 'Arenero cubierto para gato Catit', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, useLotsAndExpirations: false }])
    const wrapper = await mountForm()
    const scan = wrapper.get('[data-testid="receipt-scan"]')
    await scan.setValue('7501234567890')
    await scan.trigger('keydown', { key: 'Enter' }); await flushPromises()
    expect(productsApi.list).toHaveBeenCalledWith({ search: '7501234567890', page: 1, limit: 5 }, expect.any(AbortSignal))
    expect(quantities(wrapper)[1]).toBe('19')
  })
  it('opens the product search with the text when nothing on the receipt matches', async () => {
    productsApi.list.mockResolvedValue([])
    const wrapper = await mountForm()
    const scan = wrapper.get('[data-testid="receipt-scan"]')
    await scan.setValue('collar')
    await scan.trigger('keydown', { key: 'Enter' }); await flushPromises()
    expect(picker.search.value).toBe('collar')
    expect(wrapper.find('.ref-picker[data-label="Elegir producto"]').exists()).toBe(true)
  })
})

describe('states of design 04', () => {
  const received = { ...order, status: 'RECEIVED', lines: order.lines.map(item => ({ ...item, receivedQuantity: item.orderedQuantity, pendingQuantity: '0' })) } as unknown as PurchaseOrder
  it('shows «Ya llegó todo» on a received order and «Recibir mercancía adicional» lists its lines at 0', async () => {
    const wrapper = await mountForm({ order: received })
    expect(wrapper.get('[data-testid="receipt-all-received"]').text()).toContain('Ya llegó todo lo de esta orden')
    expect(rows(wrapper)).toHaveLength(0)
    await wrapper.get('[data-testid="receipt-receive-additional"]').trigger('click')
    expect(quantities(wrapper)).toEqual(['0', '0', '0', '0'])
    expect(results(wrapper)).toEqual(['Sin pendiente', 'Sin pendiente', 'Sin pendiente', 'Sin pendiente'])
  })
  it('refuses an over-receipt under BLOCK, without a note, and offers to leave the pending', async () => {
    const wrapper = await mountForm({ settings: { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST' } })
    const up = wrapper.findAll('[data-testid="line-step-up"]')[0]!
    expect(up.attributes('disabled')).toBeDefined()
    await wrapper.findAll('[data-testid="line-quantity"]')[0]!.setValue('30')
    expect(results(wrapper)[0]).toBe('Sobran 2')
    expect(wrapper.find('[data-testid="line-over-note"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="summary-blocker"]').map(item => item.text())).toContain('Ajusta la cantidad de Arena aglutinante para gato Ever Clean 9 kg')
    await wrapper.get('[data-testid="line-leave-pending"]').trigger('click')
    expect(quantities(wrapper)[0]).toBe('28')
  })
  it('starts a direct purchase empty, asking to add what arrived', async () => {
    const wrapper = await mountForm({ order: null, settings: null })
    expect(wrapper.get('[data-testid="receipt-empty"]').text()).toContain('Agrega lo que llegó')
  })
})

describe('mobile 390', () => {
  beforeEach(() => { viewport.mobile.value = true })
  it('shows rows as cards with the summary on top, and payment and invoice as one row that opens a sheet', async () => {
    const wrapper = await mountForm()
    expect(wrapper.findAll('[data-testid="receipt-line-card"]')).toHaveLength(4)
    expect(wrapper.find('[role="table"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="receipt-summary"]').attributes('data-placement')).toBe('top')
    expect(wrapper.find('[data-testid="receipt-due-date"]').exists()).toBe(false)
    const row = wrapper.get('[data-testid="receipt-payment-row"]')
    expect(row.text()).toContain('Pago y factura')
    await row.trigger('click')
    expect(wrapper.get('[data-testid="sheet"]').attributes('data-title')).toBe('Pago y factura')
    await pick(wrapper, 'Pago', 'OWED')
    expect(wrapper.find('[data-testid="receipt-due-date"]').exists()).toBe(true)
  })
  it('opens the payment sheet from the blocker link after a failed attempt', async () => {
    const wrapper = await mountForm()
    await wrapper.get('[data-testid="lot-number"]').setValue('AMX-2611')
    await wrapper.get('[data-testid="lot-expiration"]').setValue('2027-06-30')
    await wrapper.get('form').trigger('submit')
    const link = wrapper.findAll('[data-testid="summary-blocker"]').find(item => item.text() === 'Indica si está pagada o por pagar')!
    await link.trigger('click')
    expect(wrapper.find('[data-testid="sheet"]').exists()).toBe(true)
  })
})

describe('polish after the live run (T5)', () => {
  const policyLabels = (wrapper: Wrapper) => wrapper.findAll('.combo[data-label="Política de costo del renglón"]')[0]!.findAll('.combo-item').map(item => item.text())
  it('names the four per-line cost policies short, explains the chosen one, and stacks them 2 × 2 on a phone', async () => {
    const wrapper = await mountForm()
    expect(policyLabels(wrapper)).toEqual(['Como la recepción', 'Último costo', 'Promedio', 'Conservar'])
    expect(wrapper.findAll('.combo[data-label="Política de costo del renglón"]')[0]!.attributes('data-columns')).toBeUndefined()
    expect(wrapper.get('[data-testid="line-cost-policy-hint"]').text()).toContain('Como la recepción: La de la sucursal (Último costo).')
    await pick(wrapper, 'Política de costo del renglón', 'WEIGHTED_AVERAGE')
    expect(wrapper.get('[data-testid="line-cost-policy-hint"]').text()).toBe('Costo promedio: Promedia el costo actual con el de esta compra según las existencias.')
    wrapper.unmount()
    viewport.mobile.value = true
    const phone = await mountForm()
    expect(phone.findAll('.combo[data-label="Política de costo del renglón"]')[0]!.attributes('data-columns')).toBe('2')
  })
  it('opens the product search at once from the empty direct purchase and moves focus to it', async () => {
    const wrapper = await mountForm({ order: null, settings: null })
    await wrapper.get('[data-testid="receipt-empty-search"]').trigger('click'); await flushPromises()
    const picker = wrapper.get('.ref-picker[data-label="Elegir producto"]')
    expect(picker.attributes('data-open')).toBe('true')
    expect(wrapper.get('[data-testid="receipt-product-picker"]').element.contains(document.activeElement)).toBe(true)
  })
  it('opens the product search the same way from «Agregar producto fuera de la orden»', async () => {
    const wrapper = await mountForm()
    await wrapper.get('[data-testid="receipt-add-product"]').trigger('click'); await flushPromises()
    expect(wrapper.get('.ref-picker[data-label="Elegir producto"]').attributes('data-open')).toBe('true')
    expect(wrapper.get('[data-testid="receipt-product-picker"]').element.contains(document.activeElement)).toBe(true)
  })
})

describe('order lines closed with shortfall', () => {
  // arena: 20 received, the other 28 closed; catit: pending; amox and arnes: received in full.
  const partial = {
    ...order, status: 'PARTIALLY_RECEIVED',
    lines: [
      { ...order.lines[0]!, receivedQuantity: '20', pendingQuantity: '0', closedQuantity: '28' },
      order.lines[1]!,
      { ...order.lines[2]!, receivedQuantity: '30', pendingQuantity: '0' },
      { ...order.lines[3]!, receivedQuantity: '12', pendingQuantity: '0' },
    ],
  } as unknown as PurchaseOrder
  const offered = (wrapper: Wrapper) => wrapper.findAll('.combo[data-label="Agregar renglón de la orden"] .combo-item').map(item => item.attributes('data-value'))
  it('does not offer a closed line when the branch blocks receiving more, nor when the policy is unknown', async () => {
    for (const settings of [{ overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST' }, null]) {
      const wrapper = await mountForm({ order: partial, settings })
      expect(offered(wrapper)).toEqual(['amox', 'arnes'])
      wrapper.unmount()
    }
  })
  // N4: closing cancelled the pending, so the line is not offered again even when the branch allows receiving more.
  it('never offers it, not even when the policy allows receiving more (with a note, or within the tolerance)', async () => {
    const note = await mountForm({ order: partial })
    expect(offered(note)).toEqual(['amox', 'arnes'])
    note.unmount()
    const tolerance = await mountForm({ order: partial, settings: { overReceiptPolicy: 'ALLOW_WITH_TOLERANCE', overReceiptTolerancePercent: 10, defaultCostPolicy: 'LAST_COST' } })
    expect(offered(tolerance)).toEqual(['amox', 'arnes'])
  })
})
