import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptCreateView from '../ReceiptCreateView.vue'
import { goodsReceiptsApi, receivingSettingsApi } from '../../api/goods-receipts.api'
import { purchaseOrdersApi } from '@/features/procurement/purchase-orders/api/purchase-orders.api'
import type { CreateReceiptInput } from '../../interfaces/goods-receipt.types'

vi.mock('../../api/goods-receipts.api', () => ({ goodsReceiptsApi: { create: vi.fn(), get: vi.fn() }, receivingSettingsApi: { get: vi.fn() } }))
vi.mock('@/features/procurement/purchase-orders/api/purchase-orders.api', () => ({ purchaseOrdersApi: { get: vi.fn() } }))
const grants = new Set<string>()
const auth = vi.hoisted(() => ({ store: null as unknown as { currentTenantId: string } }))
vi.mock('@/features/auth/stores/useAuthStore', async () => {
  const { reactive } = await import('vue')
  auth.store = reactive({ user: { id: 'u' }, currentTenantId: 't', authPhase: 'authenticated', permissionsLoaded: true, userCan: (action: string, subject: string) => grants.has(`${action}:${subject}`) })
  return { useAuthStore: () => auth.store }
})
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({ useLeaveGuard: vi.fn() }))

const body: CreateReceiptInput = { orderId: 'order-1', supplierId: 's', receivedAt: '2026-12-09T16:00:00.000Z', payment: { status: 'PAID' }, lines: [{ orderLineId: 'l', productId: 'p', variantId: null, quantity: 1, unitCost: { amount: '1', taxBasis: 'EXCLUDES_TAX' } }] }
const stubs = {
  Card: { template: '<div v-bind="$attrs"><slot/></div>' }, Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  ReceiptForm: { props: ['order', 'settings', 'disabled'], emits: ['submit', 'dirty'], template: '<form data-testid="receipt-form" :data-order="order?.id ?? \'none\'" :data-policy="settings?.overReceiptPolicy ?? \'none\'" @submit.prevent="$emit(\'submit\', body)"><slot name="actions" :mobile="false" /></form>', setup: () => ({ body }) },
}
async function mountView(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/procurement/receipts/nueva', component: ReceiptCreateView }, { path: '/procurement/receipts', component: { template: '<p>List</p>' } }, { path: '/procurement/purchase-orders', component: { template: '<p>Orders</p>' } }] })
  await router.push(path); await router.isReady()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount({ template: '<router-view />' }, { global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}
const order = (status: string) => ({ id: 'order-1', status, version: 2, supplierDisplaySnapshot: { displayName: 'Distribuidora del Norte' }, lines: [], lineDisplaySnapshots: [] })
beforeEach(() => {
  vi.resetAllMocks()
  auth.store.currentTenantId = 't'
  grants.clear(); grants.add('create:ProcurementGoodsReceipt'); grants.add('read:ProcurementPurchaseOrder'); grants.add('read:ProcurementGoodsReceipt')
  vi.mocked(purchaseOrdersApi.get).mockResolvedValue(order('CONFIRMED') as never)
})

describe('receive a purchase order', () => {
  it('loads the order of ?orden into the form, titled «Recibir mercancía»', async () => {
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    expect(wrapper.get('h1').text()).toBe('Recibir mercancía')
    // Design 01: the order supplier rides in the header meta, beside the order status.
    expect(wrapper.get('.rc-header-meta').text()).toContain('Distribuidora del Norte')
    expect(wrapper.get('.rc-header-meta').text()).toContain('Confirmada')
    expect(purchaseOrdersApi.get).toHaveBeenCalledWith('order-1', expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="receipt-form"]').attributes('data-order')).toBe('order-1')
    expect(receivingSettingsApi.get).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('passes the branch settings when they can be read', async () => {
    grants.add('read:ProcurementReceivingSettings')
    vi.mocked(receivingSettingsApi.get).mockResolvedValue({ folioPrefix: 'C', nextFolioNumber: 1, overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null, defaultCostPolicy: 'LAST_COST', version: 1 })
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    expect(wrapper.get('[data-testid="receipt-form"]').attributes('data-policy')).toBe('BLOCK')
    wrapper.unmount()
  })
  it.each(['DRAFT', 'CLOSED', 'CANCELLED'])('refuses a %s order', async status => {
    vi.mocked(purchaseOrdersApi.get).mockResolvedValue(order(status) as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    expect(wrapper.get('[data-testid="receipt-blocked"]').text()).toContain('ya no admite recepciones')
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('registers, then shows the folio with a link to the receipt', async () => {
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue({ id: 'r-9', folio: 'C3036' } as never)
    const { wrapper, router } = await mountView('/procurement/receipts/nueva?orden=order-1')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(goodsReceiptsApi.create).toHaveBeenCalledWith(body, expect.any(String), expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="receipt-created"]').text()).toContain('Recepción C3036 registrada')
    await wrapper.get('[data-testid="view-created-receipt"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/procurement/receipts?recepcion=r-9')
    wrapper.unmount()
  })
  it('maps a rejected receipt to its message and replays an unconfirmed one with the same key', async () => {
    vi.mocked(goodsReceiptsApi.create)
      .mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 409, data: { error: 'LOT_EXPIRATION_MISMATCH' } } }))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ id: 'r-9', folio: 'C3036' } as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(wrapper.get('[data-testid="receipt-create-error"]').text()).toBe('Ese número de lote ya existe con otra fecha de caducidad. Revisa la caducidad o usa otro número de lote.')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(wrapper.get('[data-testid="receipt-create-error"]').text()).toBe('El resultado no está confirmado. Reintenta: no se duplicará la recepción.')
    await wrapper.get('[data-testid="retry-receipt"]').trigger('click'); await flushPromises()
    const calls = vi.mocked(goodsReceiptsApi.create).mock.calls
    expect(calls[2]![1]).toBe(calls[1]![1])
    expect(calls[1]![1]).not.toBe(calls[0]![1])
    expect(wrapper.find('[data-testid="receipt-created"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('direct purchase', () => {
  it('opens the same form without an order and offers another one after registering', async () => {
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue({ id: 'r-1', folio: 'C1' } as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva')
    expect(wrapper.get('h1').text()).toBe('Compra directa')
    expect(purchaseOrdersApi.get).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="receipt-form"]').attributes('data-order')).toBe('none')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    await wrapper.get('[data-testid="another-receipt"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('says why without create:ProcurementGoodsReceipt', async () => {
    grants.delete('create:ProcurementGoodsReceipt')
    const { wrapper } = await mountView('/procurement/receipts/nueva')
    expect(wrapper.get('[data-testid="receipt-blocked"]').text()).toBe('No tienes permiso para recibir mercancía en esta sucursal.')
    wrapper.unmount()
  })
})

describe('verify L3 and owner decision', () => {
  it('keeps the folio on screen when the order re-reads as no longer receivable after the receipt', async () => {
    vi.mocked(purchaseOrdersApi.get).mockResolvedValueOnce(order('PARTIALLY_RECEIVED') as never).mockResolvedValue(order('CLOSED') as never)
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue({ id: 'r-9', folio: 'C3036' } as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(purchaseOrdersApi.get).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="receipt-blocked"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="receipt-created"]').text()).toContain('Recepción C3036 registrada')
    expect(wrapper.find('[data-testid="view-created-receipt"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('keeps the folio when the order re-reads as RECEIVED', async () => {
    vi.mocked(purchaseOrdersApi.get).mockResolvedValueOnce(order('CONFIRMED') as never).mockResolvedValue(order('RECEIVED') as never)
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue({ id: 'r-9', folio: 'C3036' } as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(wrapper.get('[data-testid="receipt-created"]').text()).toContain('C3036')
    wrapper.unmount()
  })
  it('opens the form on a RECEIVED order to receive more (owner 2026-12-09)', async () => {
    vi.mocked(purchaseOrdersApi.get).mockResolvedValue(order('RECEIVED') as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1')
    expect(wrapper.find('[data-testid="receipt-blocked"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="receipt-form"]').attributes('data-order')).toBe('order-1')
    wrapper.unmount()
  })
  it('drops the success card when the branch changes', async () => {
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue({ id: 'r-1', folio: 'C1' } as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(wrapper.find('[data-testid="receipt-created"]').exists()).toBe(true)
    auth.store.currentTenantId = 'other'; await flushPromises()
    expect(wrapper.find('[data-testid="receipt-created"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

// Report 7.6: the success panel lives in the URL, so a reload shows it again instead of a fresh form.
describe('reload after registering', () => {
  const created = { id: 'r-9', folio: 'C3036', status: 'ACTIVE', totals: { subtotalCents: 100, taxCents: 16, totalCents: 116 }, payment: { status: 'PAID', dueDate: null, amountCents: 116 }, lines: [] }
  it('replaces the URL with ?recepcion=<id> once the receipt is registered', async () => {
    vi.mocked(goodsReceiptsApi.create).mockResolvedValue(created as never)
    const { wrapper, router } = await mountView('/procurement/receipts/nueva?orden=order-1')
    const push = vi.spyOn(router, 'push')
    await wrapper.get('[data-testid="receipt-form"]').trigger('submit'); await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ orden: 'order-1', recepcion: 'r-9' })
    expect(push).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('opens the success panel of ?recepcion without the form and without registering again', async () => {
    vi.mocked(goodsReceiptsApi.get).mockResolvedValue(created as never)
    const { wrapper } = await mountView('/procurement/receipts/nueva?orden=order-1&recepcion=r-9')
    expect(goodsReceiptsApi.get).toHaveBeenCalledWith('r-9', expect.any(AbortSignal))
    expect(wrapper.get('[data-testid="receipt-created"]').text()).toContain('Recepción C3036 registrada')
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(false)
    expect(goodsReceiptsApi.create).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('never shows the form for ?recepcion, even without permission to read receipts', async () => {
    grants.delete('read:ProcurementGoodsReceipt')
    const { wrapper } = await mountView('/procurement/receipts/nueva?recepcion=r-9')
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="receipt-already-registered"]').text()).toContain('ya se registró')
    expect(goodsReceiptsApi.get).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('«Registrar otra compra» drops ?recepcion and opens a clean form', async () => {
    vi.mocked(goodsReceiptsApi.get).mockResolvedValue({ ...created, orderId: null } as never)
    const { wrapper, router } = await mountView('/procurement/receipts/nueva?recepcion=r-9')
    await wrapper.get('[data-testid="another-receipt"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.recepcion).toBeUndefined()
    expect(wrapper.find('[data-testid="receipt-form"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
