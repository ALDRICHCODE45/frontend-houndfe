import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import {
  GLOBAL_SEARCH_CONTEXT_KEY,
  createGlobalSearchContextRegistry,
  type GlobalSearchContextRegistry,
} from '@/features/global-search'
import SalesView from '../SalesView.vue'

/**
 * ODD global-search T3a (S2 (3)): the sale screen registers its «En esta venta»
 * actions with the shell palette. Each one reuses the screen's existing handler
 * (no business logic in the palette); unavailable ones are not listed.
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

const openNewTab = vi.fn()
const activeTabId = ref<string | null>('sale-a')
const drafts = ref<Sale[]>([])
const canUseOrders = ref(false)

vi.mock('../../composables/useSalesDrafts', () => ({
  useSalesDrafts: () => ({
    drafts: computed(() => drafts.value),
    activeDraft: computed(() => drafts.value.find((d) => d.id === activeTabId.value) ?? null),
    activeTabId,
    isLoadingList: ref(false),
    isListError: ref(false),
    isMutating: ref(false),
    openNewTab,
    closeTab: vi.fn(),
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
      canUseOrders: computed(() => canUseOrders.value),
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
const push = vi.fn()
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push }) }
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
  OrderWorkspace: { template: '<div data-testid="order-workspace" />' },
  OrderSummaryPanel: true,
  PaymentModal: { props: ['open'], template: '<p data-testid="payment-open">{{ open }}</p>' },
  PaymentSuccessModal: true,
  PromotionCapacityRequoteModal: true,
  AssignCustomerSlideover: { props: ['open'], template: '<p data-testid="assign-open">{{ open }}</p>' },
  GlobalDiscountModal: {
    props: ['open', 'itemCount', 'hasExistingDiscounts', 'onApplyGlobalDiscount'],
    template: '<p data-testid="discount-open">{{ open }} {{ itemCount }}</p>',
  },
  ConfirmModal: true,
  AppResponsiveDrawer: true,
  SaleToQuotationModal: true,
  Modal: true,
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

let registry: GlobalSearchContextRegistry

function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(SalesView, {
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs,
      provide: { [GLOBAL_SEARCH_CONTEXT_KEY as symbol]: registry },
    },
  })
}

const titles = () => registry.current.value?.actions().map((a) => a.title) ?? []
const action = (title: string) => registry.current.value!.actions().find((a) => a.title.startsWith(title))!

beforeEach(() => {
  localStorage.clear()
  registry = createGlobalSearchContextRegistry()
  canUseOrders.value = false
  openNewTab.mockReset()
  push.mockReset()
  activeTabId.value = 'sale-a'
  drafts.value = [
    draft('sale-b', '2026-12-03T11:00:00Z', { items: [item('1', { quantity: 2 }), item('2')], totalCents: 26700 }),
    draft('sale-a', '2026-12-03T10:00:00Z'),
  ]
})

describe('SalesView — «En esta venta» for the global search', () => {
  it('registers the sale context named after the active tab and unregisters on leave', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(registry.current.value?.label()).toBe('Venta 1')
    wrapper.unmount()
    expect(registry.current.value).toBeNull()
  })

  it('hides Cobrar, Descuento and Pasar a pedido on an empty sale (not disabled)', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(titles()).toEqual(['Asignar cliente'])
    wrapper.unmount()
  })

  it('lists the actions of a sale with products, Cobrar with its total and F8', async () => {
    activeTabId.value = 'sale-b'
    const wrapper = mountView()
    await flushPromises()
    expect(titles()).toEqual(['Asignar cliente', 'Descuento a toda la venta', 'Cobrar $267.00'])
    expect(action('Cobrar').shortcut).toEqual(['F8'])
    expect(action('Cobrar').requires).toEqual([['update', 'Sale']])
    expect(action('Asignar cliente').requires).toEqual([
      ['update', 'Sale'],
      ['read', 'Customer'],
    ])
    wrapper.unmount()
  })

  it('offers Pasar a pedido only with the order permission and a customer', async () => {
    activeTabId.value = 'sale-b'
    canUseOrders.value = true
    drafts.value = [
      draft('sale-b', '2026-12-03T11:00:00Z', {
        items: [item('1')],
        totalCents: 8900,
        customer: { id: 'c1', firstName: 'Bruno', lastName: 'Hernández' },
      }),
    ]
    const wrapper = mountView()
    await flushPromises()
    expect(titles()).toEqual([
      'Cambiar cliente',
      'Ver ficha de Bruno',
      'Pasar a pedido',
      'Descuento a toda la venta',
      'Cobrar $89.00',
    ])
    await action('Ver ficha').run()
    expect(push).toHaveBeenCalledWith('/pos/customers/c1')
    await action('Pasar a pedido').run()
    await flushPromises()
    expect(wrapper.find('[data-testid="order-workspace"]').exists()).toBe(true)
    // In order mode the order is charged from its summary: no counter Cobrar nor Pasar a pedido.
    expect(titles()).not.toContain('Pasar a pedido')
    expect(titles().some((t) => t.startsWith('Cobrar'))).toBe(false)
    wrapper.unmount()
  })

  it('runs the existing handlers: Cobrar opens the payment sheet, Asignar the customer picker, Descuento its dialog', async () => {
    activeTabId.value = 'sale-b'
    const wrapper = mountView()
    await flushPromises()

    await action('Cobrar').run()
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')

    await action('Asignar cliente').run()
    await flushPromises()
    expect(wrapper.get('[data-testid="assign-open"]').text()).toBe('true')

    await action('Descuento').run()
    await flushPromises()
    expect(wrapper.get('[data-testid="discount-open"]').text()).toBe('true 2')
    wrapper.unmount()
  })

  it('lends «Nueva venta» the open-a-tab handler while on the sale screen', async () => {
    const wrapper = mountView()
    await flushPromises()
    await registry.current.value!.createSale!()
    expect(openNewTab).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does nothing without the shell provider (other layouts, tests)', async () => {
    const queryClient = new QueryClient()
    const wrapper = mount(SalesView, {
      global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="active-sale-panel"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
