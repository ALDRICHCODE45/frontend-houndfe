import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferPanel from '../TransferPanel.vue'
import TransferProductSearch from '../TransferProductSearch.vue'
import TransferReceived from '../TransferReceived.vue'
import TransferShortageResolver from '../TransferShortageResolver.vue'
import TransferSettingsForm from '../TransferSettingsForm.vue'
import { branchesApi, transfersApi } from '../../api/transfers.api'
import type { TransferPanelContext } from '../../composables/useTransferPanel'
import { httpError, lines, preview, settings, transfer, transferLine } from '../../__tests__/fixtures'

// Browser UX audit odd/audit/ux-transfers/report.md (A3, A4, A5, M1, M2, M7–M10, B7, B10).
vi.mock('../../api/transfers.api', () => ({
  transfersApi: { list: vi.fn(), get: vi.fn(), receivePreview: vi.fn(), create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
const catalog = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('../../composables/useTransferProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  return { useTransferProducts: () => ({ search: shallowRef(''), items: computed(() => catalog.items), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }
})
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef } = await import('vue')
  return { usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }) }
})
const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open" data-testid="modal"><p data-testid="modal-description">{{ description }}</p><div v-if="$slots.body" data-testid="modal-body"><slot name="body"/></div><slot name="footer"/></aside>' },
  DropdownMenu: { props: ['items'], template: '<div><slot/><button v-for="item in (items ?? []).flat()" :key="item.label" type="button" :data-testid="item.testId" @click="item.onSelect()">{{ item.label }}</button></div>' },
  HfCombobox: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  HfSegmented: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="seg"><button v-for="item in items" :key="item.value" type="button" class="seg-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
}
const full: TransferPanelContext = { userId: 'u', tenantId: 'cedis', ready: true, canRead: true, canCreate: true, canSend: true, canCancel: true, canReceive: true, canResolve: true, canReadProduct: true }
let client: QueryClient
function mountPanel(transferId: string | null, context: Partial<TransferPanelContext> = {}) {
  return mount(TransferPanel, { props: { transferId, context: { ...full, ...context } }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
}
const draft = transfer({ status: 'DRAFT', direction: 'OUTGOING', version: 1, sentAt: null, sentBy: null, lines: [lines.arena, lines.croqueta] })
const available = (quantity: number) => ({ quantity, quantityScale: 1, displayUnit: null, quantityDisplay: String(quantity) })
const product = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, sku: null, type: 'PRODUCT', hasVariants: false, useStock: true, available: null, ...extra })
beforeEach(() => {
  vi.resetAllMocks()
  catalog.items = []
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
})

describe('A3 · «Traspaso recibido» summary', () => {
  const received = transfer({ status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z', receivedBy: { displayName: 'Laura Méndez' }, lines: [
    { ...lines.arena, receivedQuantity: 24, shortageQuantity: 0, surplusQuantity: 0, destinationProductName: 'Arena aglutinante para gato Ever Clean 9 kg' },
    { ...lines.arnes, receivedQuantity: 6, shortageQuantity: 0, surplusQuantity: 0, destinationProductName: 'Arnés Acolchado para Paseo', destinationVariantName: 'Mediano', warnings: ['COPY_CODE_DROPPED'] },
  ] })
  it('lists each outcome with an icon in its tone, a title and a description, and says which copies were created', () => {
    const wrapper = mount(TransferReceived, { props: { transfer: received, now: new Date('2026-12-09T20:00:00.000Z'), copies: ['arnes'], copyPrices: true }, global: { stubs } })
    const items = wrapper.findAll('[data-testid="received-item"]')
    expect(items.map(item => item.attributes('data-tone'))).toEqual(['success', 'success', 'warning'])
    expect(items.every(item => item.find('.tr-done-icon').exists())).toBe(true)
    expect(items[0]!.get('.tr-done-title').text()).toBe('30 piezas entraron a tu stock')
    expect(items[1]!.get('.tr-done-title').text()).toBe('Se creó Arnés Acolchado para Paseo · Mediano')
    expect(items[1]!.get('.tr-done-text').text()).toBe('Con los precios de CEDIS. El próximo traspaso de este producto se guarda ahí solo.')
    expect(items[2]!.get('.tr-done-title').text()).toBe('Arnés Acolchado para Paseo · Mediano')
  })
  it('the panel passes the copies it asked for', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockResolvedValue({ ...received, version: 3 })
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-received"]').text()).toContain('Se creó Arnés Acolchado para Paseo · Mediano')
    wrapper.unmount()
  })
})

