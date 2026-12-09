import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferPanel from '../TransferPanel.vue'
import { branchesApi, transfersApi } from '../../api/transfers.api'
import type { TransferPanelContext } from '../../composables/useTransferPanel'
import { httpError, lines, preview, transfer, transferLine } from '../../__tests__/fixtures'

// Verify findings M1, M2 and the LOW items of the first correction round, plus the backend's new read fields.
vi.mock('../../api/transfers.api', () => ({
  transfersApi: { list: vi.fn(), get: vi.fn(), receivePreview: vi.fn(), create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  branchesApi: { list: vi.fn() },
  transferSettingsApi: { get: vi.fn(), update: vi.fn() },
}))
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef } = await import('vue')
  return {
    usePurchaseOrderProducts: () => ({ search: shallowRef(''), items: shallowRef([]), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
    usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }),
  }
})
const stubs = {
  Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open" data-testid="modal"><p>{{ description }}</p><slot name="body"/><slot name="footer"/></aside>' },
  DropdownMenu: { template: '<div><slot/></div>' },
  HfCombobox: { props: ['modelValue', 'items', 'label'], template: '<div class="combo" />' },
}
const full: TransferPanelContext = { userId: 'u', tenantId: 'cedis', ready: true, canRead: true, canCreate: true, canSend: true, canCancel: true, canReceive: true, canResolve: true, canReadProduct: true }
function mountPanel(transferId: string | null, context: Partial<TransferPanelContext> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = mount(TransferPanel, { props: { transferId, context: { ...full, ...context } }, global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
  return Object.assign(wrapper, { invalidated: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]) })
}
const draft = transfer({ status: 'DRAFT', direction: 'OUTGOING', version: 1, sentAt: null, sentBy: null, lines: [lines.arena, lines.croqueta] })
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
})

describe('M1: conflicts reload what the copy says was reloaded', () => {
  it.each(['TRANSFER_STATE_CONFLICT', 'VERSION_CONFLICT'])('refetches the transfer after %s on send', async code => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockRejectedValue(httpError(409, code))
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(transfersApi.get).toHaveBeenCalledTimes(1)
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(transfersApi.get).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toContain('Ya se cargó')
    wrapper.unmount()
  })
  it('refetches the transfer and the preview after a conflict on receive', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockRejectedValue(httpError(409, 'VERSION_CONFLICT'))
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(transfersApi.get).toHaveBeenCalledTimes(2)
    expect(transfersApi.receivePreview).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
  it('refetches after TRANSFER_NO_SHORTAGE on resolve', async () => {
    const differences = transfer({ direction: 'OUTGOING', status: 'RECEIVED_WITH_DIFFERENCES', version: 3, receivedAt: '2026-12-09T19:22:00.000Z', lines: [transferLine({ ...lines.amox, receivedQuantity: 10, shortageQuantity: 2 })] })
    vi.mocked(transfersApi.get).mockResolvedValue(differences)
    vi.mocked(transfersApi.resolveShortage).mockRejectedValue(httpError(409, 'TRANSFER_NO_SHORTAGE'))
    const wrapper = mountPanel('t-235'); await flushPromises()
    const block = wrapper.get('[data-testid="shortage-block"]')
    await block.findAll('[role="radio"]')[1]!.trigger('click')
    await block.get('[data-testid="shortage-reason"]').setValue('Se rompió')
    await block.get('[data-testid="resolve-shortage"]').trigger('click'); await flushPromises()
    expect(transfersApi.get).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})

describe('M2: a branch switch never shows the previous branch transfer', () => {
  it('drops the answered transfer and closes when the tenant changes', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ direction: 'OUTGOING' }))
    vi.mocked(transfersApi.cancel).mockResolvedValue(transfer({ direction: 'OUTGOING', status: 'CANCELLED', version: 3 }))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.get('[data-testid="cancel-transfer"]').trigger('click')
    await wrapper.get('[data-testid="cancel-reason"]').setValue('No llegó')
    await wrapper.get('[data-testid="confirm-cancel"]').trigger('click'); await flushPromises()
    vi.mocked(transfersApi.get).mockRejectedValue(httpError(404, 'NOT_FOUND'))
    await wrapper.setProps({ context: { ...full, tenantId: 'ikaan' } }); await flushPromises()
    expect(wrapper.emitted('closed')).toBeTruthy()
    expect(wrapper.get('[data-testid="transfer-title"]').text()).toBe('Traspaso')
    expect(wrapper.text()).not.toContain('Cancelado')
    wrapper.unmount()
  })
})

