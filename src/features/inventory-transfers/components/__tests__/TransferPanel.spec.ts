import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferPanel from '../TransferPanel.vue'
import { branchesApi, transfersApi } from '../../api/transfers.api'
import type { TransferPanelContext } from '../../composables/useTransferPanel'
import { httpError, lines, preview, transfer, transferLine } from '../../__tests__/fixtures'

vi.mock('../../api/transfers.api', () => ({
  transfersApi: { list: vi.fn(), get: vi.fn(), receivePreview: vi.fn(), create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
const picker = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  return {
    usePurchaseOrderProducts: () => ({ search: shallowRef(''), items: computed(() => picker.items), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
    usePurchaseOrderVariants: () => ({ items: shallowRef([{ id: 'd-m', name: 'M' }]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }),
  }
})
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({ useLeaveGuard: vi.fn(), confirmLeave: vi.fn().mockResolvedValue(true) }))

const combo = { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' }
const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open" data-testid="modal"><h2>{{ title }}</h2><p data-testid="modal-description">{{ description }}</p><slot name="body"/><slot name="footer"/></aside>' },
  DropdownMenu: { props: ['items'], template: '<div><slot/><button v-for="item in items.flat()" :key="item.label" type="button" :data-testid="item.testId" @click="item.onSelect()">{{ item.label }}</button></div>' },
  HfCombobox: combo,
  OrderReferencePicker: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="ref-picker" :data-label="label"><button v-for="item in items" :key="item.id" type="button" class="ref-item" @click="$emit(\'update:modelValue\', item)">{{ item.label }}</button></div>' },
}
const full: TransferPanelContext = { userId: 'u', tenantId: 'ikaan', ready: true, canRead: true, canCreate: true, canSend: true, canCancel: true, canReceive: true, canResolve: true, canReadProduct: true }
function mountPanel(transferId: string | null, context: Partial<TransferPanelContext> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(TransferPanel, { props: { transferId, context: { ...full, ...context } }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
}
const row = (wrapper: ReturnType<typeof mountPanel>, id: string) => wrapper.get(`[data-testid="receive-row"][data-line="${id}"]`)
const radio = (scope: { findAll: ReturnType<typeof mountPanel>['findAll'] }, text: string) => scope.findAll('[role="radio"]').find(item => item.text().includes(text))!
beforeEach(() => {
  vi.resetAllMocks()
  picker.items = []
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
})

describe('receive in the destination (design 01 · checklist)', () => {
  beforeEach(() => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('ASK'))
  })
  it('shows Enviado · Llega ahora · Resultado · Se guarda en with the reason of each match', async () => {
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-title"]').text()).toBe('Recibir traspaso T-0235')
    expect(transfersApi.receivePreview).toHaveBeenCalledWith('t-235', expect.any(AbortSignal))
    expect(row(wrapper, 'arena').get('[data-testid="row-destination"]').text()).toContain('Mismo código de barras')
    expect(row(wrapper, 'croqueta').get('[data-testid="row-destination"]').text()).toContain('Vinculado en un traspaso anterior')
    expect(row(wrapper, 'amox').get('[data-testid="row-destination"]').text()).toContain('Mismo SKU')
    expect(row(wrapper, 'arnes').get('[data-testid="row-destination"]').text()).toContain('No existe en IKAAN PETS')
    expect(wrapper.text()).toContain('Aquí el producto no maneja lotes: todo entra sin lote.')
    wrapper.unmount()
  })
  it('with ASK blocks «Recibir» until the person chooses where a new product goes, and links the blocker', async () => {
    const wrapper = mountPanel('t-235'); await flushPromises()
    const submit = wrapper.get('[data-testid="submit-receive"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="summary-blocker"]').text()).toBe('Elige dónde se guarda Arnés Acolchado para Paseo · Mediano')
    await radio(wrapper.get('[data-testid="receive-detail-arnes"]'), 'Crear copia').trigger('click')
    expect(wrapper.find('[data-testid="summary-blocker"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="submit-receive"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
  it('asks for the surplus note, marks the shortage and receives with the exact body', async () => {
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED_WITH_DIFFERENCES', version: 3, receivedAt: '2026-12-09T19:22:00.000Z', receivedBy: { displayName: 'Laura Méndez' },
      lines: [{ ...lines.arena, receivedQuantity: 24 }, { ...lines.croqueta, receivedQuantity: 11, surplusQuantity: 1 }, { ...lines.arnes, receivedQuantity: 6, warnings: ['COPY_CODE_DROPPED'] }, { ...lines.amox, receivedQuantity: 10, shortageQuantity: 2, warnings: ['LOT_EXPIRATION_DIFFERS'] }] }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await radio(wrapper.get('[data-testid="receive-detail-arnes"]'), 'Crear copia').trigger('click')
    await row(wrapper, 'croqueta').get('[data-testid="line-quantity"]').setValue('11')
    expect(row(wrapper, 'croqueta').get('[data-testid="row-result"]').text()).toContain('Sobra 1 · falta nota')
    expect(wrapper.get('[data-testid="submit-receive"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="surplus-note"]').setValue('Venía un bulto extra en la tarima')
    await row(wrapper, 'amox').get('[data-testid="line-quantity"]').setValue('10')
    expect(row(wrapper, 'amox').get('[data-testid="row-result"]').text()).toContain('Falta 2')
    expect(wrapper.get('[data-testid="receive-detail-amox"]').text()).toContain('queda «Recibido con diferencias»')
    expect(wrapper.get('[data-testid="transfer-summary"]').text()).toContain('Faltan 2 piezas')
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    const [id, body, key] = vi.mocked(transfersApi.receive).mock.calls[0]!
    expect(id).toBe('t-235')
    expect(key).toEqual(expect.any(String))
    expect(body).toEqual({ expectedVersion: 2, lines: [
      { lineId: 'arena', receivedQuantity: 24, destination: { mode: 'MATCH', productId: 'd-arena', variantId: null } },
      { lineId: 'croqueta', receivedQuantity: 11, surplusNote: 'Venía un bulto extra en la tarima', destination: { mode: 'MATCH', productId: 'd-croqueta', variantId: null } },
      { lineId: 'arnes', receivedQuantity: 6, destination: { mode: 'COPY' } },
      { lineId: 'amox', receivedQuantity: 10, destination: { mode: 'MATCH', productId: 'd-amox', variantId: null } },
    ] })
    const done = wrapper.get('[data-testid="transfer-received"]').text()
    expect(done).toContain('Traspaso T-0235 recibido')
    expect(done).toContain('Faltaron 2 piezas')
    expect(done).toContain('La copia se creó sin código de barras o SKU')
    expect(done).toContain('Un lote ya existía aquí con otra caducidad')
    wrapper.unmount()
  })
  it('a row that did not arrive (0) shows «No llegó: queda como faltante», hides «Se guarda en» and sends no destination', async () => {
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED_WITH_DIFFERENCES', version: 3 }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await row(wrapper, 'arnes').get('[data-testid="line-quantity"]').setValue('0')
    expect(row(wrapper, 'arnes').get('[data-testid="row-destination"]').text()).toBe('No llegó: queda como faltante')
    expect(wrapper.get('[data-testid="receive-detail-arnes"]').findAll('[role="radio"]')).toHaveLength(0)
    expect(wrapper.get('[data-testid="receive-detail-arnes"]').text()).not.toContain('Crear copia')
    expect(wrapper.find('[data-testid="summary-blocker"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="submit-receive"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.receive).mock.calls[0]![1].lines[2]).toEqual({ lineId: 'arnes', receivedQuantity: 0 })
    wrapper.unmount()
  })
  it('«Crear copia» says how many pieces the copy starts with, in agreement', async () => {
    const wrapper = mountPanel('t-235'); await flushPromises()
    await row(wrapper, 'arnes').get('[data-testid="line-quantity"]').setValue('1')
    expect(radio(wrapper.get('[data-testid="receive-detail-arnes"]'), 'Crear copia').text()).toContain('Empieza con esta pieza.')
    await row(wrapper, 'arnes').get('[data-testid="line-quantity"]').setValue('3')
    expect(radio(wrapper.get('[data-testid="receive-detail-arnes"]'), 'Crear copia').text()).toContain('Empieza con estas 3 piezas.')
    wrapper.unmount()
  })
  it('releases the leave guard once received: only typed edits of a form count as unsaved', async () => {
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED', version: 3, receivedAt: '2026-12-09T19:22:00.000Z' }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await row(wrapper, 'arena').get('[data-testid="line-quantity"]').setValue('23')
    expect(wrapper.emitted('dirty')!.slice(-1)[0]).toEqual([true])
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-testid="transfer-received"]').exists()).toBe(true)
    expect(wrapper.emitted('dirty')!.slice(-1)[0]).toEqual([false])
    wrapper.unmount()
  })
  it('PICK searches this branch and saves the chosen product and variant', async () => {
    picker.items = [{ id: 'd-arnes', name: 'Arnés Acolchado Talla M', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: true, useStock: true }, { id: 'svc', name: 'Baño', type: 'PRODUCT', unit: null, hasVariants: false, useStock: false }]
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED', version: 3 }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    const detail = wrapper.get('[data-testid="receive-detail-arnes"]')
    await radio(detail, 'Elegir otro producto').trigger('click')
    await wrapper.get('[data-testid="receive-detail-arnes"] [data-testid="product-search"]').setValue('arnés')
    expect(wrapper.findAll('[data-testid="product-result"]').map(item => item.get('span').text())).toEqual(['Arnés Acolchado Talla M'])
    await wrapper.get('[data-testid="product-result"]').trigger('click')
    expect(wrapper.get('[data-testid="receive-row"][data-line="arnes"] [data-testid="row-destination"]').text()).toContain('Arnés Acolchado Talla M')
    expect(wrapper.get('[data-testid="submit-receive"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="pick-variant"] .combo-item[data-value="d-m"]').trigger('click')
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.receive).mock.calls[0]![1].lines[2]).toEqual({ lineId: 'arnes', receivedQuantity: 6, destination: { mode: 'PICK', productId: 'd-arnes', variantId: 'd-m' } })
    wrapper.unmount()
  })
  it('with AUTO receives without touching anything and leaves the proposals to the server', async () => {
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED', version: 3 }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(row(wrapper, 'arnes').get('[data-testid="row-destination"]').text()).toContain('Crear copia en IKAAN PETS')
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.receive).mock.calls[0]![1].lines.every(line => !('destination' in line))).toBe(true)
    wrapper.unmount()
  })
  it('shows TRANSFER_COPY_FAILED and TRANSFER_DESTINATION_REQUIRED in plain Spanish and keeps what was typed', async () => {
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockRejectedValueOnce(httpError(409, 'TRANSFER_COPY_FAILED')).mockRejectedValueOnce(httpError(400, 'TRANSFER_DESTINATION_REQUIRED'))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await row(wrapper, 'arena').get('[data-testid="line-quantity"]').setValue('23')
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toContain('No se pudo crear la copia de un producto en esta sucursal')
    expect((row(wrapper, 'arena').get('[data-testid="line-quantity"]').element as HTMLInputElement).value).toBe('23')
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toContain('Esta sucursal pide elegir dónde se guarda cada producto')
    wrapper.unmount()
  })
  it('without receive:BranchTransfer shows what was sent, read only', async () => {
    const wrapper = mountPanel('t-235', { canReceive: false }); await flushPromises()
    expect(transfersApi.receivePreview).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="submit-receive"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No tienes permiso para recibir traspasos en esta sucursal.')
    wrapper.unmount()
  })
  it('the destination never sees edit, send or cancel', async () => {
    const wrapper = mountPanel('t-235'); await flushPromises()
    for (const id of ['draft-send', 'draft-save', 'cancel-transfer', 'draft-delete', 'draft-cancel']) expect(wrapper.find(`[data-testid="${id}"]`).exists(), id).toBe(false)
    wrapper.unmount()
  })
})

describe('draft and send in the source', () => {
  const draft = transfer({ status: 'DRAFT', direction: 'OUTGOING', version: 1, sentAt: null, sentBy: null, lines: [lines.arena, lines.croqueta] })
  it('creates a draft from the branches directory and the product picker', async () => {
    picker.items = [{ id: 'p-arena', name: 'Arena aglutinante para gato Ever Clean 9 kg', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true }]
    vi.mocked(transfersApi.create).mockResolvedValue(draft)
    const wrapper = mountPanel(null, { tenantId: 'cedis' }); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-title"]').text()).toBe('Nuevo traspaso')
    expect(wrapper.get('[data-testid="draft-save"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="draft-destination"] .combo-item[data-value="ikaan"]').trigger('click')
    await wrapper.get('[data-testid="draft-notes"]').setValue('Para el fin de semana')
    await wrapper.get('[data-testid="product-search"]').setValue('Arena')
    await wrapper.get('[data-testid="product-result"]').trigger('click')
    await wrapper.get('[data-testid="line-quantity"]').setValue('6')
    await wrapper.get('[data-testid="draft-save"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.create).mock.calls[0]![0]).toEqual({ destTenantId: 'ikaan', notes: 'Para el fin de semana', lines: [{ productId: 'p-arena', variantId: null, quantity: 6 }] })
    expect(wrapper.emitted('created')).toEqual([['t-235']])
    wrapper.unmount()
  })
  it('does not save a draft without destination or products and says why', async () => {
    const wrapper = mountPanel(null, { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="draft-save"]').trigger('click'); await flushPromises()
    expect(transfersApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Elige la sucursal a la que envías.')
    expect(wrapper.text()).toContain('Agrega al menos un producto.')
    wrapper.unmount()
  })
  it('confirms that the stock leaves the source now, then sends with expectedVersion', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockResolvedValue({ ...draft, status: 'SENT', version: 2 })
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-title"]').text()).toBe('Traspaso T-0235')
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    expect(wrapper.get('[data-testid="modal-description"]').text()).toBe('Las 34 piezas salen del stock de CEDIS en cuanto confirmes, y IKAAN PETS podrá recibirlas. Si te equivocas, puedes cancelar el envío y el stock regresa.')
    expect(transfersApi.send).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(transfersApi.updateDraft).not.toHaveBeenCalled()
    expect(vi.mocked(transfersApi.send).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 1 }])
    wrapper.unmount()
  })
  it('saves pending edits before sending, with the version the save returns', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.updateDraft).mockResolvedValue({ ...draft, version: 2 })
    vi.mocked(transfersApi.send).mockResolvedValue({ ...draft, status: 'SENT', version: 3 })
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.findAll('[data-testid="line-quantity"]')[0]!.setValue('20')
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.updateDraft).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { destTenantId: 'ikaan', notes: 'Para el fin de semana', lines: [{ productId: 'p-arena', variantId: null, quantity: 20 }, { productId: 'p-croqueta', variantId: null, quantity: 10 }], expectedVersion: 1 }])
    expect(vi.mocked(transfersApi.send).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 2 }])
    wrapper.unmount()
  })
  it('marks each short line of TRANSFER_INSUFFICIENT_STOCK with what is available', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockRejectedValue(httpError(409, 'TRANSFER_INSUFFICIENT_STOCK', { details: { shortages: [{ lineId: 'arena', productId: 'p-arena', variantId: null, lotId: null, required: 24, available: 20 }] } }))
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toContain('No alcanza el stock disponible')
    expect(wrapper.get('[data-testid="draft-line-arena"]').text()).toContain('Disponible: 20')
    wrapper.unmount()
  })
  it('without send:BranchTransfer the draft can be saved but not sent', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    const wrapper = mountPanel('t-235', { tenantId: 'cedis', canSend: false }); await flushPromises()
    expect(wrapper.find('[data-testid="draft-send"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="draft-save"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('deletes a draft with its version', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.remove).mockResolvedValue(undefined)
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="draft-delete"]').trigger('click')
    await wrapper.get('[data-testid="confirm-delete"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.remove).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 1 }])
    expect(wrapper.emitted('closed')).toBeTruthy()
    wrapper.unmount()
  })
  it('cancels a draft without asking for a reason', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.cancel).mockResolvedValue({ ...draft, status: 'CANCELLED', version: 2 })
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="draft-cancel"]').trigger('click')
    expect(wrapper.get('[data-testid="confirm-cancel"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="confirm-cancel"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.cancel).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 1, reason: '' }])
    wrapper.unmount()
  })
})

