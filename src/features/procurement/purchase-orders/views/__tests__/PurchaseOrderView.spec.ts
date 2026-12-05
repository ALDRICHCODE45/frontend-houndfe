import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { readFileSync } from 'node:fs'
import { createMemoryHistory, createRouter } from 'vue-router'
import PurchaseOrderView from '../PurchaseOrderView.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import type { PurchaseOrder } from '../../interfaces/purchase-order.types'
const viewport = vi.hoisted(() => ({ mobile: { value: false } }))
vi.mock('@vueuse/core', async importOriginal => {
  const { shallowRef } = await import('vue')
  viewport.mobile = shallowRef(false)
  return { ...await importOriginal<typeof import('@vueuse/core')>(), useBreakpoints: () => ({ smaller: () => viewport.mobile }) }
})
const ask = vi.hoisted(() => vi.fn<(options: unknown) => Promise<boolean>>())
vi.mock('@/core/shared/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: ask }) }))
const grants = new Set<string>()
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ user: { id: 'u' }, currentTenantId: 't', authPhase: 'authenticated', permissionsLoaded: true, userCan: (action: string, subject: string) => grants.has(`${action}:${subject}`) }) }))
const state = vi.hoisted(() => ({ status: { value: undefined as string | undefined }, search: { value: '' } }))
vi.mock('../../composables/usePurchaseOrders', async () => {
  const { shallowRef } = await import('vue')
  state.status = shallowRef<string | undefined>(undefined)
  state.search = shallowRef('')
  return { usePurchaseOrders: () => ({ search: state.search, status: state.status, items: shallowRef([]), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn(), isLoading: shallowRef(false), isFetching: shallowRef(false), error: shallowRef(null) }) }
})
const workspace = vi.hoisted(() => ({ selected: null as unknown, open: null as unknown, transition: null as unknown, canConfirm: null as unknown, canCancel: null as unknown, message: null as unknown, dirty: null as unknown, requestTransition: null as unknown, confirmTransition: null as unknown, retry: null as unknown, uncertain: null as unknown, show: null as unknown, showThenTransition: null as unknown, requestDelete: null as unknown, close: null as unknown, deleteTarget: null as unknown }))
vi.mock('../../composables/usePurchaseOrderWorkspace', async () => {
  const { shallowRef, computed } = await import('vue')
  workspace.selected = shallowRef(null); workspace.open = shallowRef(false); workspace.transition = shallowRef(null); workspace.canConfirm = shallowRef(false); workspace.canCancel = shallowRef(false)
  workspace.message = shallowRef(''); workspace.dirty = shallowRef(false); workspace.uncertain = shallowRef(false); workspace.deleteTarget = shallowRef(null)
  workspace.requestTransition = vi.fn(); workspace.confirmTransition = vi.fn(); workspace.retry = vi.fn(); workspace.show = vi.fn(); workspace.showThenTransition = vi.fn(); workspace.requestDelete = vi.fn(); workspace.close = vi.fn()
  return { usePurchaseOrderWorkspace: () => ({ commands: { isPending: shallowRef(false), hasUncertainResult: workspace.uncertain }, selected: workspace.selected, open: workspace.open, editorOpen: workspace.open, deleteOpen: computed(() => (workspace.deleteTarget as { value: unknown }).value !== null), dirty: workspace.dirty, formKey: shallowRef(0), detailLoading: shallowRef(false), detailError: shallowRef(''), deleteTarget: workspace.deleteTarget, notice: shallowRef(''), locked: shallowRef(false), message: workspace.message, conflict: shallowRef(false), deleteRejected: shallowRef(false), canSave: shallowRef(true), transition: workspace.transition, transitionOpen: computed(() => workspace.transition !== null && (workspace.transition as { value: unknown }).value !== null), transitionRejected: shallowRef(false), canConfirm: workspace.canConfirm, canCancel: workspace.canCancel, requestTransition: workspace.requestTransition, confirmTransition: workspace.confirmTransition, retry: workspace.retry, show: workspace.show, showThenTransition: workspace.showThenTransition, requestDelete: workspace.requestDelete, create: vi.fn(), close: workspace.close, restoreInvoker: vi.fn(), restoreTransitionInvoker: vi.fn() }), ORDER_LEAVE_COPY: { description: 'Tienes cambios sin guardar en el borrador de la orden.' } }
})
const set = (name: keyof typeof workspace, value: unknown) => { (workspace[name] as { value: unknown }).value = value }
const order: PurchaseOrder = {
  id: 'order-id-9f2', version: 3, status: 'DRAFT', supplierId: 'supplier-id-77', note: null, location: { detail: null }, lines: [], createdAt: '', updatedAt: '',
  supplierDisplaySnapshot: { id: 'supplier-id-77', displayName: 'Distribuidora del Norte', status: 'ACTIVE' }, lineDisplaySnapshots: [], lineSubtotals: [],
  locationSnapshot: { tenantId: 't', tenantName: 'Sucursal Centro', detail: null }, validation: { issues: [] }, supplierCurrentVersion: 7, referenceToken: 'opaque-token', canConfirm: true,
  confirmedAt: null, confirmedBy: null, cancelledAt: null, cancelledBy: null,
}
const stubs = {
  Card: { template: '<div><slot/></div>' }, Button: { template: '<button><slot/></button>' }, Icon: true,
  Slideover: { props: ['open', 'title', 'description'], template: '<section v-if="open" role="dialog"><h2 class="sr-title">{{ title }}</h2><p class="sr-description">{{ description }}</p><slot name="content"/></section>' },
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open"><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body"/><slot name="footer"/></aside>' },
  PurchaseOrderForm: { template: '<form data-testid="draft-form"/>' },
  PurchaseOrderList: { props: ['canEdit', 'canDelete', 'canCreate', 'filtered', 'canConfirm', 'canCancel', 'activeFilterCount'], emits: ['clear-filters', 'open', 'confirm', 'cancel', 'discard'], template: '<div><slot name="filters"/><slot name="actions"/><span>{{canEdit}}/{{canDelete}}</span></div>' },
  ToolbarSelectFilter: { props: ['modelValue', 'items', 'label', 'portalClass', 'testId'], emits: ['update:modelValue'], template: '<div :data-testid="testId" :data-value="modelValue" :data-label="label" />' },
}
const mountView = () => mount(PurchaseOrderView, { global: { stubs }, attachTo: document.body })
beforeEach(() => {
  grants.clear(); grants.add('read:ProcurementPurchaseOrder')
  set('selected', null); set('open', false); set('transition', null); set('canConfirm', false); set('canCancel', false); set('message', ''); set('dirty', false); set('uncertain', false); set('deleteTarget', null)
  state.status.value = undefined; state.search.value = ''; viewport.mobile.value = false
  for (const name of ['show', 'showThenTransition', 'requestDelete', 'close'] as const) vi.mocked(workspace[name] as ReturnType<typeof vi.fn>).mockClear()
  vi.mocked(workspace.requestTransition as ReturnType<typeof vi.fn>).mockClear(); vi.mocked(workspace.confirmTransition as ReturnType<typeof vi.fn>).mockClear()
})
describe('draft view effective permissions', () => {
  it('allows continuing with read and update even without catalog reads', () => {
    grants.add('update:ProcurementPurchaseOrder')
    const wrapper = mountView()
    expect(wrapper.text()).toContain('true/false')
    expect(wrapper.find('[data-testid="create-order"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('requires create + both reference reads for new orders, deletion does not require update', () => {
    grants.add('delete:ProcurementPurchaseOrder'); grants.add('create:ProcurementPurchaseOrder')
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="create-order"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('false/true')
    wrapper.unmount()
    grants.add('read:Product'); grants.add('read:ProcurementSupplier')
    const allowed = mountView()
    expect(allowed.find('[data-testid="create-order"]').exists()).toBe(true)
    allowed.unmount()
  })
})
describe('order status filter', () => {
  const filter = (wrapper: ReturnType<typeof mountView>) => wrapper.getComponent(stubs.ToolbarSelectFilter)
  it('is the shared toolbar select, defaulting to every order with readable labels', () => {
    const wrapper = mountView()
    const select = filter(wrapper)
    expect(select.attributes('data-testid')).toBe('order-status-filter')
    expect(select.props('label')).toBe('Estado')
    expect(select.props('modelValue')).toBe('ALL')
    expect(select.props('items')).toEqual([{ label: 'Todas', value: 'ALL' }, { label: 'Borradores', value: 'DRAFT' }, { label: 'Confirmadas', value: 'CONFIRMED' }, { label: 'Canceladas', value: 'CANCELLED' }])
    expect(select.props('portalClass')).toContain('purchase-orders-portal')
    expect(wrapper.find('select').exists()).toBe(false)
    wrapper.unmount()
  })
  it('maps the choice to the single status value and Todas back to undefined', async () => {
    const wrapper = mountView()
    filter(wrapper).vm.$emit('update:modelValue', 'CONFIRMED')
    await wrapper.vm.$nextTick()
    expect(state.status.value).toBe('CONFIRMED')
    expect(filter(wrapper).props('modelValue')).toBe('CONFIRMED')
    filter(wrapper).vm.$emit('update:modelValue', 'ALL')
    await wrapper.vm.$nextTick()
    expect(state.status.value).toBeUndefined()
    wrapper.unmount()
  })
  it('ships no feature rule that pushes the filter onto a second toolbar row', () => {
    const css = readFileSync('src/features/procurement/purchase-orders/styles/purchase-orders-visual.css', 'utf8')
    expect(css).not.toMatch(/hf-toolbar-filters/)
    expect(css).not.toMatch(/grid-area/)
  })
  it('counts one active filter away from Todas and clears back to it', async () => {
    const wrapper = mountView()
    const list = () => wrapper.getComponent(stubs.PurchaseOrderList)
    expect(list().props('activeFilterCount')).toBe(0)
    state.status.value = 'DRAFT'
    await wrapper.vm.$nextTick()
    expect(list().props('activeFilterCount')).toBe(1)
    list().vm.$emit('clear-filters')
    await wrapper.vm.$nextTick()
    expect(state.status.value).toBeUndefined()
    expect(list().props('activeFilterCount')).toBe(0)
    wrapper.unmount()
  })
})
describe('empty and no-match wiring', () => {
  const list = (wrapper: ReturnType<typeof mountView>) => wrapper.getComponent(stubs.PurchaseOrderList)
  it('is "nada todavía" with no search or status, and "sin resultados" with either', async () => {
    const wrapper = mountView()
    expect(list(wrapper).props('filtered')).toBe(false)
    state.search.value = 'norte'
    await wrapper.vm.$nextTick()
    expect(list(wrapper).props('filtered')).toBe(true)
    state.search.value = ''
    state.status.value = 'DRAFT'
    await wrapper.vm.$nextTick()
    expect(list(wrapper).props('filtered')).toBe(true)
    wrapper.unmount()
  })
  it('clears the search and the status together from the no-match state', async () => {
    const wrapper = mountView()
    state.search.value = 'norte'
    state.status.value = 'CONFIRMED'
    list(wrapper).vm.$emit('clear-filters')
    await wrapper.vm.$nextTick()
    expect(state.search.value).toBe('')
    expect(state.status.value).toBeUndefined()
    wrapper.unmount()
  })
  it('offers creating only with the create permission, and hides the pager when there is one page', () => {
    grants.add('create:ProcurementPurchaseOrder'); grants.add('read:Product'); grants.add('read:ProcurementSupplier')
    const wrapper = mountView()
    expect(list(wrapper).props('canCreate')).toBe(true)
    expect(wrapper.find('.order-pagination').exists()).toBe(false)
    wrapper.unmount()
  })
})
describe('page header and list wiring', () => {
  it('has only the page title: no subtitle paragraph, no explanation of the screen', () => {
    const wrapper = mountView()
    expect(wrapper.get('h1').text()).toBe('Órdenes de compra')
    expect(wrapper.find('.hf-page-subtitle').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Guarda borradores')
    expect(wrapper.text()).not.toContain('No se modifican existencias')
    wrapper.unmount()
  })
  it('hands the list the confirm and cancel permissions next to edit and delete', () => {
    grants.add('create:ProcurementOrderConfirmation')
    const wrapper = mountView()
    const list = wrapper.getComponent(stubs.PurchaseOrderList)
    expect(list.props()).toMatchObject({ canConfirm: true, canCancel: false })
    wrapper.unmount()
  })
  it('opens an order from a row with the invoking element, and routes Confirmar… / Cancelar… to show-then-transition', () => {
    const wrapper = mountView()
    const list = wrapper.getComponent(stubs.PurchaseOrderList)
    const row = { id: 'o' }; const origin = document.createElement('button')
    list.vm.$emit('open', row, origin)
    expect(workspace.show).toHaveBeenCalledWith(row, false, origin)
    list.vm.$emit('confirm', row, origin)
    expect(workspace.showThenTransition).toHaveBeenCalledWith(row, 'confirm', origin)
    list.vm.$emit('cancel', row, origin)
    expect(workspace.showThenTransition).toHaveBeenCalledWith(row, 'cancel', origin)
    list.vm.$emit('discard', row)
    expect(workspace.requestDelete).toHaveBeenCalledWith(row)
    wrapper.unmount()
  })
})
describe('order editor by status', () => {
  it('shows a closed order read-only, titled by its status, with the supplier as the header title and no form or id', () => {
    set('selected', { ...order, status: 'CONFIRMED', canConfirm: false, confirmedAt: '2026-11-03T10:00:00Z', confirmedBy: { displayName: 'Ana Pérez' } }); set('open', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="draft-form"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-readonly"]').exists()).toBe(true)
    expect(wrapper.get('.sr-title').text()).toBe('Orden confirmada')
    expect(wrapper.get('h2.order-header-title').text()).toBe('Distribuidora del Norte')
    expect(wrapper.find('[data-testid="order-footer"]').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('order-id-9f2')
    set('selected', { ...order, status: 'CANCELLED', canConfirm: false })
    return wrapper.vm.$nextTick().then(() => { expect(wrapper.get('.sr-title').text()).toBe('Orden cancelada'); wrapper.unmount() })
  })
  it('keeps the form for drafts, with the draft title and the save footer', () => {
    grants.add('update:ProcurementPurchaseOrder')
    set('selected', order); set('open', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="draft-form"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="order-readonly"]').exists()).toBe(false)
    expect(wrapper.get('.sr-title').text()).toBe('Continuar borrador')
    expect(wrapper.get('[data-testid="order-footer"]').text()).toContain('Guardar borrador')
    wrapper.unmount()
  })
  it('titles a new order and offers the footer without a header primary', () => {
    grants.add('create:ProcurementPurchaseOrder'); grants.add('read:Product'); grants.add('read:ProcurementSupplier')
    set('open', true)
    const wrapper = mountView()
    expect(wrapper.get('h2.order-header-title').text()).toBe('Nueva orden')
    expect(wrapper.find('[data-testid="confirm-order"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-footer"]').text()).toContain('Sin guardar')
    wrapper.unmount()
  })
  it('does not claim a create-only user just saved a draft they only opened', () => {
    grants.add('create:ProcurementPurchaseOrder'); grants.add('read:Product'); grants.add('read:ProcurementSupplier')
    set('selected', order); set('open', true)
    const wrapper = mountView()
    expect(wrapper.get('.sr-description').text()).toContain('Solo lectura: no tienes permiso para editar este borrador.')
    expect(wrapper.text()).not.toContain('Borrador guardado')
    wrapper.unmount()
  })
  it('titles a draft opened without update permission as read-only, marks it in the header and skips the catalog-read save hint', () => {
    grants.add('create:ProcurementOrderConfirmation')
    set('selected', order); set('open', true)
    const wrapper = mountView()
    expect(wrapper.get('.sr-title').text()).toBe('Ver borrador')
    expect(wrapper.get('.sr-description').text()).toContain('Solo lectura: no tienes permiso para editar este borrador.')
    expect(wrapper.get('.order-header-meta').text()).toContain('Solo lectura')
    expect(wrapper.text()).not.toContain('Continuar borrador')
    expect(wrapper.text()).not.toContain('Puedes guardar datos incompletos')
    expect(wrapper.text()).not.toContain('Para guardar cambios necesitas permiso de lectura')
    expect(wrapper.text()).not.toContain('Borrador guardado')
    expect(wrapper.find('[data-testid="draft-form"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-footer"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('renders a draft opened without update permission as the read-only block with its checklist, no form and no disabled controls in it', () => {
    grants.add('create:ProcurementOrderConfirmation')
    set('selected', { ...order, supplierId: null, supplierDisplaySnapshot: null, canConfirm: false, validation: { issues: [{ path: '/supplierId', code: 'SUPPLIER_REQUIRED' }] } }); set('open', true)
    const wrapper = mountView()
    const readonly = wrapper.get('[data-testid="order-readonly"]')
    expect(wrapper.find('[data-testid="draft-form"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-status"]').text()).toBe('Borrador')
    expect(readonly.text()).toContain('Selecciona un proveedor.')
    expect(readonly.findAll('button, input, select, textarea, [disabled]')).toHaveLength(0)
    wrapper.unmount()
  })
  it('keeps the editable form for a draft the user can update', () => {
    grants.add('update:ProcurementPurchaseOrder')
    set('selected', order); set('open', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="draft-form"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="order-readonly"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('warns that saving needs catalog reads only where it blocks an editable draft', () => {
    grants.add('update:ProcurementPurchaseOrder')
    set('selected', order); set('open', true)
    const wrapper = mountView()
    expect(wrapper.text()).toContain('Para guardar cambios necesitas permiso de lectura de proveedores y productos.')
    wrapper.unmount()
  })
})
const lineOf = (n: number) => ({ lineId: `line-id-${n}`, productId: `product-id-${n}`, variantId: null, orderedQuantity: `${n}`, informedUnitCost: { amount: '10', currency: 'MXN', unit: 'BOLSA', taxBasis: 'INCLUDES_TAX' as const } })
const summarized = { ...order, lines: [1, 2, 3, 4, 5, 6, 7].map(lineOf), lineDisplaySnapshots: [1, 2, 3, 4, 5, 6, 7].map(n => ({ lineId: `line-id-${n}`, productName: `Producto ${n}`, variantName: null, unit: 'BOLSA' })) }
describe('transition dialogs show an order summary', () => {
  it.each([['confirm', 'DRAFT'], ['cancel', 'CONFIRMED']] as const)('%s lists supplier, location, line count, the first five lines with their costs and the total', (kind, status) => {
    grants.add('create:ProcurementOrderConfirmation'); grants.add('create:ProcurementOrderCancellation')
    set('selected', { ...summarized, status }); set('open', true); set('transition', kind)
    const wrapper = mountView()
    const modal = wrapper.get('aside')
    const summary = modal.get('[data-testid="order-summary"]')
    for (const expected of ['Distribuidora del Norte', 'Sucursal Centro', '7', 'Producto 1 — 1 Bolsa', 'Producto 5 — 5 Bolsa', 'y 2 renglones más']) expect(summary.text()).toContain(expected)
    expect(summary.text()).not.toContain('Producto 6')
    // COMPRAS-05: the costs being frozen and the total are in the dialog.
    expect(summary.text()).toContain('× $10.00 con imp.')
    expect(summary.find('[data-testid="order-totals"]').exists()).toBe(true)
    expect(modal.find('[data-testid="confirm-transition"]').exists()).toBe(true)
    expect(modal.find('[data-testid="cancel-transition"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
describe('confirm and cancel actions', () => {
  const menuOf = (wrapper: ReturnType<typeof mountView>) => wrapper.getComponent(RowActionsMenu)
  it('shows the Confirmar orden primary only with its permission and enables it from the workspace gate', async () => {
    set('selected', order); set('open', true); set('canConfirm', true); set('canCancel', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="confirm-order"]').exists()).toBe(false)
    wrapper.unmount()
    grants.add('create:ProcurementOrderConfirmation')
    const allowed = mountView()
    await allowed.get('[data-testid="confirm-order"]').trigger('click')
    expect(workspace.requestTransition).toHaveBeenCalledWith('confirm')
    set('canConfirm', false)
    await allowed.vm.$nextTick()
    const primary = allowed.get('[data-testid="confirm-order"]')
    expect(primary.attributes('aria-disabled')).toBe('true')
    vi.mocked(workspace.requestTransition as ReturnType<typeof vi.fn>).mockClear()
    await primary.trigger('click')
    expect(workspace.requestTransition).not.toHaveBeenCalled()
    allowed.unmount()
  })
  it('keeps Cancelar orden… and Descartar borrador in the header ⋮, never as loose buttons', async () => {
    grants.add('create:ProcurementOrderCancellation'); grants.add('delete:ProcurementPurchaseOrder')
    set('selected', order); set('open', true); set('canCancel', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="cancel-order"]').exists()).toBe(false)
    expect(wrapper.findAll('button').map(button => button.text())).not.toContain('Cancelar orden')
    const actions = menuOf(wrapper).props('actions') as Array<{ key: string; label: string; destructive?: boolean; disabled?: boolean }>
    expect(actions.map(action => action.label)).toEqual(['Cancelar orden…', 'Descartar borrador'])
    expect(actions[0]!.disabled).toBeFalsy()
    menuOf(wrapper).vm.$emit('select', 'cancel')
    // The menu item is gone when the dialog closes, so the ⋮ trigger is passed as the focus target.
    expect(workspace.requestTransition).toHaveBeenCalledWith('cancel', wrapper.get('button[aria-label="Más acciones de la orden"]').element)
    menuOf(wrapper).vm.$emit('select', 'discard')
    expect(workspace.requestDelete).toHaveBeenCalledWith(order)
    set('canCancel', false)
    await wrapper.vm.$nextTick()
    expect((menuOf(wrapper).props('actions') as Array<{ key: string; disabled?: boolean }>).find(action => action.key === 'cancel')!.disabled).toBe(true)
    wrapper.unmount()
  })
  it('offers no Confirmar on closed orders, only Cancelar orden… for a canceller, and nothing on a cancelled one', async () => {
    grants.add('create:ProcurementOrderConfirmation'); grants.add('create:ProcurementOrderCancellation'); grants.add('delete:ProcurementPurchaseOrder')
    set('selected', { ...order, status: 'CONFIRMED', canConfirm: false }); set('open', true); set('canCancel', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="confirm-order"]').exists()).toBe(false)
    expect((menuOf(wrapper).props('actions') as Array<{ label: string }>).map(action => action.label)).toEqual(['Cancelar orden…'])
    set('selected', { ...order, status: 'CANCELLED', canConfirm: false })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('button[aria-label="Más acciones de la orden"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('confirms through a modal that says what freezes and that stock, payments and debt are untouched', async () => {
    grants.add('create:ProcurementOrderConfirmation')
    set('selected', order); set('open', true); set('transition', 'confirm')
    const wrapper = mountView()
    const modal = wrapper.get('aside')
    expect(modal.text()).toContain('Confirmar orden')
    expect(modal.text()).toContain('proveedor, los productos y los costos')
    expect(modal.text()).toContain('existencias, pagos ni deuda')
    expect(modal.text()).toContain('Distribuidora del Norte')
    expect(modal.find('textarea, input').exists()).toBe(false)
    await modal.get('[data-testid="confirm-transition"]').trigger('click')
    expect(workspace.confirmTransition).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
  it('cancels through a modal that states it is final, asks for no reason, and retries uncertain results', async () => {
    grants.add('create:ProcurementOrderCancellation')
    set('selected', { ...order, status: 'CONFIRMED', canConfirm: false }); set('open', true); set('transition', 'cancel')
    const wrapper = mountView()
    const modal = wrapper.get('aside')
    expect(modal.text()).toContain('Cancelar orden')
    expect(modal.text()).toContain('definitiva')
    expect(modal.find('textarea, input').exists()).toBe(false)
    set('uncertain', true); set('message', 'El resultado no está confirmado.')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('aside').find('[data-testid="confirm-transition"]').exists()).toBe(false)
    await wrapper.get('aside').get('[data-testid="retry-transition"]').trigger('click')
    expect(workspace.retry).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
describe('the transition bar is gone', () => {
  beforeEach(() => { grants.add('create:ProcurementOrderConfirmation'); grants.add('create:ProcurementOrderCancellation'); grants.add('update:ProcurementPurchaseOrder') })
  it('renders no bar and none of its explanatory sentences in the editor', () => {
    set('selected', { ...order, canConfirm: false }); set('open', true); set('canCancel', true)
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="order-transition-bar"]').exists()).toBe(false)
    for (const copy of ['Guarda tus cambios antes de confirmar o cancelar.', 'Completa los avisos del borrador para poder confirmarla.', 'Al confirmar se congelan', 'La cancelación es definitiva']) expect(wrapper.text()).not.toContain(copy)
    wrapper.unmount()
  })
  it('keeps the CSS free of the old bar', () => {
    const css = readFileSync('src/features/procurement/purchase-orders/styles/purchase-orders-visual.css', 'utf8')
    expect(css).not.toMatch(/order-transition-bar/)
    expect(css).not.toMatch(/\.order-help/)
  })
})
describe('step strip, header and footer state', () => {
  beforeEach(() => { grants.add('create:ProcurementOrderConfirmation'); grants.add('update:ProcurementPurchaseOrder') })
  const current = (wrapper: ReturnType<typeof mountView>) => wrapper.get('li[aria-current="step"]').attributes('data-step')
  it('walks Completar → Guardar → Confirmar from the issues and the dirty state', async () => {
    set('selected', { ...order, canConfirm: false, validation: { issues: [{ path: '/supplierId', code: 'SUPPLIER_REQUIRED' }] } }); set('open', true)
    const wrapper = mountView()
    expect(current(wrapper)).toBe('complete')
    expect(wrapper.get('li[data-step="complete"]').text()).toContain('1 pendiente')
    set('selected', order)
    await wrapper.vm.$nextTick()
    expect(current(wrapper)).toBe('confirm')
    set('dirty', true)
    await wrapper.vm.$nextTick()
    expect(current(wrapper)).toBe('save')
    expect(wrapper.get('[data-testid="order-footer"]').text()).toContain('Cambios sin guardar')
    wrapper.unmount()
  })
  it('shows no step strip on a closed order', () => {
    set('selected', { ...order, status: 'CONFIRMED', canConfirm: false }); set('open', true)
    const wrapper = mountView()
    expect(wrapper.find('ol[aria-label="Pasos para confirmar"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('keeps the draft primary aria-disabled and pointing at the checklist while the server says it cannot confirm', () => {
    set('selected', { ...order, canConfirm: false }); set('open', true)
    const wrapper = mountView()
    expect(wrapper.get('[data-testid="confirm-order"]').attributes('aria-describedby')).toBe('order-checklist')
    wrapper.unmount()
  })
  it('closes through the workspace so the unsaved-changes guard still runs', async () => {
    set('selected', order); set('open', true)
    const wrapper = mountView()
    await wrapper.get('button[aria-label="Cerrar"]').trigger('click')
    expect(workspace.close).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
describe('mobile', () => {
  beforeEach(() => { grants.add('create:ProcurementOrderConfirmation'); grants.add('update:ProcurementPurchaseOrder'); viewport.mobile.value = true })
  it('moves the primary from the header to a sticky bottom bar with Guardar and Confirmar orden', () => {
    set('selected', order); set('open', true); set('canConfirm', true)
    const wrapper = mountView()
    expect(wrapper.findAll('[data-testid="confirm-order"]')).toHaveLength(1)
    const bar = wrapper.get('.order-action-bar')
    expect(bar.findAll('button').map(button => button.text())).toEqual(['Guardar', 'Confirmar orden'])
    expect(wrapper.get('.order-header').find('[data-testid="confirm-order"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('requests the confirmation from the bar', async () => {
    set('selected', order); set('open', true); set('canConfirm', true)
    const wrapper = mountView()
    await wrapper.get('.order-action-bar [data-testid="confirm-order"]').trigger('click')
    expect(workspace.requestTransition).toHaveBeenCalledWith('confirm')
    wrapper.unmount()
  })
})

describe('leaving with unsaved changes', () => {
  async function routed() {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/orders', component: PurchaseOrderView }, { path: '/away', component: { template: '<p>Away</p>' } }] })
    await router.push('/orders'); await router.isReady()
    const wrapper = mount({ template: '<router-view />' }, { global: { plugins: [router], stubs }, attachTo: document.body }); await flushPromises()
    return { router, wrapper }
  }
  it('asks in the app dialog, never window.confirm, and stays or leaves with the answer', async () => {
    const native = vi.spyOn(window, 'confirm')
    const { router, wrapper } = await routed()
    set('dirty', true)
    ask.mockResolvedValueOnce(false)
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/orders')
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ title: '¿Salir sin guardar?', description: 'Tienes cambios sin guardar en el borrador de la orden.', confirmLabel: 'Salir sin guardar', cancelLabel: 'Seguir editando', tone: 'danger' }))
    const unload = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true)
    ask.mockResolvedValueOnce(true)
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/away')
    expect(native).not.toHaveBeenCalled()
    wrapper.unmount(); native.mockRestore(); ask.mockReset()
  })
  it('leaves a clean page without asking', async () => {
    const { router, wrapper } = await routed()
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/away')
    expect(ask).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

// COMPRAS-08: cancelling keeps the order in the history; discarding deletes it. The dialogs say which is which.
describe('cancel versus discard', () => {
  it('says a cancelled order stays in the history as cancelled', () => {
    grants.add('create:ProcurementOrderCancellation')
    set('selected', { ...order, status: 'CONFIRMED', canConfirm: false }); set('open', true); set('transition', 'cancel')
    const wrapper = mountView()
    expect(wrapper.get('aside').text()).toContain('quedará en el historial como cancelada')
    wrapper.unmount()
  })
  it('identifies the draft to discard, points at Cancelar orden… to keep it, and backs out with Volver, never Cancelar', () => {
    grants.add('delete:ProcurementPurchaseOrder')
    set('deleteTarget', { id: 'o', version: 1, supplierDisplaySnapshot: null, note: 'Audit Orden 7\nsegunda línea', lineCount: 2 })
    const wrapper = mountView()
    const modal = wrapper.get('aside')
    expect(modal.text()).toContain('no quedará en el historial')
    expect(modal.text()).toContain('«Cancelar orden…»')
    expect(modal.text()).toContain('Sin proveedor · Audit Orden 7 · 2 renglones')
    const buttons = modal.findAll('button').map(button => button.text())
    expect(buttons).toContain('Volver')
    expect(buttons).not.toContain('Cancelar')
    wrapper.unmount()
  })
})