describe('LOW items', () => {
  it('NOT_FOUND on send names a missing product, variant or lot, not a missing transfer', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockRejectedValue(httpError(404, 'NOT_FOUND'))
    const wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="transfer-error"]').text()).toBe('Un producto, variante o lote del traspaso ya no existe en esta sucursal. Quítalo del traspaso o vuelve a agregarlo.')
    wrapper.unmount()
  })
  it.each([
    [403, 'TRANSFER_NOT_DESTINATION', 'Solo la sucursal que recibe puede ver la propuesta y recibir este traspaso.'],
    [404, 'NOT_FOUND', 'Este traspaso no existe o es de otra sucursal.'],
    [409, 'TRANSFER_STATE_CONFLICT', 'Este traspaso ya no está por recibir: se recibió o se canceló.'],
  ])('maps a %s %s of the receive preview', async (status, code, text) => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockRejectedValue(httpError(status, code))
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    expect(wrapper.get('[data-testid="preview-error"]').text()).toContain(text)
    wrapper.unmount()
  })
  it('refreshes the product searches after receiving, so a copied product shows up', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(preview('AUTO'))
    vi.mocked(transfersApi.receive).mockResolvedValue(transfer({ status: 'RECEIVED', version: 3 }))
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    await wrapper.get('[data-testid="submit-receive"]').trigger('click'); await flushPromises()
    expect(wrapper.invalidated()).toEqual(expect.arrayContaining(['procurement-purchase-order-products', 'procurement-purchase-order-variants', 'products']))
    wrapper.unmount()
  })
  it('keeps the hand-picked lots of a draft when it is saved again', async () => {
    const withLots = { ...draft, lines: [{ ...lines.amox, requestedLots: [{ lotId: 'lot-2', quantity: 4 }, { lotId: 'lot-1', quantity: 8 }], sentLots: null, untrackedQuantity: null }] }
    vi.mocked(transfersApi.get).mockResolvedValue(withLots)
    vi.mocked(transfersApi.updateDraft).mockResolvedValue({ ...withLots, version: 2 })
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.get('[data-testid="draft-line-amox"]').text()).toContain('Lotes elegidos')
    await wrapper.get('[data-testid="draft-notes"]').setValue('Con lotes')
    await wrapper.get('[data-testid="draft-save"]').trigger('click'); await flushPromises()
    expect(vi.mocked(transfersApi.updateDraft).mock.calls[0]![1].lines).toEqual([{ productId: 'p-amox', variantId: null, quantity: 12, lots: [{ lotId: 'lot-2', quantity: 4 }, { lotId: 'lot-1', quantity: 8 }] }])
    wrapper.unmount()
  })
  it('retrying an uncertain send shows the sent notice and clears the pending send', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(draft)
    vi.mocked(transfersApi.send).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ ...draft, status: 'SENT', version: 2 })
    const wrapper = mountPanel('t-235'); await flushPromises()
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('El resultado no está confirmado')
    await wrapper.get('[data-testid="retry-command"]').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('Traspaso T-0235 enviado. El stock ya salió de CEDIS.')
    expect(wrapper.find('[data-testid="confirm-send"]').exists()).toBe(false)
    // §4.2: a replay answers the stored response, so the live GET is read again.
    expect(transfersApi.get).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})

describe('a line received as 0 (§10.2, §12.20)', () => {
  it('shows «No llegó» from NOT_RECEIVED in the result, with no «Se guardó en»', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ status: 'RECEIVED_WITH_DIFFERENCES', receivedAt: '2026-12-09T19:22:00.000Z', lines: [
      { ...lines.arena, receivedQuantity: 24, shortageQuantity: 0, surplusQuantity: 0, destinationProductName: 'Arena aglutinante para gato Ever Clean 9 kg' },
      { ...lines.arnes, receivedQuantity: 0, shortageQuantity: 6, surplusQuantity: 0, destinationProductName: null, destinationVariantName: null, warnings: ['NOT_RECEIVED'] },
    ] }))
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    expect(wrapper.text()).toContain('No llegó')
    expect(wrapper.text()).not.toContain('Aviso de la recepción: NOT_RECEIVED')
    wrapper.unmount()
  })
})

