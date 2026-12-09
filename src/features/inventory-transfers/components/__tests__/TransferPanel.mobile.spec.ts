import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferPanel from '../TransferPanel.vue'
import { transfersApi } from '../../api/transfers.api'
import { lines, preview, transfer } from '../../__tests__/fixtures'

// Design 04 «Móvil 390»: the same checklist rows as cards, the summary on top and a sticky bar with two equal buttons.
vi.mock('@vueuse/core', async importOriginal => {
  const { shallowRef } = await import('vue')
  return { ...await importOriginal<typeof import('@vueuse/core')>(), useBreakpoints: () => ({ smaller: () => shallowRef(true) }) }
})
vi.mock('../../api/transfers.api', () => ({
  transfersApi: { get: vi.fn(), receivePreview: vi.fn(), receive: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn() },
}))
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef } = await import('vue')
  return {
    usePurchaseOrderProducts: () => ({ search: shallowRef(''), items: shallowRef([]), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
    usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }),
  }
})
const stubs = { Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true, Modal: true, DropdownMenu: true, OrderReferencePicker: true, HfCombobox: true }
const context = { userId: 'u', tenantId: 'ikaan', ready: true, canRead: true, canCreate: false, canSend: false, canCancel: false, canReceive: true, canResolve: false, canReadProduct: true }
beforeEach(() => vi.resetAllMocks())

describe('transfer panel on a phone', () => {
  it('receives with cards, the summary on top and «Recibir» in the sticky bar', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('ASK'))
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context }, global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]], stubs }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.findAll('li[data-testid="receive-row"]')).toHaveLength(4)
    expect(wrapper.get('[data-testid="transfer-summary"]').attributes('data-placement')).toBe('top')
    expect(wrapper.get('[data-testid="submit-receive"]').text()).toBe('Recibir')
    expect(wrapper.get('li[data-line="arnes"]').classes()).toContain('is-flagged')
    expect(wrapper.get('li[data-line="arnes"] [data-testid="row-destination"]').text()).toContain('No existe en IKAAN PETS')
    expect(wrapper.find('.rc-foot').classes()).toContain('is-mobile')
    wrapper.unmount()
  })
  it('A7 · the phone header is a bar: close, one-line meta, title, ⋮ with «Cancelar envío», and a one-line step summary', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context: { ...context, tenantId: 'cedis', canCancel: true } }, global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]], stubs: { ...stubs, DropdownMenu: { props: ['items'], template: '<div data-testid="menu"><slot/><span v-for="item in (items ?? []).flat()" :key="item.label">{{ item.label }}</span></div>' } } }, attachTo: document.body })
    await flushPromises()
    const header = wrapper.get('.order-header')
    expect(header.classes()).toContain('is-mobile')
    expect(header.find('[data-testid="cancel-transfer"]').exists()).toBe(false)
    expect(header.get('[data-testid="menu"]').text()).toContain('Cancelar envío…')
    expect(header.find('ol.order-steps').exists()).toBe(false)
    expect(header.get('[data-testid="step-summary"]').text()).toBe('Paso 3 de 4 · Recibir')
    wrapper.unmount()
  })
  it('shows the result as cards with the surplus note', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z', lines: [{ ...lines.croqueta, receivedQuantity: 11, surplusQuantity: 1, shortageQuantity: 0, surplusNote: 'Venía un bulto extra' }] }))
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context }, global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]], stubs }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.get('.tr-cards li').text()).toContain('Sobró 1')
    expect(wrapper.get('.tr-cards li').text()).toContain('«Venía un bulto extra»')
    wrapper.unmount()
  })
})
