import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import PurchaseOrderForm from '../PurchaseOrderForm.vue'
import OrderReferencePicker from '../OrderReferencePicker.vue'
import OrderIssueChecklist from '../OrderIssueChecklist.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import PurchaseOrderLine from '../PurchaseOrderLine.vue'
import type { PurchaseOrder } from '../../interfaces/purchase-order.types'
vi.mock('@/features/procurement/suppliers/composables/useSuppliers', () => ({ useSuppliers: () => ({ search: shallowRef(''), items: shallowRef([]), hasNext: shallowRef(false), hasPrevious: shallowRef(false), isFetching: shallowRef(false), error: shallowRef(null), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }))
// The picker page is read when an option is chosen, so a plain holder is enough for the product list.
const catalog = vi.hoisted(() => ({ products: [] as unknown[] }))
vi.mock('../../composables/usePurchaseOrderProducts', () => {
  const list = () => ({ search: shallowRef(''), items: shallowRef([]), hasNext: shallowRef(false), hasPrevious: shallowRef(false), isFetching: shallowRef(false), error: shallowRef(null), next: vi.fn(), back: vi.fn(), refresh: vi.fn() })
  return { usePurchaseOrderProducts: () => ({ ...list(), items: { get value() { return catalog.products } } }), usePurchaseOrderVariants: list }
})
const costs = vi.hoisted(() => ({ currentCost: vi.fn() }))
vi.mock('../../api/purchase-orders.api', () => ({ purchaseOrdersApi: costs }))
const context = { userId: 'u', tenantId: 't', ready: true, canReadProduct: true, canReadSupplier: true }
const stubs = { UIcon: true }
const saved: PurchaseOrder = {
  id: 'order-id', version: 3, status: 'DRAFT', supplierId: 'supplier-id', note: 'Reposición', location: { detail: 'Bodega 3' },
  lines: [
    { lineId: 'line-1', productId: 'p1', variantId: null, orderedQuantity: '12', informedUnitCost: { amount: '780.50', currency: 'MXN', unit: 'BOLSA', taxBasis: 'EXCLUDES_TAX' } },
    { lineId: 'line-2', productId: 'p2', variantId: null, orderedQuantity: '24', informedUnitCost: null },
  ],
  createdAt: '', updatedAt: '2026-11-03T20:43:00Z', supplierDisplaySnapshot: { id: 'supplier-id', displayName: 'Distribuidora', status: 'ACTIVE' },
  lineDisplaySnapshots: [{ lineId: 'line-1', productName: 'Croquetas', variantName: null, unit: 'BOLSA' }, { lineId: 'line-2', productName: 'Collar ajustable', variantName: null, unit: 'UNIDAD' }],
  lineSubtotals: [{ lineId: 'line-1', subtotal: { amount: '9366.00', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' } }, { lineId: 'line-2', subtotal: null }],
  locationSnapshot: { tenantId: 't', tenantName: 'Sucursal', detail: 'Bodega 3' },
  validation: { issues: [{ path: '/lines/1/informedUnitCost/amount', code: 'COST_AMOUNT_REQUIRED' }, { path: '/lines/1/informedUnitCost/taxBasis', code: 'COST_TAX_BASIS_REQUIRED' }] },
  supplierCurrentVersion: 7, referenceToken: 'opaque', canConfirm: false, confirmedAt: null, confirmedBy: null, cancelledAt: null, cancelledBy: null,
}
const mountForm = (initial: PurchaseOrder | null = null, extra: Record<string, unknown> = {}) => mount(PurchaseOrderForm, { props: { initial, context, ...extra }, global: { stubs }, attachTo: document.body })

describe('draft form', () => {
  it('binds supplier selection and server search through a single searchable control', async () => {
    const wrapper = mount(PurchaseOrderForm, { props: { initial: null, context }, global: { stubs: { OrderReferencePicker: true } } })
    const picker = wrapper.getComponent(OrderReferencePicker)
    expect(wrapper.find('input[placeholder="Buscar proveedor activo..."]').exists()).toBe(false)
    expect(wrapper.find('select[data-testid="order-supplier"]').exists()).toBe(false)
    picker.vm.$emit('update:modelValue', { id: 'supplier', label: 'Proveedor activo' })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ supplierId: 'supplier' })
  })
  it('saves an incomplete order and tracks unsaved changes without silently resetting', async () => {
    const wrapper = mountForm()
    await wrapper.get('textarea').setValue('Una nota')
    expect(wrapper.emitted('dirty')?.slice(-1)[0]).toEqual([true])
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]).toEqual([{ supplierId: null, note: 'Una nota', location: { detail: null }, lines: [] }])
    expect(wrapper.get('textarea').element.value).toBe('Una nota')
    wrapper.unmount()
  })
  it('blocks oversized notes locally but leaves server diagnostics nonblocking', async () => {
    const wrapper = mountForm()
    await wrapper.get('textarea').setValue('a'.repeat(2001))
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.text()).toContain('2000 caracteres')
    wrapper.unmount()
  })
  it('exposes a stable form id so the footer can submit it from outside', () => {
    const wrapper = mountForm()
    expect(wrapper.get('form').attributes('id')).toBe('purchase-order-form')
    expect(wrapper.get('form').classes()).toContain('order-form')
    wrapper.unmount()
  })
  it('no longer carries a Cerrar or Guardar button: the header closes and the footer saves', () => {
    const wrapper = mountForm()
    expect(wrapper.findAll('button').map(button => button.text())).not.toContain('Guardar borrador')
    expect(wrapper.findAll('button').map(button => button.text())).not.toContain('Cerrar')
    expect(wrapper.emitted('cancel')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('text diet', () => {
  it('ships no permanent help paragraphs or character limits', () => {
    const wrapper = mountForm(saved)
    for (const copy of ['Puedes guardar el borrador incompleto', 'Hasta 2000 caracteres', 'Hasta 500 caracteres', 'Proveedor archivado. Puedes conservarlo']) expect(wrapper.text()).not.toContain(copy)
    expect(wrapper.find('.order-help').exists()).toBe(false)
    wrapper.unmount()
  })
  it('shows the note counter only from 90% of the limit, then warns, then flags the limit', async () => {
    const wrapper = mountForm()
    expect(wrapper.find('.order-counter').exists()).toBe(false)
    await wrapper.get('textarea').setValue('a'.repeat(1799))
    expect(wrapper.find('.order-counter').exists()).toBe(false)
    await wrapper.get('textarea').setValue('a'.repeat(1850))
    const counter = wrapper.get('.order-counter')
    expect(counter.text()).toBe('1,850 / 2,000')
    expect(counter.attributes('aria-live')).toBe('polite')
    expect(counter.classes()).not.toContain('is-limit')
    await wrapper.get('textarea').setValue('a'.repeat(2000))
    expect(wrapper.get('.order-counter').classes()).toContain('is-limit')
    wrapper.unmount()
  })
  it('shows the location counter from 450 of 500', async () => {
    const wrapper = mountForm()
    const input = wrapper.get('input[type="text"]')
    await input.setValue('a'.repeat(449))
    expect(wrapper.find('.order-counter').exists()).toBe(false)
    await input.setValue('a'.repeat(450))
    expect(wrapper.get('.order-counter').text()).toBe('450 / 500')
    wrapper.unmount()
  })
  it('puts supplier and location detail in two columns, then the note below', () => {
    const wrapper = mountForm(saved)
    const grid = wrapper.get('.order-grid')
    expect(grid.text()).toContain('Proveedor')
    expect(grid.text()).toContain('Detalle de ubicación')
    expect(grid.text()).not.toContain('Nota')
    const note = wrapper.get('textarea').element
    expect(grid.element.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    wrapper.unmount()
  })
})

describe('issue checklist', () => {
  it('lists the server pending items once, above the fields, and never repeats them per field', () => {
    const wrapper = mountForm(saved)
    const checklist = wrapper.getComponent(OrderIssueChecklist)
    expect(checklist.props('items').map((item: { message: string }) => item.message)).toEqual(['Falta el costo'])
    expect(wrapper.findAll('.order-check-message')).toHaveLength(1)
    expect(wrapper.find('.order-line-edit').exists()).toBe(false)
    expect(wrapper.findAll('.order-checklist button.order-check-link')).toHaveLength(1)
    expect(wrapper.get('form').element.firstElementChild).toBe(checklist.element)
    wrapper.unmount()
  })
  it('does not render for a new order, which has nothing validated yet', () => {
    const wrapper = mountForm()
    expect(wrapper.findComponent(OrderIssueChecklist).exists()).toBe(false)
    wrapper.unmount()
  })
  it('tells the checklist about unsaved changes and the server canConfirm', async () => {
    const wrapper = mountForm({ ...saved, validation: { issues: [] }, canConfirm: true })
    expect(wrapper.getComponent(OrderIssueChecklist).props()).toMatchObject({ dirty: false, ready: true })
    await wrapper.get('textarea').setValue('cambio')
    expect(wrapper.getComponent(OrderIssueChecklist).props('dirty')).toBe(true)
    wrapper.unmount()
  })
  it('opens the flagged line and focuses its missing field when the link is used', async () => {
    const wrapper = mountForm(saved)
    expect(wrapper.find('[data-testid="line-amount"]').exists()).toBe(false)
    await wrapper.get('button.order-check-link').trigger('click')
    await nextTick(); await nextTick()
    const amount = wrapper.get('[data-testid="line-amount"]')
    expect(document.activeElement).toBe(amount.element)
    expect(amount.attributes('aria-invalid')).toBe('true')
    wrapper.unmount()
  })
  it('points the checklist link at a line that the user already removed as unavailable', async () => {
    const wrapper = mountForm(saved)
    const removable = wrapper.findAll('.order-line-group')[1]!
    removable.getComponent(RowActionsMenu).vm.$emit('select', 'remove')
    await nextTick()
    expect(wrapper.find('button.order-check-link').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('lines section', () => {
  it('renders compact rows with a table header, the heading count and an outline Agregar renglón', () => {
    const wrapper = mountForm(saved)
    expect(wrapper.get('.order-section-heading h2').text()).toBe('Renglones · 2')
    expect(wrapper.findAll('.order-line-group')).toHaveLength(2)
    expect(wrapper.get('.order-lines-head').text()).toContain('Costo unit.')
    expect(wrapper.findAll('button').map(button => button.text())).toContain('Agregar renglón')
    wrapper.unmount()
  })
  // COMPRAS-04: subtotals and the order total follow what is typed, before saving.
  it('recomputes the line subtotal live as quantity and cost are typed, and reads a dash while one is missing or malformed', async () => {
    const wrapper = mountForm(saved)
    const subtotal = () => wrapper.findAll('[data-testid="line-subtotal"]')[0]!.text()
    expect(subtotal()).toBe('$9,366.00')
    await wrapper.get('button.order-line-toggle').trigger('click')
    await wrapper.get('[data-testid="line-quantity"]').setValue('13')
    expect(subtotal()).toBe('$10,146.50')
    await wrapper.get('[data-testid="line-amount"]').setValue('28.3333')
    expect(subtotal()).toBe('$368.33')
    await wrapper.get('[data-testid="line-amount"]').setValue('7,80')
    expect(subtotal()).toBe('—')
    wrapper.unmount()
  })
  it('shows the order total per tax basis and says which incomplete lines it leaves out', async () => {
    const wrapper = mountForm(saved)
    const totals = () => wrapper.get('[data-testid="order-totals"]').text()
    expect(totals()).toContain('Total')
    expect(totals()).toContain('$9,366.00 sin imp.')
    expect(totals()).toContain('No incluye 1 renglón incompleto')
    await wrapper.get('button.order-line-toggle').trigger('click')
    await wrapper.get('[data-testid="line-quantity"]').setValue('10')
    expect(totals()).toContain('$7,805.00 sin imp.')
    wrapper.unmount()
  })
  it('has no total while the order has no lines', () => {
    expect(mountForm().find('[data-testid="order-totals"]').exists()).toBe(false)
  })
  it('opens the lines with local errors when saving is refused', async () => {
    const wrapper = mountForm(saved)
    await wrapper.get('button.order-line-toggle').trigger('click')
    await wrapper.get('[data-testid="line-quantity"]').setValue('doce')
    await wrapper.get('button.order-line-done').trigger('click')
    expect(wrapper.find('[data-testid="line-quantity"]').exists()).toBe(false)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    await nextTick()
    expect(wrapper.find('[data-testid="line-quantity"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Escribe una cantidad positiva')
    wrapper.unmount()
  })
})

describe('mobile form', () => {
  it('names the checklist link "Ver renglón" on mobile, keeping the product in its accessible name', () => {
    const wrapper = mountForm(saved, { mobile: true })
    const link = wrapper.get('button.order-check-link')
    expect(link.text()).toBe('Ver renglón')
    expect(link.attributes('aria-label')).toMatch(/^Ir a /)
    wrapper.unmount()
  })
  it('collapses location and note into one "Nota y ubicación" row that summarizes the location', () => {
    const wrapper = mountForm(saved, { mobile: true })
    const more = wrapper.get('details.order-more')
    expect(more.attributes('open')).toBeUndefined()
    expect(more.get('summary').text()).toContain('Nota y ubicación')
    expect(more.get('summary').text()).toContain('Bodega 3')
    expect(more.find('textarea').exists()).toBe(true)
    expect(wrapper.find('.order-grid').exists()).toBe(false)
    wrapper.unmount()
  })
  it('keeps the supplier outside the collapsed row, full width', () => {
    const wrapper = mountForm(saved, { mobile: true })
    expect(wrapper.get('details.order-more').text()).not.toContain('Proveedor')
    expect(wrapper.text()).toContain('Proveedor')
    wrapper.unmount()
  })
  it('opens the row when saving is refused because of the note or the location', async () => {
    const wrapper = mountForm(saved, { mobile: true })
    await wrapper.get('textarea').setValue('a'.repeat(2001))
    await wrapper.get('form').trigger('submit')
    await nextTick()
    expect(wrapper.get('details.order-more').attributes('open')).toBeDefined()
    expect(wrapper.text()).toContain('2000 caracteres')
    wrapper.unmount()
  })
  it('keeps the two-column grid on desktop and no collapsed row', () => {
    const wrapper = mountForm(saved)
    expect(wrapper.find('details.order-more').exists()).toBe(false)
    expect(wrapper.find('.order-grid').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('picking products', () => {
  const peine = { id: 'peine', name: 'Peine Antipulgas Metálico', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true }
  beforeEach(() => { costs.currentCost.mockReset(); costs.currentCost.mockResolvedValue({ amount: '31.00', taxBasis: 'EXCLUDES_TAX' }) })
  const pick = async (wrapper: ReturnType<typeof mountForm>, product: typeof peine) => {
    catalog.products = [product]
    const picker = wrapper.findAllComponents(OrderReferencePicker).find(item => item.props('placeholder') === 'Seleccionar producto')!
    picker.vm.$emit('update:modelValue', { id: product.id, label: product.name })
    await flushPromises()
  }
  const addLine = async (wrapper: ReturnType<typeof mountForm>) => { await wrapper.findAll('button').find(button => button.text() === 'Agregar renglón')!.trigger('click') }
  // D30 / COMPRAS-22: the server's current cost is proposed on the line.
  it('proposes the product current cost on a new line', async () => {
    const wrapper = mountForm()
    await addLine(wrapper)
    await pick(wrapper, peine)
    expect(costs.currentCost).toHaveBeenCalledWith('peine', null, expect.any(AbortSignal))
    expect((wrapper.get('[data-testid="line-amount"]').element as HTMLInputElement).value).toBe('31.00')
    expect(wrapper.get('[data-testid="line-catalog-cost"]').text()).toContain('$31.00 sin imp.')
    wrapper.unmount()
  })
  it('asks again for the picked variant and replaces a cost that is still the proposal', async () => {
    const wrapper = mountForm()
    await addLine(wrapper)
    await pick(wrapper, peine)
    costs.currentCost.mockResolvedValue({ amount: '45.00', taxBasis: 'EXCLUDES_TAX' })
    const line = wrapper.getComponent(PurchaseOrderLine)
    line.vm.$emit('update:modelValue', { ...line.props('modelValue'), variantId: 'grande', variantName: 'Grande' })
    await flushPromises()
    expect(costs.currentCost).toHaveBeenLastCalledWith('peine', 'grande', expect.any(AbortSignal))
    expect((wrapper.get('[data-testid="line-amount"]').element as HTMLInputElement).value).toBe('45.00')
    wrapper.unmount()
  })
  it('never overwrites a cost typed before the proposal arrives', async () => {
    let answer: (value: unknown) => void = () => {}
    costs.currentCost.mockReturnValue(new Promise(resolve => { answer = resolve }))
    const wrapper = mountForm()
    await addLine(wrapper)
    await pick(wrapper, peine)
    await wrapper.get('[data-testid="line-amount"]').setValue('29.50')
    answer({ amount: '31.00', taxBasis: 'EXCLUDES_TAX' })
    await flushPromises()
    expect((wrapper.get('[data-testid="line-amount"]').element as HTMLInputElement).value).toBe('29.50')
    expect(wrapper.get('[data-testid="line-catalog-cost"]').text()).toContain('$31.00 sin imp.')
    wrapper.unmount()
  })
  it('leaves the cost empty when the current cost cannot be read', async () => {
    costs.currentCost.mockRejectedValue(new Error('404'))
    const wrapper = mountForm()
    await addLine(wrapper)
    await pick(wrapper, peine)
    expect((wrapper.get('[data-testid="line-amount"]').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })
  // COMPRAS-14
  it('keeps the quantity when Cambiar producto picks a product whose unit admits it', async () => {
    const wrapper = mountForm(saved)
    wrapper.findAllComponents(RowActionsMenu)[1]!.vm.$emit('select', 'replace')
    await nextTick()
    await pick(wrapper, peine)
    expect(wrapper.findAll('.order-line-qty')[1]!.text()).toBe('24 unidades')
    expect(wrapper.find('[data-testid="replace-notice"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('says so when Cambiar producto had to clear a quantity the new unit does not admit', async () => {
    const wrapper = mountForm({ ...saved, lines: [saved.lines[0]!, { ...saved.lines[1]!, orderedQuantity: '2.5' }] })
    wrapper.findAllComponents(RowActionsMenu)[1]!.vm.$emit('select', 'replace')
    await nextTick()
    await pick(wrapper, peine)
    expect(wrapper.get('[data-testid="replace-notice"]').text()).toBe('Se borró la cantidad del renglón 2 porque «Unidad» solo admite cantidades enteras.')
    wrapper.unmount()
  })
})

// COMPRAS-18
describe('accessible names and help', () => {
  it('names the supplier and product pickers in Spanish', async () => {
    const wrapper = mountForm()
    const labels = () => wrapper.findAllComponents(OrderReferencePicker).map(picker => picker.props('label'))
    expect(labels()).toEqual(['Elegir proveedor'])
    await wrapper.findAll('button').find(button => button.text() === 'Agregar renglón')!.trigger('click')
    expect(labels()).toEqual(['Elegir proveedor', 'Elegir producto'])
    wrapper.unmount()
  })
  // Text diet: no permanent help paragraph; an example placeholder and a description for assistive tech.
  it('explains what the location detail and the note are for without a visible help paragraph', () => {
    const wrapper = mountForm()
    const location = wrapper.get('input[aria-describedby="order-location-help"]')
    expect(location.attributes('placeholder')).toBe('Ej. Bodega 2')
    expect(wrapper.get('#order-location-help').classes()).toContain('sr-only')
    expect(wrapper.get('#order-location-help').text()).toBe('Dónde se recibe la mercancía dentro de la sucursal, por ejemplo «Bodega 2».')
    expect(wrapper.get('textarea').attributes('aria-describedby')).toBe('order-note-help')
    expect(wrapper.get('#order-note-help').text()).toBe('Para uso interno; ayuda a reconocer la orden en la lista.')
    wrapper.unmount()
  })
})
