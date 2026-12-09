import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransfersView from '../TransfersView.vue'
import { useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import { branchesApi, transferSettingsApi, transfersApi } from '../../api/transfers.api'
import { lines, transfer } from '../../__tests__/fixtures'

// H1 (verify): «Nuevo traspaso → Enviar» remounted the panel when ?traspaso=nuevo became the new id, aborting the send.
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
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  return {
    usePurchaseOrderProducts: () => {
      const search = shallowRef('')
      return { search, items: computed(() => search.value ? [{ id: 'p-arena', name: 'Arena aglutinante para gato Ever Clean 9 kg', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true }] : []), error: shallowRef(null), isFetching: shallowRef(false), hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }
    },
    usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), error: shallowRef(null), refresh: vi.fn() }),
  }
})
const stubs = {
  Card: { template: '<div><slot/></div>' }, Button: { template: '<button type="button" v-bind="$attrs"><slot/></button>' }, Icon: true,
  Slideover: { props: ['open'], template: '<section v-if="open" role="dialog"><slot name="content"/><slot name="body"/></section>' },
  Modal: { props: ['open', 'title', 'description'], template: '<aside v-if="open"><p>{{ description }}</p><slot name="body"/><slot name="footer"/></aside>' },
  DropdownMenu: { template: '<div><slot/></div>' },
  HfCombobox: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="combo"><button v-for="item in items" :key="item.value" type="button" class="combo-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
  ToolbarSelectFilter: true, TransferList: true,
}
const draft = transfer({ id: 't-236', folio: 'T-0236', status: 'DRAFT', direction: 'OUTGOING', version: 1, sentAt: null, sentBy: null, totalQuantity: 3, destination: { tenantId: 'ikaan', name: 'IKAAN PETS' },
  lines: [{ ...lines.arena, sourceProductId: 'p-arena', quantity: 3 }] })
async function mountView(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/inventory/transfers', component: TransfersView }] })
  await router.push(path); await router.isReady()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = mount({ template: '<router-view />' }, { global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]], stubs }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router, invalidated: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]) }
}
async function fillDraft(wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) {
  await wrapper.get('.combo-item[data-value="ikaan"]').trigger('click')
  await wrapper.get('[data-testid="product-search"]').setValue('Arena')
  await wrapper.get('[data-testid="product-result"]').trigger('click')
  await wrapper.get('[data-testid="line-quantity"]').setValue('3')
}
beforeEach(() => {
  vi.resetAllMocks()
  grants.clear(); for (const code of ['read:BranchTransfer', 'create:BranchTransfer', 'send:BranchTransfer', 'read:Product']) grants.add(code)
  vi.mocked(transfersApi.list).mockResolvedValue({ items: [], total: 0, page: 1, limit: 25 })
  vi.mocked(branchesApi.list).mockResolvedValue([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
  vi.mocked(transferSettingsApi.get).mockResolvedValue(undefined as never)
  vi.mocked(transfersApi.get).mockResolvedValue(draft)
  vi.mocked(transfersApi.create).mockResolvedValue(draft)
})

describe('new transfer → send, through the page', () => {
  it('creates once, sends once with the returned version, keeps the panel and refreshes stock and kardex', async () => {
    vi.mocked(transfersApi.send).mockResolvedValue({ ...draft, status: 'SENT', version: 2, sentAt: '2026-12-09T17:00:00.000Z' })
    const { wrapper, router, invalidated } = await mountView('/inventory/transfers?traspaso=nuevo')
    await fillDraft(wrapper)
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(transfersApi.create).toHaveBeenCalledTimes(1)
    expect(vi.mocked(transfersApi.create).mock.calls[0]![0]).toEqual({ destTenantId: 'ikaan', lines: [{ productId: 'p-arena', variantId: null, quantity: 3 }] })
    expect(transfersApi.send).toHaveBeenCalledTimes(1)
    expect(vi.mocked(transfersApi.send).mock.calls[0]!.slice(0, 2)).toEqual(['t-236', { expectedVersion: 1 }])
    expect(router.currentRoute.value.query.traspaso).toBe('t-236')
    expect(wrapper.text()).toContain('Traspaso T-0236 enviado. El stock ya salió de CEDIS.')
    expect(invalidated()).toEqual(expect.arrayContaining(['inventory-transfers', 'inventory-stock', 'inventory-movements']))
    wrapper.unmount()
  })
  it('releases the leave guard once the transfer is sent (polish 2: no beforeunload prompt after a command applied)', async () => {
    vi.mocked(transfersApi.send).mockResolvedValue({ ...draft, status: 'SENT', version: 2, sentAt: '2026-12-09T17:00:00.000Z' })
    vi.mocked(transfersApi.get).mockResolvedValue({ ...draft, status: 'SENT', version: 2, sentAt: '2026-12-09T17:00:00.000Z' })
    const { wrapper } = await mountView('/inventory/transfers?traspaso=nuevo')
    const guard = vi.mocked(useLeaveGuard).mock.calls.slice(-1)[0]![0] as () => boolean
    expect(guard()).toBe(false)
    await fillDraft(wrapper)
    expect(guard()).toBe(true)
    await wrapper.get('[data-testid="draft-send"]').trigger('click')
    await wrapper.get('[data-testid="confirm-send"]').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('Traspaso T-0236 enviado.')
    expect(guard()).toBe(false)
    wrapper.unmount()
  })
  it('keeps the «Borrador … guardado» notice after saving a new draft', async () => {
    const { wrapper, router } = await mountView('/inventory/transfers?traspaso=nuevo')
    await fillDraft(wrapper)
    await wrapper.get('[data-testid="draft-save"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.traspaso).toBe('t-236')
    expect(wrapper.text()).toContain('Borrador T-0236 guardado. Aún no sale stock.')
    wrapper.unmount()
  })
  it('M2: closes the open transfer when the branch changes', async () => {
    const { wrapper, router } = await mountView('/inventory/transfers?traspaso=t-236')
    expect(wrapper.find('[data-testid="transfer-title"]').text()).toBe('Traspaso T-0236')
    auth.store.currentTenantId = 'ikaan'
    await flushPromises()
    expect(router.currentRoute.value.query.traspaso).toBeUndefined()
    expect(wrapper.find('[data-testid="transfer-title"]').exists()).toBe(false)
    auth.store.currentTenantId = 'cedis'
    wrapper.unmount()
  })
})
