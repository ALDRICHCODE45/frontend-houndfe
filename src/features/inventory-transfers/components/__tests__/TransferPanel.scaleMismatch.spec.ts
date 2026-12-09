import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferPanel from '../TransferPanel.vue'
import { branchesApi, transfersApi } from '../../api/transfers.api'
import type { TransferPanelContext } from '../../composables/useTransferPanel'
import { httpError, preview, transfer } from '../../__tests__/fixtures'

// Contract update (doc 71 §9, §11; doc 73 §10.2): a 409 TRANSFER_SCALE_MISMATCH names the failing lines in
// details.mismatches; the receive checklist marks exactly those rows and blocks them until another product is chosen.
vi.mock('../../api/transfers.api', () => ({
  transfersApi: { list: vi.fn(), get: vi.fn(), receivePreview: vi.fn(), create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  return {
    usePurchaseOrderProducts: () => ({ search: shallowRef(''), items: computed(() => []), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
    usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }),
  }
})
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({ useLeaveGuard: vi.fn(), confirmLeave: vi.fn().mockResolvedValue(true) }))

const stubs = { Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true }
const full: TransferPanelContext = { userId: 'u', tenantId: 'ikaan', ready: true, canRead: true, canCreate: true, canSend: true, canCancel: true, canReceive: true, canResolve: true, canReadProduct: true }
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
  vi.mocked(transfersApi.get).mockResolvedValue(transfer())
  vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
})

describe('receive refused with TRANSFER_SCALE_MISMATCH', () => {
  it('marks the rows named in details.mismatches, offers only «Elegir otro producto» and blocks «Recibir»', async () => {
    vi.mocked(transfersApi.receive).mockRejectedValue(httpError(409, 'TRANSFER_SCALE_MISMATCH', { details: { mismatches: [
      { lineId: 'croqueta', productId: 'p-croqueta', variantId: null, destinationProductId: 'd-croqueta', quantityScale: 1000, productQuantityScale: 1 },
    ] } }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = mount(TransferPanel, { props: { transferId: 't-235', context: full }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[data-testid="summary-blocker"]').exists()).toBe(false)
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toContain('no puede recibir uno de los renglones')
    const croqueta = wrapper.get('[data-testid="receive-row"][data-line="croqueta"]')
    expect(croqueta.get('[data-testid="row-destination"]').text()).toContain('Otra unidad: elige otro producto')
    expect(wrapper.get('[data-testid="receive-detail-croqueta"]').findAll('[role="radio"]').map(item => item.text())).toEqual([expect.stringContaining('Elegir otro producto')])
    expect(wrapper.get('[data-testid="receive-row"][data-line="arena"]').get('[data-testid="row-destination"]').text()).not.toContain('Otra unidad')
    expect(wrapper.findAll('[data-testid="summary-blocker"]').map(item => item.text())).toContain('Elige dónde se guarda Croqueta Diamond Naturals Cordero y Arroz 13.6 kg')
    expect(wrapper.get('[data-testid="submit-receive"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