describe('A4 · stale draft feedback', () => {
  it('drops the out-of-stock banner and footer once the short line is removed or edited', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockRejectedValue(httpError(409, 'TRANSFER_INSUFFICIENT_STOCK', { details: { shortages: [{ lineId: 'arena', productId: 'p-arena', variantId: null, lotId: null, required: 24, available: 0 }] } }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-testid="transfer-error"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('envías 24 y hay 0 disponibles')
    await wrapper.get('[data-testid="draft-line-arena"] .tr-remove').trigger('click')
    expect(wrapper.find('[data-testid="transfer-error"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('envías 24 y hay 0 disponibles')
    wrapper.unmount()
  })
  it('says «Tus cambios no se han guardado» on a saved draft, «No se guardó nada todavía» on a new one', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    let wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.findAll('[data-testid="line-quantity"]')[0]!.setValue('0')
    await wrapper.get('[data-testid="draft-save"]').trigger('click')
    expect(wrapper.get('[role="alert"].rc-alert').text()).toContain('Tus cambios no se han guardado')
    wrapper.unmount()
    wrapper = mountPanel(null); await flushPromises()
    await wrapper.get('[data-testid="draft-save"]').trigger('click')
    expect(wrapper.get('[role="alert"].rc-alert').text()).toContain('No se guardó nada todavía')
    // M4: field errors sit under their field in the danger tone, never in the amber notice tile.
    expect(wrapper.get('[data-testid="field-error-destination"]').classes()).toContain('tr-field-error')
    expect(wrapper.get('[data-testid="field-error-destination"]').text()).toBe('Elige la sucursal a la que envías.')
    wrapper.unmount()
  })
})

describe('M1, M2 · confirmations', () => {
  it('send and delete have no empty body; the known shortage blocks sending with a reason', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue({ ...draft, lines: [{ ...lines.arena, availableAtSource: available(30) }, { ...lines.croqueta, availableAtSource: available(4) }] })
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.get('[data-testid="draft-send"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="draft-blocker"]').text()).toBe('1 producto no alcanza con lo disponible en CEDIS')
    await wrapper.findAll('[data-testid="line-quantity"]')[1]!.setValue('4')
    expect(wrapper.get('[data-testid="draft-send"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    expect(wrapper.find('[data-testid="modal-body"]').exists()).toBe(false)
    await wrapper.get('[data-testid="modal"] button').trigger('click')
    await wrapper.get('[data-testid="draft-delete"]').trigger('click')
    expect(wrapper.find('[data-testid="modal-body"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('M7, M8 · product search', () => {
  const searchContext = { userId: 'u', tenantId: 'cedis', ready: true, canReadProduct: true }
  it('shows SKU and availability, keeps the focus after a click-add and moves with the arrows', async () => {
    catalog.items = [product('a', 'Arena Ever Clean 9 kg', { sku: 'ARE-EC9', available: 30 }), product('b', 'Arena Ever Clean 4 kg', { sku: 'ARE-EC4', available: 1 })]
    const wrapper = mount(TransferProductSearch, { props: { context: searchContext, label: 'Agregar producto', placeholder: 'Escanea' }, global: { stubs }, attachTo: document.body })
    const input = wrapper.get('[data-testid="product-search"]')
    await input.setValue('Arena')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    expect(wrapper.findAll('[role="option"]').map(option => option.text())).toEqual(['Arena Ever Clean 9 kgARE-EC9 · Disponible 30', 'Arena Ever Clean 4 kgARE-EC4 · Disponible 1'])
    ;(input.element as HTMLInputElement).focus()
    await wrapper.findAll('[data-testid="product-result"]')[0]!.trigger('click'); await nextTick()
    expect(document.activeElement).toBe(input.element)
    await input.setValue('Arena')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[1]!.attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })
    expect((wrapper.emitted('pick') ?? []).map(([item]) => (item as { id: string }).id)).toEqual(['a', 'b'])
    wrapper.unmount()
  })
  it('seeds «Disponible» on a new draft line from the search', async () => {
    catalog.items = [product('p-x', 'Acondicionador de Agua 250 ml', { sku: 'ACO-250', available: 0 })]
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    const wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.get('[data-testid="product-search"]').setValue('Acond')
    await wrapper.get('[data-testid="product-result"]').trigger('click')
    const all = wrapper.findAll('[data-testid^="draft-line-"]')
    const line = all[all.length - 1]!
    expect(line.text()).toContain('ACO-250')
    expect(line.get('[data-testid="line-available"]').text()).toBe('0')
    wrapper.unmount()
  })
})

describe('M9 · receive tools', () => {
  beforeEach(() => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('ASK'))
  })
  it('scans to add one, filters «Revisar» and says the policy', async () => {
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    const scan = wrapper.get('[data-testid="receive-scan"]')
    await scan.setValue('ARE-EC9')
    await scan.trigger('keydown', { key: 'Enter' })
    expect((wrapper.get('[data-testid="receive-row"][data-line="arena"] [data-testid="line-quantity"]').element as HTMLInputElement).value).toBe('25')
    expect(wrapper.get('[data-testid="receive-scan-status"]').text()).toBe('Se sumó 1 a Arena aglutinante para gato Ever Clean 9 kg: llegan 25 de 24.')
    await scan.setValue('zzz')
    await scan.trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('[data-testid="receive-scan-status"]').text()).toBe('«zzz» no está en este traspaso.')
    await wrapper.get('.seg-item[data-value="review"]').trigger('click')
    expect(wrapper.findAll('[data-testid="receive-row"]').map(row => row.attributes('data-line'))).toEqual(['arena', 'arnes', 'amox'])
    expect(wrapper.text()).toContain('Productos nuevos: preguntar')
    wrapper.unmount()
  })
  it('M6 · the summary says «N de M listos», «Faltan N piezas» and «Sobra N»', async () => {
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    await wrapper.get('[data-testid="receive-row"][data-line="croqueta"] [data-testid="line-quantity"]').setValue('11')
    await wrapper.get('[data-testid="receive-row"][data-line="amox"] [data-testid="line-quantity"]').setValue('11')
    const summary = wrapper.get('[data-testid="transfer-summary"]').text()
    expect(summary).toContain('1 de 4 listos')
    expect(summary).toContain('Falta 1 pieza')
    expect(summary).toContain('Sobra 1')
    expect(summary).not.toMatch(/piezas en|productos completos/)
    wrapper.unmount()
  })
  it('B7 · reopening never seeds the form from a cached preview before the refetch lands', async () => {
    let wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    wrapper.unmount()
    const changed = preview('ASK'); changed.lines[1]!.proposal.linkedFromFolio = 'T-0240'
    let resolve!: (value: typeof changed) => void
    vi.mocked(transfersApi.receivePreview).mockImplementation(() => new Promise(done => { resolve = done }))
    wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    expect(wrapper.find('[data-testid="receive-row"]').exists()).toBe(false)
    resolve(changed); await flushPromises()
    expect(wrapper.get('[data-testid="receive-row"][data-line="croqueta"]').text()).toContain('Vinculado en T-0240')
    wrapper.unmount()
  })
})

describe('M10 · resolve shortage', () => {
  it('explains the disabled button and says «a tu stock» without lots', async () => {
    const wrapper = mount(TransferShortageResolver, { props: { line: transferLine({ ...lines.croqueta, shortageQuantity: 1, sentLots: [] }), sourceName: 'CEDIS', primary: true }, global: { stubs } })
    expect(wrapper.get('[data-testid="shortage-pending"]').text()).toBe('Falta: elige qué pasa · escribe el motivo')
    expect(wrapper.text()).toContain('La pieza regresa a tu stock.')
    expect(wrapper.text()).not.toContain('lote')
    await wrapper.findAll('[role="radio"]')[1]!.trigger('click')
    expect(wrapper.get('[data-testid="shortage-pending"]').text()).toBe('Falta: escribe el motivo')
    await wrapper.get('[data-testid="shortage-reason"]').setValue('Se rompió')
    expect(wrapper.find('[data-testid="shortage-pending"]').exists()).toBe(false)
  })
})

describe('B3 · «Cancelar envío…» from a row', () => {
  it('opens the cancel dialog once the transfer loads, and says it consumed the action', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context: full, initialAction: 'cancel' }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[data-testid="cancel-reason"]').exists()).toBe(true)
    expect(wrapper.emitted('action-done')).toHaveLength(1)
    wrapper.unmount()
  })
  it('does nothing on a transfer that cannot be cancelled', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'INCOMING' }))
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context: { ...full, canReceive: false }, initialAction: 'cancel' }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[data-testid="modal"]').exists()).toBe(false)
    expect(wrapper.emitted('action-done')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('B10 · closed detail', () => {
  it('says when it closed and keeps a resolved surplus out of the warning tone', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING', status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z', lines: [
      { ...lines.croqueta, receivedQuantity: 11, shortageQuantity: 0, surplusQuantity: 1, surplusNote: 'Extra' },
      { ...lines.amox, receivedQuantity: 10, shortageQuantity: 2, surplusQuantity: 0, shortageResolution: { action: 'WRITE_OFF', reason: 'x', resolvedAt: '2026-12-10T15:05:00.000Z', resolvedBy: { displayName: 'Rita' } } },
    ] }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.get('.order-header-meta').text()).toContain('cerrado')
    expect(wrapper.find('.hf-status-badge[data-tone="warning"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('A5, M14 · settings', () => {
  it('maps FOLIO_NUMBER_IN_USE to the «Siguiente número» field and the save bar; Descartar reverts', async () => {
    const wrapper = mount(TransferSettingsForm, { props: { settings, canUpdate: true, serverError: 'FOLIO_NUMBER_IN_USE' }, global: { stubs } })
    expect(wrapper.get('[data-testid="settings-next-folio-error"]').text()).toBe('Ese número volvería a emitir un folio que ya existe. Elige un número mayor o cambia el prefijo.')
    expect(wrapper.get('[data-testid="settings-next-folio"]').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('.hf-save-bar').text()).toContain('No se guardó')
    expect(wrapper.find('.hf-save-bar__discard').exists()).toBe(false)
    await wrapper.get('[data-testid="settings-stale-days"]').setValue('9')
    expect(wrapper.find('.hf-save-bar__discard').exists()).toBe(true)
    await wrapper.get('.hf-save-bar__discard').trigger('click')
    expect((wrapper.get('[data-testid="settings-stale-days"]').element as HTMLInputElement).value).toBe('3')
    expect(wrapper.emitted('discard')).toBeUndefined()
  })
})
