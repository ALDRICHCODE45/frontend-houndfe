import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'

/**
 * T4a (pos-sale-ux-redesign, audit #2): closing a sale tab that has products or
 * a customer asks first and offers to discard, save as a quotation or keep the
 * sale; an empty sale still closes at once. Tab names are stable (customer or
 * «Venta N» given at creation), never positional. The sale screen has no big
 * page title.
 */

const addToast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: addToast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: addToast }) }
})
vi.mock('@tanstack/vue-query', async () => {
  const actual = await vi.importActual('@tanstack/vue-query')
  return { ...actual, useQueryClient: () => ({ invalidateQueries: vi.fn() }) }
})
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ref('tenant-1'),
}))
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  const { computed } = await import('vue')
  return { ...actual, useBreakpoints: () => ({ smaller: () => computed(() => false) }) }
})

const closeTabMock = vi.fn()
const activeTabId = ref<string | null>('sale-a')
const drafts = ref<Sale[]>([])
const isMutating = ref(false)

vi.mock('../../composables/useSalesDrafts', () => ({
  useSalesDrafts: () => ({
    drafts: computed(() => drafts.value),
    activeDraft: computed(() => drafts.value.find((d) => d.id === activeTabId.value) ?? null),
    activeTabId,
    isLoadingList: ref(false),
    isListError: ref(false),
    isMutating,
    openNewTab: vi.fn(),
    closeTab: closeTabMock,
    switchTab: vi.fn((id: string) => (activeTabId.value = id)),
    addItem: vi.fn(),
    updateQty: vi.fn(),
    clearItems: vi.fn(),
    updateItemPrice: vi.fn(),
    applyItemDiscount: vi.fn(),
    removeItemDiscount: vi.fn(),
    removeItem: vi.fn(),
    applyGlobalDiscount: vi.fn(),
    removeGlobalDiscount: vi.fn(),
    chargeDraft: vi.fn(),
    refetchDrafts: vi.fn(),
    vetoAutoPromotion: vi.fn(),
    applyManualPromotion: vi.fn(),
    removeManualPromotion: vi.fn(),
    setPriceList: vi.fn(),
  }),
}))
vi.mock('../../composables/useApplicablePromotions', () => ({
  useApplicablePromotions: () => ({
    data: ref({ saleId: 'sale-a', promotions: [] }),
    isPending: ref(false),
    isFetching: ref(false),
  }),
}))
vi.mock('../../api/sale.api', () => ({ saleApi: { getProductDetail: vi.fn() } }))
vi.mock('@/features/shipping/pos-order/composables/usePosOrderPermissions', async () => {
  const { computed } = await import('vue')
  return {
    usePosOrderPermissions: () => ({
      canUseOrders: computed(() => false),
      canAdjustCharge: computed(() => false),
      canReadShipment: computed(() => false),
      canEditCustomerAddress: computed(() => false),
    }),
  }
})
vi.mock('@/features/shipping/pos-order/api/posOrder.api', () => ({ posOrderApi: {} }))
vi.mock('../../composables/useSaleToQuotation', async () => {
  const { computed } = await import('vue')
  return { useSaleToQuotationPermission: () => computed(() => true) }
})
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: vi.fn() }) }
})
// customer-credit T1: the picked customer's credit block has its own spec (SalesView.customerCredit).
// Live audit H1: the branch reserved-stock policy has its own spec (useReservedStockPolicy).
vi.mock('../../composables/useReservedStockPolicy', async () => {
  const { computed } = await import('vue')
  return {
    useReservedStockPolicy: () => computed(() => null),
    usePosStockRules: () => ({ policy: computed(() => null), mode: computed(() => null) }),
  }
})
vi.mock('../../composables/useDraftCustomerCredit', async () => {
  const { computed } = await import('vue')
  return { useDraftCustomerCredit: () => ({ credit: computed(() => null), daysSource: computed(() => null) }) }
})
vi.mock('../../composables/useDraftLinePets', () => ({
  useDraftLinePets: () => ({ pets: ref([]), canReadPets: ref(false), setLinePet: vi.fn() }),
}))
vi.mock('../../composables/useDraftCustomerAssignment', () => ({
  useDraftCustomerAssignment: () => ({
    unassignCustomer: vi.fn(),
    clearShippingAddress: vi.fn(),
    isPending: ref(false),
  }),
}))

const stubs = {
  ProductSearchPanel: { template: '<div />' },
  ActiveSalePanel: { template: '<div data-testid="active-sale-panel" />' },
  OrderWorkspace: true,
  OrderSummaryPanel: true,
  PaymentModal: true,
  PaymentSuccessModal: true,
  PromotionCapacityRequoteModal: true,
  AssignCustomerSlideover: true,
  ConfirmModal: true,
  AppResponsiveDrawer: true,
  SaleToQuotationModal: {
    name: 'SaleToQuotationModal',
    props: ['open', 'saleId', 'itemCount'],
    template:
      '<div><p data-testid="quotation-open">{{ open }}</p><p data-testid="quotation-sale-id">{{ saleId }}</p></div>',
  },
  // Nuxt UI resolves <UModal> to the `Modal` component name.
  Modal: {
    name: 'UModal',
    props: ['open', 'title', 'description'],
    emits: ['update:open'],
    template:
      '<div v-if="open" data-testid="umodal"><p data-testid="umodal-title">{{ title }}</p><slot name="body" /><slot name="footer" /></div>',
  },
}

function item(id: string, extra: Partial<SaleItem> = {}): SaleItem {
  return {
    id,
    productId: `p-${id}`,
    variantId: null,
    productName: `Producto ${id}`,
    variantName: null,
    quantity: 1,
    unitPriceCents: 8900,
    unitPriceCurrency: 'MXN',
    ...extra,
  }
}

