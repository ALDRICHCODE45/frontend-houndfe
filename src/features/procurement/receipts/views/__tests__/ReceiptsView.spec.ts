import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptsView from '../ReceiptsView.vue'
import { goodsReceiptsApi, receivingSettingsApi } from '../../api/goods-receipts.api'
import type { GoodsReceipt } from '../../interfaces/goods-receipt.types'

vi.mock('../../api/goods-receipts.api', () => ({
  goodsReceiptsApi: { list: vi.fn(), get: vi.fn(), reverse: vi.fn(), updatePayment: vi.fn(), create: vi.fn() },
  receivingSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
const grants = new Set<string>()
const auth = vi.hoisted(() => ({ store: null as unknown as { currentTenantId: string } }))
vi.mock('@/features/auth/stores/useAuthStore', async () => {
  const { reactive } = await import('vue')
  auth.store = reactive({ user: { id: 'u' }, currentTenantId: 't', authPhase: 'authenticated', permissionsLoaded: true, userCan: (action: string, subject: string) => grants.has(`${action}:${subject}`) })
  return { useAuthStore: () => auth.store }
})
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({ useLeaveGuard: vi.fn(), confirmLeave: vi.fn().mockResolvedValue(true) }))

const receipt: GoodsReceipt = {
  id: 'r-1', folio: 'C3036', status: 'ACTIVE', version: 3, orderId: null, supplierId: 's', supplierDisplaySnapshot: 'VARIOS',
  receivedAt: '2026-12-09T16:00:00.000Z', totals: { subtotalCents: 10000, taxCents: 1600, totalCents: 11600 }, payment: { status: 'OWED', dueDate: '2026-12-24', amountCents: 11600 },
  lines: [{ id: 'line-1', orderLineId: null, outsideOrder: false, productId: 'p', variantId: null, productName: 'Amoxicilina', variantName: null, unit: 'UNIDAD', receivedQuantity: 4, unitCost: { amount: '25.00', taxBasis: 'EXCLUDES_TAX' }, unitCostNetCents: 2500, costPolicyApplied: 'LAST_COST', previousCostNetCents: 2000, newCostNetCents: 2500, subtotalCents: 10000, taxCents: 1600, overReceiptQuantity: 0, overReceiptNote: null, stockApplied: true, lots: [{ lotId: 'lot-1', lotNumber: 'L-1', expirationDate: '2027-06-30', manufactureDate: null, quantity: 4, lotCreated: true }] }],
}
const stubs = {
  Card: { template: '<div><slot/></div>' }, Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Slideover: { props: ['open', 'title'], template: '<section v-if="open" role="dialog" :data-title="title"><slot name="content"/><slot name="body"/></section>' },
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open"><h2>{{ title }}</h2><p class="modal-description">{{ description }}</p><slot name="body"/><slot name="footer"/></aside>' },
  ReceiptList: { props: ['items'], emits: ['open'], template: '<div><slot name="filters"/><slot name="actions"/><button v-for="item in items" :key="item.id" type="button" class="row" @click="$emit(\'open\', item)">{{ item.folio }}</button></div>' },
  ToolbarSelectFilter: true,
  HfCombobox: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  // The payment choice is a segmented control and the due date the system date field (design 01, receiving redesign).
  HfSegmented: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  ReceiptDateField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}
async function mountView(path = '/procurement/receipts') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/procurement/receipts', component: ReceiptsView }, { path: '/procurement/receipts/nueva', component: { template: '<p/>' } }] })
  await router.push(path); await router.isReady()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = mount({ template: '<router-view />' }, { global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router, invalidate }
}
// Report 7.4: «Cambiar pago…» and «Revertir recepción…» live in the detail's ⋮.
const menuLabels = (wrapper: VueWrapper) => wrapper.findAllComponents(RowActionsMenu).flatMap(menu => menu.props('actions').map(item => item.label))
async function chooseMenu(wrapper: VueWrapper, choice: 'payment' | 'reverse') {
  wrapper.getComponent(RowActionsMenu).vm.$emit('select', choice); await flushPromises()
}
const httpError = (status: number, error: string, extra = {}) => Object.assign(new Error(error), { response: { status, data: { error, ...extra } } })
beforeEach(() => {
  vi.resetAllMocks()
  auth.store.currentTenantId = 't'
  grants.clear(); grants.add('read:ProcurementGoodsReceipt')
  vi.mocked(goodsReceiptsApi.list).mockResolvedValue({ items: [receipt], total: 1, page: 1, limit: 25 })
  vi.mocked(goodsReceiptsApi.get).mockResolvedValue(receipt)
  vi.mocked(receivingSettingsApi.get).mockResolvedValue({ folioPrefix: 'C', nextFolioNumber: 3036, overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST', version: 1 })
})

describe('receipts list and detail', () => {
  it('opens a receipt from the list into ?recepcion and shows its cost change, lots and payment', async () => {
    const { wrapper, router } = await mountView()
    await wrapper.get('.row').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.recepcion).toBe('r-1')
    expect(goodsReceiptsApi.get).toHaveBeenCalledWith('r-1', expect.any(AbortSignal))
    const detail = wrapper.get('[data-testid="receipt-detail"]').text()
    expect(detail).toContain('Compra directa')
    expect(detail).toContain('VARIOS')
    expect(detail).toContain('Costo antes $20.00 / después $25.00')
    expect(detail).toContain('Lote L-1 · 4 · caduca 30 jun 2027')
    expect(wrapper.get('[data-testid="receipt-payment"]').attributes('aria-label') ?? wrapper.get('[data-testid="receipt-payment"]').text()).toContain('Por pagar')
    wrapper.unmount()
  })
  it('offers no direct purchase, settings, reversal or payment change without their grants', async () => {
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    for (const id of ['create-direct-purchase', 'open-receiving-settings', 'register-payment']) expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(false)
    expect(menuLabels(wrapper)).toEqual([])
    wrapper.unmount()
  })
  it('never offers reversal or payment change on a reversed receipt', async () => {
    grants.add('create:ProcurementGoodsReceiptReversal'); grants.add('update:ProcurementGoodsReceipt')
    vi.mocked(goodsReceiptsApi.get).mockResolvedValue({ ...receipt, status: 'REVERSED', reverseReason: 'Factura equivocada' })
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    expect(menuLabels(wrapper)).toEqual([])
    expect(wrapper.find('[data-testid="register-payment"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="receipt-reversed-note"]').text()).toContain('el costo de los productos quedó como lo dejó esta recepción')
    expect(wrapper.get('[data-testid="receipt-reversed-note"]').text()).toContain(': Factura equivocada.')
    wrapper.unmount()
  })
})

describe('reversal', () => {
  beforeEach(() => grants.add('create:ProcurementGoodsReceiptReversal'))
  it('warns that cost is not reverted, needs a reason and sends expectedVersion', async () => {
    vi.mocked(goodsReceiptsApi.reverse).mockResolvedValue({ ...receipt, status: 'REVERSED', costReverted: false, version: 4 })
    const { wrapper, invalidate } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'reverse')
    expect(wrapper.get('.modal-description').text()).toContain('El costo de los productos no se revierte')
    expect(wrapper.get('[data-testid="confirm-reverse"]').attributes('disabled')).toBeDefined()
    // N6: the reason is marked required, and the disabled confirmation says why.
    expect(wrapper.get('[data-testid="reverse-reason-field"]').text()).toContain('Motivo (obligatorio)')
    expect(wrapper.get('[data-testid="reverse-reason"]').attributes('aria-required')).toBe('true')
    expect(wrapper.get('[data-testid="reverse-reason-hint"]').text()).toBe('Escribe el motivo para poder revertir.')
    expect(wrapper.get('[data-testid="confirm-reverse"]').attributes('aria-describedby')).toBe(wrapper.get('[data-testid="reverse-reason-hint"]').attributes('id'))
    await wrapper.get('[data-testid="reverse-reason"]').setValue('Factura equivocada')
    expect(wrapper.find('[data-testid="reverse-reason-hint"]').exists()).toBe(false)
    await wrapper.get('[data-testid="confirm-reverse"]').trigger('click'); await flushPromises()
    expect(goodsReceiptsApi.reverse).toHaveBeenCalledWith('r-1', { expectedVersion: 3, reason: 'Factura equivocada' }, expect.any(String), expect.any(AbortSignal))
    // One message once (report 7.14 / N7): no banner over the reversed record, which says it in its own panel.
    expect(wrapper.find('[data-testid="receipt-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="receipts-notice"]').exists()).toBe(false)
    expect(invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0])).toEqual(expect.arrayContaining(['inventory-stock', 'inventory-movements', 'procurement-purchase-order']))
    wrapper.unmount()
  })
  it('says clearly when the stock was already consumed, with what is missing', async () => {
    vi.mocked(goodsReceiptsApi.get).mockResolvedValue({ ...receipt, lines: [{ ...receipt.lines[0]!, lots: [{ lotId: 'lot-1', lotNumber: 'L-1', expirationDate: '2027-06-30', manufactureDate: null, quantity: 4 }] }] })
    vi.mocked(goodsReceiptsApi.reverse).mockRejectedValue(httpError(409, 'RECEIPT_STOCK_CONSUMED', { details: { shortages: [{ productId: 'p', variantId: null, lotId: 'lot-1', required: 4, available: 2 }] } }))
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'reverse')
    await wrapper.get('[data-testid="reverse-reason"]').setValue('Error')
    await wrapper.get('[data-testid="confirm-reverse"]').trigger('click'); await flushPromises()
    const error = wrapper.get('[data-testid="receipt-command-error"]').text()
    expect(error).toContain('ya se vendió, se usó o está apartada para pedidos por reposición')
    expect(error).toContain('Amoxicilina · lote L-1: se necesitan 4 y hay 2')
    expect(wrapper.get('[data-testid="confirm-reverse"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

describe('payment', () => {
  it('changes an owed receipt to paid with expectedVersion and no due date', async () => {
    grants.add('update:ProcurementGoodsReceipt')
    vi.mocked(goodsReceiptsApi.updatePayment).mockResolvedValue({ ...receipt, payment: { status: 'PAID', dueDate: null, amountCents: 11600 }, version: 4 })
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'payment')
    expect(wrapper.find('[data-testid="change-due-date"]').exists()).toBe(true)
    // N13: the owed hint names the amount of this receipt, once.
    expect(wrapper.get('[data-testid="change-owed-hint"]').text()).toBe(`El adeudo es el total de la recepción: ${formatCentsMXN(receipt.totals.totalCents)} con imp.`)
    await wrapper.get('.combo[data-label="Pago"] .combo-item[data-value="PAID"]').trigger('click')
    expect(wrapper.find('[data-testid="change-due-date"]').exists()).toBe(false)
    // §3.3: switching to PAID always clears the due date on the server.
    expect(wrapper.get('[data-testid="change-paid-clears"]').text()).toBe('Al marcarla pagada se borra la fecha de vencimiento (24 dic 2026).')
    await wrapper.get('[data-testid="confirm-payment"]').trigger('click'); await flushPromises()
    expect(goodsReceiptsApi.updatePayment).toHaveBeenCalledWith('r-1', { expectedVersion: 3, status: 'PAID' }, expect.any(String), expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="receipt-notice"]').text()).toBe('Estado de pago actualizado.')
    wrapper.unmount()
  })
  it('sends dueDate: null when the due date is cleared, so the server drops it (L2.7)', async () => {
    grants.add('update:ProcurementGoodsReceipt')
    vi.mocked(goodsReceiptsApi.updatePayment).mockResolvedValue({ ...receipt, payment: { status: 'OWED', dueDate: null, amountCents: 11600 }, version: 4 })
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'payment')
    await wrapper.get('[data-testid="change-due-date"]').setValue('')
    await wrapper.get('[data-testid="confirm-payment"]').trigger('click'); await flushPromises()
    expect(goodsReceiptsApi.updatePayment).toHaveBeenCalledWith('r-1', { expectedVersion: 3, status: 'OWED', dueDate: null }, expect.any(String), expect.any(AbortSignal))
    wrapper.unmount()
  })
})

describe('receiving settings', () => {
  it('opens read-only with read:ProcurementReceivingSettings alone', async () => {
    grants.add('read:ProcurementReceivingSettings')
    const { wrapper } = await mountView()
    await wrapper.get('[data-testid="open-receiving-settings"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="settings-folio-preview"]').text()).toBe('C3036')
    expect(wrapper.text()).toContain('Solo lectura')
    expect(wrapper.find('[data-testid="settings-save"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('saves with update and explains a folio that went backwards', async () => {
    grants.add('read:ProcurementReceivingSettings'); grants.add('update:ProcurementReceivingSettings')
    vi.mocked(receivingSettingsApi.update).mockRejectedValue(httpError(409, 'FOLIO_NUMBER_IN_USE'))
    const { wrapper } = await mountView()
    await wrapper.get('[data-testid="open-receiving-settings"]').trigger('click'); await flushPromises()
    await wrapper.get('.combo[data-label="Política de sobre-recepción"] .combo-item[data-value="ALLOW_WITH_TOLERANCE"]').trigger('click')
    await wrapper.get('[data-testid="settings-save"]').trigger('submit')
    expect(wrapper.text()).toContain('Escribe un porcentaje entero del 0 al 1000.')
    await wrapper.get('[data-testid="settings-tolerance"]').setValue('1001')
    await wrapper.get('form').trigger('submit')
    expect(receivingSettingsApi.update).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="settings-tolerance"]').setValue('10')
    await wrapper.get('[data-testid="settings-next-folio"]').setValue('12')
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(receivingSettingsApi.update).toHaveBeenCalledWith({ folioPrefix: 'C', nextFolioNumber: 12, overReceiptPolicy: 'ALLOW_WITH_TOLERANCE', overReceiptTolerancePercent: 10, defaultCostPolicy: 'LAST_COST', version: 1 }, expect.any(String), expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Con ese prefijo y número se volvería a emitir un folio que ya existe. Elige un número mayor o cambia el prefijo.')
    wrapper.unmount()
  })
})

describe('settings version conflict and branch switch', () => {
  it('reloads the settings after VERSION_CONFLICT and says so', async () => {
    grants.add('read:ProcurementReceivingSettings'); grants.add('update:ProcurementReceivingSettings')
    vi.mocked(receivingSettingsApi.update).mockRejectedValue(httpError(409, 'VERSION_CONFLICT'))
    const { wrapper } = await mountView()
    await wrapper.get('[data-testid="open-receiving-settings"]').trigger('click'); await flushPromises()
    vi.mocked(receivingSettingsApi.get).mockResolvedValue({ folioPrefix: 'D', nextFolioNumber: 50, overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null, defaultCostPolicy: 'KEEP', version: 2 })
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(receivingSettingsApi.get).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('La configuración cambió en otra sesión. Ya se cargó su versión actual; revísala y vuelve a guardar.')
    expect(wrapper.get('[data-testid="settings-folio-preview"]').text()).toBe('D50')
    wrapper.unmount()
  })
  it('closes an open dialog when the branch changes', async () => {
    grants.add('create:ProcurementGoodsReceiptReversal')
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'reverse')
    expect(wrapper.find('[data-testid="reverse-reason"]').exists()).toBe(true)
    auth.store.currentTenantId = 'other'; await flushPromises()
    expect(wrapper.find('[data-testid="reverse-reason"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('folio prefix rule (§3.4, §9.10)', () => {
  it('rejects a prefix that ends in a digit and accepts one ending in a hyphen', async () => {
    grants.add('read:ProcurementReceivingSettings'); grants.add('update:ProcurementReceivingSettings')
    vi.mocked(receivingSettingsApi.update).mockResolvedValue({ folioPrefix: 'C3-', nextFolioNumber: 3036, overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST', version: 2 })
    const { wrapper } = await mountView()
    await wrapper.get('[data-testid="open-receiving-settings"]').trigger('click'); await flushPromises()
    await wrapper.get('[data-testid="settings-folio-prefix"]').setValue('C3')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('El prefijo no puede terminar en número (por ejemplo, usa «C3-»), para que ningún folio choque con otro prefijo.')
    expect(receivingSettingsApi.update).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="settings-folio-prefix"]').setValue('C3-')
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(receivingSettingsApi.update).toHaveBeenCalledWith(expect.objectContaining({ folioPrefix: 'C3-' }), expect.any(String), expect.any(AbortSignal))
    wrapper.unmount()
  })
})

describe('settings validate while typing (T5 polish)', () => {
  it('flags a prefix ending in a digit as soon as it is typed or left, and keeps save disabled while invalid', async () => {
    grants.add('read:ProcurementReceivingSettings'); grants.add('update:ProcurementReceivingSettings')
    const { wrapper } = await mountView()
    await wrapper.get('[data-testid="open-receiving-settings"]').trigger('click'); await flushPromises()
    const prefix = wrapper.get('[data-testid="settings-folio-prefix"]')
    await prefix.setValue('C3')
    await prefix.trigger('blur')
    expect(wrapper.text()).toContain('El prefijo no puede terminar en número')
    expect(prefix.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[data-testid="settings-save"]').attributes('disabled')).toBeDefined()
    await prefix.setValue('C3-')
    expect(wrapper.text()).not.toContain('El prefijo no puede terminar en número')
    expect(wrapper.get('[data-testid="settings-save"]').attributes('disabled')).toBeUndefined()
    expect(receivingSettingsApi.update).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

// Report 7.4 / 7.10: «Registrar pago…» is the primary of an owed receipt; the dialog waits for a real change.
describe('payment dialog', () => {
  beforeEach(() => grants.add('update:ProcurementGoodsReceipt'))
  it('keeps «Guardar pago» disabled until something changes, behind a right-aligned «Cancelar»', async () => {
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await chooseMenu(wrapper, 'payment')
    expect(wrapper.get('aside h2').text()).toBe('Cambiar pago')
    expect(wrapper.get('[data-testid="cancel-receipt-command"]').text()).toBe('Cancelar')
    expect(wrapper.get('[data-testid="confirm-payment"]').attributes('disabled')).toBeDefined()
    await wrapper.get('.combo[data-label="Pago"] .combo-item[data-value="PAID"]').trigger('click')
    expect(wrapper.get('[data-testid="confirm-payment"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
  it('opens «Registrar pago» already on Pagada and sends the same body', async () => {
    vi.mocked(goodsReceiptsApi.updatePayment).mockResolvedValue({ ...receipt, payment: { status: 'PAID', dueDate: null, amountCents: 11600 }, version: 4 })
    const { wrapper } = await mountView('/procurement/receipts?recepcion=r-1')
    await wrapper.get('[data-testid="register-payment"]').trigger('click')
    expect(wrapper.get('aside h2').text()).toBe('Registrar pago')
    await wrapper.get('[data-testid="confirm-payment"]').trigger('click'); await flushPromises()
    expect(goodsReceiptsApi.updatePayment).toHaveBeenCalledWith('r-1', { expectedVersion: 3, status: 'PAID' }, expect.any(String), expect.any(AbortSignal))
    wrapper.unmount()
  })
})
