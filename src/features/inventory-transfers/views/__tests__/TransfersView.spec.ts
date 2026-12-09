import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransfersView from '../TransfersView.vue'
import { branchesApi, transferSettingsApi, transfersApi } from '../../api/transfers.api'
import type { TransferListInput } from '../../interfaces/transfer.types'
import { settings, transfer } from '../../__tests__/fixtures'

vi.mock('../../api/transfers.api', () => ({
  transfersApi: { list: vi.fn(), get: vi.fn(), receivePreview: vi.fn(), create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
const grants = new Set<string>()
const auth = vi.hoisted(() => ({ store: null as unknown as { currentTenantId: string } }))
vi.mock('@/features/auth/stores/useAuthStore', async () => {
  const { reactive } = await import('vue')
  auth.store = reactive({ user: { id: 'u' }, currentTenantId: 'cedis', currentTenant: { id: 'cedis', name: 'CEDIS' }, authPhase: 'authenticated', permissionsLoaded: true, userCan: (action: string, subject: string) => grants.has(`${action}:${subject}`) })
  return { useAuthStore: () => auth.store }
})
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({ useLeaveGuard: vi.fn(), confirmLeave: vi.fn().mockResolvedValue(true) }))

const stubs = {
  Card: { template: '<div><slot/></div>' }, Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Slideover: { props: ['open', 'title'], template: '<section v-if="open" role="dialog" :data-title="title"><slot name="content"/><slot name="body"/></section>' },
  TransferList: { props: ['items', 'loading', 'canCreate'], emits: ['open', 'create'], template: '<div><slot name="filters"/><slot name="above"/><button v-for="item in items" :key="item.id" type="button" data-testid="transfer-row" @click="$emit(\'open\', item)">{{ item.folio }}</button></div>' },
  ToolbarSelectFilter: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div data-testid="status-filter"><button v-for="item in items" :key="item.value" type="button" class="status-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  TransferPanel: { props: ['transferId'], template: '<div data-testid="transfer-panel" :data-id="String(transferId)" />' },
  TransferSettingsForm: { props: ['settings'], template: '<div data-testid="settings-form" />' },
}
async function mountView(path = '/inventory/transfers') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/inventory/transfers', component: TransfersView }] })
  await router.push(path); await router.isReady()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount({ template: '<router-view />' }, { global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}
const listCalls = () => vi.mocked(transfersApi.list).mock.calls.map(([input]) => input as TransferListInput)
beforeEach(() => {
  vi.resetAllMocks()
  grants.clear(); grants.add('read:BranchTransfer')
  vi.mocked(transfersApi.list).mockImplementation(async (input: TransferListInput) => input.stale
    ? { items: [transfer({ id: 't-231', folio: 'T-0231', stale: true })], total: 2, page: 1, limit: input.limit }
    : { items: [transfer()], total: 1, page: 1, limit: input.limit })
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
  vi.mocked(transferSettingsApi.get).mockResolvedValue(settings)
})

describe('Traspasos page (design 01 · bandeja)', () => {
  it('lists every transfer by default and moves between the tabs with role=sent|incoming|all in the URL', async () => {
    const { wrapper, router } = await mountView()
    expect(wrapper.get('h1').text()).toBe('Traspasos')
    expect(listCalls()).toContainEqual({ role: 'all', page: 1, limit: 25 })
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map(tab => [tab.get('.hf-views__name').text(), tab.attributes('aria-selected')])).toEqual([['Enviados', 'false'], ['Por recibir', 'false'], ['Todos', 'true']])
    expect(tabs[2]!.text()).toBe('Todos1')
    await wrapper.get('[data-testid="transfer-tab-incoming"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.vista).toBe('incoming')
    expect(listCalls()).toContainEqual({ role: 'incoming', page: 1, limit: 25 })
    await wrapper.get('[data-testid="transfer-tab-sent"]').trigger('click'); await flushPromises()
    expect(listCalls()).toContainEqual({ role: 'sent', page: 1, limit: 25 })
    wrapper.unmount()
  })
  it('reads the tab, status and stale filter from the URL', async () => {
    const { wrapper } = await mountView('/inventory/transfers?vista=sent&estado=SENT&atorados=1')
    expect(listCalls()).toContainEqual({ role: 'sent', status: 'SENT', stale: true, page: 1, limit: 25 })
    expect(wrapper.get('[data-testid="transfer-stale-filter"]').attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
  })
  it('filters the stuck ones with stale=true and explains what to do in the warning strip', async () => {
    grants.add('read:BranchTransferSettings')
    const { wrapper, router } = await mountView('/inventory/transfers?vista=sent')
    expect(listCalls()).toContainEqual({ role: 'sent', stale: true, page: 1, limit: 1 })
    const chip = wrapper.get('[data-testid="transfer-stale-filter"]')
    expect(chip.text()).toContain('Atorados en «Enviado» · 2')
    expect(wrapper.get('[data-testid="transfer-stale-strip"]').text()).toBe('2 traspasos llevan más de 3 días en «Enviado». Pide a la sucursal que los reciba, o cancela el envío para regresar el stock.')
    await chip.trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.atorados).toBe('1')
    expect(listCalls()).toContainEqual({ role: 'sent', stale: true, page: 1, limit: 25 })
    wrapper.unmount()
  })
  it('words the strip for the receiving branch, with its own staleDays when it can read them', async () => {
    let view = await mountView('/inventory/transfers?vista=incoming')
    expect(view.wrapper.get('[data-testid="transfer-stale-strip"]').text()).toBe('2 traspasos llevan varios días en «Enviado». Si ya llegaron, recíbelos para que el stock aparezca aquí.')
    view.wrapper.unmount()
    grants.add('read:BranchTransferSettings')
    view = await mountView('/inventory/transfers?vista=incoming')
    expect(view.wrapper.get('[data-testid="transfer-stale-strip"]').text()).toBe('2 traspasos llevan más de 3 días en «Enviado». Si ya llegaron, recíbelos para que el stock aparezca aquí.')
    view.wrapper.unmount()
  })
  it('uses the backend counts on every tab and the real staleDays of the list when present', async () => {
    vi.mocked(transfersApi.list).mockImplementation(async (input: TransferListInput) => input.stale
      ? { items: [transfer({ id: 't-231', stale: true, staleDays: 5 })], total: 2, page: 1, limit: input.limit, staleDays: 5, counts: { sent: 234, incoming: 3, stale: 2 } }
      : { items: [transfer({ staleDays: 5 })], total: 1, page: 1, limit: input.limit, staleDays: 5, counts: { sent: 234, incoming: 3, stale: 2 } })
    const { wrapper } = await mountView('/inventory/transfers?vista=incoming')
    // §12.17 (2026-12-09): incoming counts only SENT pending, so «Todos» has no total from counts.
    expect(wrapper.findAll('[role="tab"]').map(tab => tab.text())).toEqual(['Enviados234', 'Por recibir3', 'Todos'])
    expect(wrapper.get('[data-testid="transfer-stale-strip"]').text()).toBe('2 traspasos llevan más de 5 días en «Enviado». Si ya llegaron, recíbelos para que el stock aparezca aquí.')
    wrapper.unmount()
  })
  it('A1 · puts «Configuración» and «Nuevo traspaso» in the page header, not in the toolbar', async () => {
    grants.add('create:BranchTransfer'); grants.add('read:BranchTransferSettings')
    const { wrapper } = await mountView()
    const header = wrapper.get('[data-testid="transfers-header"]')
    expect(header.find('[data-testid="open-transfer-settings"]').exists()).toBe(true)
    expect(header.find('[data-testid="new-transfer"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('B2 · words the subtitle for the branch that mostly receives or mostly sends', async () => {
    vi.mocked(transfersApi.list).mockImplementation(async (input: TransferListInput) => ({ items: [], total: 0, page: 1, limit: input.limit, counts: { sent: 0, incoming: 3, stale: 0 } }))
    let view = await mountView()
    expect(view.wrapper.get('.hf-page-subtitle').text()).toBe('Mercancía entre tus sucursales. Lo que te envían aparece en «Por recibir».')
    view.wrapper.unmount()
    vi.mocked(transfersApi.list).mockImplementation(async (input: TransferListInput) => ({ items: [], total: 0, page: 1, limit: input.limit, counts: { sent: 3, incoming: 0, stale: 0 } }))
    view = await mountView()
    expect(view.wrapper.get('.hf-page-subtitle').text()).toBe('Mercancía entre tus sucursales. Lo que envías sale de tu stock al enviarlo.')
    view.wrapper.unmount()
  })
  it('B3 · closes the list with «N de M traspasos · Más recientes primero»', async () => {
    const { wrapper } = await mountView()
    expect(wrapper.get('[data-testid="transfer-pager"]').text()).toContain('1 de 1 traspaso')
    expect(wrapper.get('[data-testid="transfer-pager"]').text()).toContain('Más recientes primero')
    wrapper.unmount()
  })
  it('filters by status', async () => {
    const { wrapper, router } = await mountView()
    await wrapper.get('.status-item[data-value="RECEIVED_WITH_DIFFERENCES"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.estado).toBe('RECEIVED_WITH_DIFFERENCES')
    expect(listCalls()).toContainEqual({ role: 'all', status: 'RECEIVED_WITH_DIFFERENCES', page: 1, limit: 25 })
    wrapper.unmount()
  })
  it('opens a transfer into ?traspaso and a new draft into ?traspaso=nuevo', async () => {
    grants.add('create:BranchTransfer')
    const { wrapper, router } = await mountView()
    await wrapper.get('[data-testid="transfer-row"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.traspaso).toBe('t-235')
    expect(wrapper.get('[data-testid="transfer-panel"]').attributes('data-id')).toBe('t-235')
    await router.push('/inventory/transfers')
    await wrapper.get('[data-testid="new-transfer"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.traspaso).toBe('nuevo')
    expect(wrapper.get('[data-testid="transfer-panel"]').attributes('data-id')).toBe('null')
    wrapper.unmount()
  })
  it('offers «Nuevo traspaso» only with create:BranchTransfer and «Configuración» only with read:BranchTransferSettings', async () => {
    let view = await mountView()
    expect(view.wrapper.find('[data-testid="new-transfer"]').exists()).toBe(false)
    expect(view.wrapper.find('[data-testid="open-transfer-settings"]').exists()).toBe(false)
    expect(transferSettingsApi.get).not.toHaveBeenCalled()
    view.wrapper.unmount()
    grants.add('create:BranchTransfer'); grants.add('read:BranchTransferSettings')
    view = await mountView()
    expect(view.wrapper.find('[data-testid="new-transfer"]').exists()).toBe(true)
    await view.wrapper.get('[data-testid="open-transfer-settings"]').trigger('click'); await flushPromises()
    expect(view.wrapper.find('[data-testid="settings-form"]').exists()).toBe(true)
    view.wrapper.unmount()
  })
  it('reads nothing and says so without read:BranchTransfer', async () => {
    grants.clear()
    const { wrapper } = await mountView()
    expect(transfersApi.list).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('No tienes acceso a los traspasos de esta sucursal.')
    wrapper.unmount()
  })
})