function draft(id: string, createdAt: string, extra: Partial<Sale> = {}): Sale {
  return { id, userId: 'u', status: 'DRAFT', items: [], createdAt, updatedAt: createdAt, ...extra }
}

function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(SalesView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs },
  })
}

beforeEach(() => {
  localStorage.clear()
  isMutating.value = false
  closeTabMock.mockReset()
  closeTabMock.mockResolvedValue(undefined)
  activeTabId.value = 'sale-a'
  drafts.value = [
    draft('sale-b', '2026-12-03T11:00:00Z', {
      items: [item('1', { quantity: 2 }), item('2')],
      totalCents: 26700,
    }),
    draft('sale-a', '2026-12-03T10:00:00Z'),
  ]
})

describe('SalesView — closing a sale tab (T4a, audit #2)', () => {
  it('closes an empty sale without asking', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-a"]').trigger('click')
    await flushPromises()

    expect(closeTabMock).toHaveBeenCalledWith('sale-a')
    expect(wrapper.find('[data-testid="close-sale-dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  // VENTAS-02: a role without permission to discard drafts got «Error · Insufficient permissions».
  it('explains in Spanish when the role may not discard the sale (403)', async () => {
    closeTabMock.mockRejectedValue({
      response: { status: 403, data: { statusCode: 403, message: 'Insufficient permissions' } },
    })
    addToast.mockClear()
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-a"]').trigger('click')
    await flushPromises()

    const toast = addToast.mock.calls[addToast.mock.calls.length - 1]?.[0] as { title: string; description: string }
    expect(toast.title).toBe('No se pudo cerrar la venta')
    expect(toast.description).toBe(
      'Solo quien abrió esta venta puede descartarla, y tu rol necesita permiso para editar ventas.',
    )
    expect(JSON.stringify(addToast.mock.calls)).not.toContain('Insufficient permissions')
    wrapper.unmount()
  })

  it('asks before closing a sale with products and says what is lost', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-b"]').trigger('click')
    await flushPromises()

    expect(closeTabMock).not.toHaveBeenCalled()
    const dialog = wrapper.get('[data-testid="close-sale-dialog"]')
    expect(wrapper.get('[data-testid="umodal-title"]').text()).toBe('¿Cerrar Venta 2?')
    // Live bulk audit B7: the description is said once (the body), not again as the dialog
    // description; and every footer button keeps 44px at every width.
    const modal = wrapper.findAllComponents({ name: 'UModal' }).find((m) => m.props('open') && m.find('[data-testid="close-sale-dialog"]').exists())!
    expect(modal.props('description')).toBeUndefined()
    for (const id of ['close-sale-keep', 'close-sale-discard']) {
      expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('min-h-11')
    }
    expect(dialog.text()).toContain('2 productos')
    expect(dialog.text()).toContain('$267.00')
    expect(dialog.text()).toContain('no se puede recuperar')

    await wrapper.get('[data-testid="close-sale-discard"]').trigger('click')
    await flushPromises()
    expect(closeTabMock).toHaveBeenCalledWith('sale-b')
    expect(wrapper.find('[data-testid="close-sale-dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps the sale when the cashier chooses «Seguir con la venta»', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-b"]').trigger('click')
    await wrapper.get('[data-testid="close-sale-keep"]').trigger('click')
    await flushPromises()

    expect(closeTabMock).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="close-sale-dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('asks too when the sale only has a customer', async () => {
    drafts.value = [
      draft('sale-a', '2026-12-03T10:00:00Z', {
        customer: { id: 'c1', firstName: 'Bruno', lastName: 'Hernández' },
      }),
    ]
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-a"]').trigger('click')
    await flushPromises()

    expect(closeTabMock).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="umodal-title"]').text()).toBe('¿Cerrar la venta de Bruno Hernández?')
    wrapper.unmount()
  })

  it('offers «Guardar como cotización» for that sale', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-b"]').trigger('click')
    await wrapper.get('[data-testid="close-sale-quote"]').trigger('click')
    await flushPromises()

    expect(closeTabMock).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="quotation-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="quotation-sale-id"]').text()).toBe('sale-b')
    wrapper.unmount()
  })

  // T4g (L13): same guard as «Pasar a cotización» from the ⋯ menu.
  it('does not open the quotation while the sale is saving a change', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="close-tab-sale-b"]').trigger('click')
    isMutating.value = true
    await flushPromises()
    await wrapper.get('[data-testid="close-sale-quote"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="quotation-open"]').text()).toBe('false')
    expect(closeTabMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('SalesView — stable tab names and no page title (T4a, S1)', () => {
  it('names the tabs by creation order, not by the order the list arrives in', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.get('[data-testid="tab-sale-a"]').text()).toContain('Venta 1')
    expect(wrapper.get('[data-testid="tab-sale-b"]').text()).toContain('Venta 2')
    wrapper.unmount()
  })

  it('keeps the tabs in creation order whatever order the list arrives in', async () => {
    const wrapper = mountView()
    await flushPromises()

    const order = wrapper
      .findAll('[data-testid^="tab-"][data-sales-pos-state]')
      .map((tab) => tab.attributes('data-testid'))
    expect(order).toEqual(['tab-sale-a', 'tab-sale-b'])
    wrapper.unmount()
  })

  it('shows no visible page title on the sale screen', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('.sales-pos-workspace-title').exists()).toBe(false)
    const heading = wrapper.get('h1')
    expect(heading.classes()).toContain('sr-only')
    wrapper.unmount()
  })
})