describe('backend read fields (optional until handoff 71 lists them)', () => {
  it('shows «Vinculado en T-…» when the preview carries linkedFromFolio', async () => {
    const withFolio = preview('ASK')
    withFolio.lines[1]!.proposal.linkedFromFolio = 'T-0231'
    vi.mocked(transfersApi.get).mockResolvedValue(transfer())
    vi.mocked(transfersApi.receivePreview).mockResolvedValue(withFolio)
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    expect(wrapper.get('[data-testid="receive-row"][data-line="croqueta"] [data-testid="row-destination"]').text()).toContain('Vinculado en T-0231')
    wrapper.unmount()
  })
  it('shows «Se guardó en …» with the destination names after receiving', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(transfer({ status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z', lines: [{ ...lines.arnes, receivedQuantity: 6, shortageQuantity: 0, surplusQuantity: 0, destinationProductName: 'Arnés Acolchado Talla M', destinationVariantName: 'M' }] }))
    const wrapper = mountPanel('t-235', { tenantId: 'ikaan' }); await flushPromises()
    expect(wrapper.text()).toContain('Se guardó en')
    expect(wrapper.text()).toContain('Arnés Acolchado Talla M · M')
    wrapper.unmount()
  })
  it('shows «Disponible en CEDIS» on the draft when the source sees availableAtSource', async () => {
    const available = (quantity: number) => ({ quantity, quantityScale: 1, displayUnit: null, quantityDisplay: String(quantity) })
    vi.mocked(transfersApi.get).mockResolvedValue({ ...draft, lines: [{ ...lines.arena, availableAtSource: available(30) }, { ...lines.croqueta, availableAtSource: available(4) }] })
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(wrapper.get('[role="columnheader"][title="Disponible en CEDIS"]').text()).toBe('Disponible')
    expect(wrapper.get('[data-testid="draft-line-arena"] [data-testid="line-available"]').text()).toBe('30')
    expect(wrapper.get('[data-testid="draft-line-croqueta"] [data-testid="line-available"]').text()).toBe('4')
    // §11: warn before sending when a quantity is more than what is available now.
    expect(wrapper.get('[data-testid="draft-line-croqueta"]').text()).toContain('Envías 10 y hay 4 disponibles: no alcanzará al enviar.')
    expect(wrapper.get('[data-testid="draft-line-arena"]').text()).not.toContain('no alcanzará')
    // Audit M2: the known rejection blocks «Enviar» and says why in the footer checklist.
    expect(wrapper.get('[data-testid="draft-send"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="draft-blocker"]').text()).toBe('1 producto no alcanza con lo disponible en CEDIS')
    wrapper.unmount()
  })
})

// Integration smoke (odd/audit/integration-smoke/report.md) M2, M3, L1, L2, L6.
describe('integration smoke · result and draft', () => {
  const closed = (patch: Partial<typeof lines.arena>[]) => transfer({ status: 'RECEIVED', direction: 'OUTGOING', receivedAt: '2026-12-09T19:22:00.000Z', lines: [
    { ...lines.arena, receivedQuantity: 24, shortageQuantity: 0, surplusQuantity: 0, destinationProductName: 'Arena aglutinante para gato Ever Clean 9 kg', ...patch[0] },
    { ...lines.arnes, receivedQuantity: 0, shortageQuantity: 6, surplusQuantity: 0, ...patch[1],
      shortageResolution: { action: 'RETURN_TO_SOURCE', reason: 'No venía en la caja', resolvedAt: '2026-12-09T19:30:00.000Z', resolvedBy: { displayName: 'Rita' } } },
  ] })
  const cellsOf = (wrapper: ReturnType<typeof mountPanel>, index: number) => wrapper.findAll('.tr-line')[index]!.findAll('[role="cell"]')
  it('M3: a line received as 0 reads «No llegó» under «Se guardó en», even with an older destination name', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(closed([{}, { destinationProductName: 'Arnés Acolchado para Paseo', destinationVariantName: 'Mediano' }]))
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(cellsOf(wrapper, 1)[4]!.text()).toBe('No llegó')
    expect(cellsOf(wrapper, 1)[4]!.find('.tr-dest').classes()).toContain('is-muted')
    wrapper.unmount()
  })
  it('L2: the same product reads «Mismo producto» instead of repeating its name', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(closed([{}, { warnings: ['NOT_RECEIVED'] }]))
    const wrapper = mountPanel('t-235'); await flushPromises()
    expect(cellsOf(wrapper, 0)[4]!.text()).toBe('Mismo producto')
    wrapper.unmount()
  })
  it('M2, L1: the result badge wraps inside its column and never stretches to the cell', async () => {
    vi.mocked(transfersApi.get).mockResolvedValue(closed([{}, { warnings: ['NOT_RECEIVED'] }]))
    const wrapper = mountPanel('t-235'); await flushPromises()
    const badge = cellsOf(wrapper, 1)[3]!.get('.hf-status-badge')
    expect(badge.text()).toBe('Faltó 6 · devuelto a su stock')
    expect(badge.attributes('data-wrap')).toBe('true')
    expect(cellsOf(wrapper, 0)[3]!.get('.hf-status-badge').attributes('data-wrap')).toBe('true')
    wrapper.unmount()
  })
  it('L6: «Enviar» stays disabled on an empty new transfer and says what is missing', async () => {
    const wrapper = mountPanel(null); await flushPromises()
    const send = wrapper.get('[data-testid="draft-send"]')
    expect(send.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="draft-send-missing"]').text()).toBe('Para enviar, elige la sucursal y agrega productos')
    expect(send.attributes('aria-describedby')).toBe('draft-blocker-note')
    expect(wrapper.get('#draft-blocker-note').text()).toBe('No se puede enviar: para enviar, elige la sucursal y agrega productos.')
    wrapper.unmount()
  })
})