describe('recover a sent transfer and resolve a shortage (source)', () => {
  it('says «La pieza regresa» when only one piece was sent (no lots: no «mismo lote», audit M10)', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING', totalQuantity: 1, lines: [{ ...lines.arena, quantity: 1 }] }))
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="cancel-transfer"]').trigger('click')
    expect(wrapper.get('[data-testid="modal-description"]').text()).toBe('La pieza regresa al stock de CEDIS. IKAAN PETS ya no podrá recibirlo.')
    wrapper.unmount()
  })
  it('«Cancelar envío» requires the reason and says the stock comes back', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    vi.mocked(transfersApi.cancel).mockResolvedValue(transfer({ direction: 'OUTGOING', status: 'CANCELLED', version: 3 }))
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="cancel-transfer"]').trigger('click')
    expect(wrapper.get('[data-testid="modal-description"]').text()).toContain('Las 52 piezas regresan al stock de CEDIS, a los mismos lotes de donde salieron.')
    expect(wrapper.get('[data-testid="confirm-cancel"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="cancel-reason"]').setValue('IKAAN PETS no lo recibió')
    await wrapper.get('[data-testid="confirm-cancel"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.cancel).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 2, reason: 'IKAAN PETS no lo recibió' }])
    wrapper.unmount()
  })
  it('hides «Cancelar envío» without cancel:BranchTransfer', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    const wrapper = mountPanel('t-235', { tenantId: 'cedis', canCancel: false }); await flushPromises()
    expect(wrapper.find('[data-testid="cancel-transfer"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('maps 403 TRANSFER_NOT_SOURCE on a command', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    vi.mocked(transfersApi.cancel).mockRejectedValue(httpError(403, 'TRANSFER_NOT_SOURCE'))
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    await wrapper.get('[data-testid="cancel-transfer"]').trigger('click')
    await wrapper.get('[data-testid="cancel-reason"]').setValue('x')
    await wrapper.get('[data-testid="confirm-cancel"]').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('Solo la sucursal que envía puede editar, enviar, cancelar o resolver este traspaso.')
    wrapper.unmount()
  })
  it('a third branch gets 404: the panel says it does not exist here', async () => {
    vi.mocked(transfersApi.get).mockRejectedValue(httpError(404, 'NOT_FOUND'))
    const wrapper = mountPanel('t-235', { tenantId: 'otra' }); await flushPromises()
    expect(wrapper.text()).toContain('Este traspaso no existe o es de otra sucursal.')
    wrapper.unmount()
  })
  const differences = transfer({ direction: 'OUTGOING', status: 'RECEIVED_WITH_DIFFERENCES', version: 3, receivedAt: '2026-12-09T19:22:00.000Z', receivedBy: { displayName: 'Laura Méndez' },
    lines: [{ ...lines.arena, receivedQuantity: 24, shortageQuantity: 0, surplusQuantity: 0 }, { ...lines.croqueta, receivedQuantity: 11, shortageQuantity: 0, surplusQuantity: 1, surplusNote: 'Venía un bulto extra en la tarima' },
      transferLine({ ...lines.amox, receivedQuantity: 10, shortageQuantity: 2, surplusQuantity: 0 })] })
  it('shows RECEIVED_WITH_DIFFERENCES and resolves a shortage with action and required reason', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(differences)
    vi.mocked(transfersApi.resolveShortage).mockResolvedValue({ ...differences, status: 'RECEIVED', version: 4 })
    const wrapper = mountPanel('t-235', { tenantId: 'cedis' }); await flushPromises()
    expect(wrapper.text()).toContain('Recibido con diferencias')
    expect(wrapper.text()).toContain('«Venía un bulto extra en la tarima»')
    const block = wrapper.get('[data-testid="shortage-block"]')
    expect(block.text()).toContain('Faltan 2 piezas de Antibiótico Veterinario Amoxicilina 250 mg')
    expect(block.findAll('[role="radio"]').map(item => item.text().split('.')[0])).toEqual(expect.arrayContaining([expect.stringContaining('Devolver a CEDIS'), expect.stringContaining('Dar de baja')]))
    const resolve = block.get('[data-testid="resolve-shortage"]')
    expect(resolve.attributes('disabled')).toBeDefined()
    await radio(block, 'Dar de baja').trigger('click')
    expect(block.get('[data-testid="resolve-shortage"]').attributes('disabled')).toBeDefined()
    await block.get('[data-testid="shortage-reason"]').setValue('Se rompieron en el camión')
    await block.get('[data-testid="resolve-shortage"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.resolveShortage).mock.calls[0]!.slice(0, 2)).toEqual(['t-235', { expectedVersion: 3, lineId: 'amox', action: 'WRITE_OFF', reason: 'Se rompieron en el camión' }])
    wrapper.unmount()
  })
  it('the destination sees who resolves, and the source without resolve:BranchTransfer cannot', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue({ ...differences, direction: 'INCOMING' })
    let wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.find('[data-testid="shortage-block"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('CEDIS resuelve 2 piezas faltantes')
    wrapper.unmount()
    vi.mocked(transfersApi.get).mockResolvedValue(differences)
    wrapper = mountPanel('t-235', { tenantId: 'cedis', canResolve: false }); await flushPromises()
    expect(wrapper.find('[data-testid="resolve-shortage"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
