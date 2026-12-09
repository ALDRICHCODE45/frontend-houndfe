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
import { requestSaleWithProduct, takeSaleIntent } from '@/features/global-search/context/saleIntent'
import { resetPosProductLookups } from '../../utils/posProductLookup'
import { saleApi } from '../../api/sale.api'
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
const addItem = vi.fn(async () => undefined)
const addBulkItem = vi.fn(async () => undefined)
const updateQty = vi.fn()
const updateItemPrice = vi.fn()
const assignCustomer = vi.fn(async () => undefined)
const openPriceList = vi.fn(() => true)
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
    addItem,
    addBulkItem,
    updateQty,
    clearItems: vi.fn(),
    updateItemPrice,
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
    assignCustomer,
    unassignCustomer: vi.fn(),
    clearShippingAddress: vi.fn(),
    isPending: ref(false),
  }),
}))

const ActiveSalePanelStub = {
  name: 'ActiveSalePanelStub',
  inheritAttrs: false,
  template: '<div data-testid="active-sale-panel" />',
  setup(_: unknown, { expose }: { expose: (e: Record<string, unknown>) => void }) {
    expose({ openPriceList })
  },
}
const stubs = {
  ProductSearchPanel: { name: 'ProductSearchPanel', template: '<div />' },
  ActiveSalePanel: ActiveSalePanelStub,
  VariantPickerModal: {
    name: 'VariantPickerModal',
    props: ['open', 'productId', 'productName', 'variants'],
    emits: ['add-variant', 'update:open'],
    template:
      '<div data-testid="search-variant-picker" :data-open="String(open)" :data-product="productName">{{ (variants || []).map((v) => v.name).join(",") }}</div>',
  },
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
  takeSaleIntent()
  addItem.mockClear()
  assignCustomer.mockReset()
  assignCustomer.mockResolvedValue(undefined)
  openPriceList.mockClear()
  addToast.mockClear()
  vi.mocked(saleApi.getProductDetail).mockReset()
  // bulk-selling: entry points that only know ids look the product up (bulk or not); by default the
  // answer is a unit product. A failed lookup never adds.
  vi.mocked(saleApi.getProductDetail).mockImplementation(
    async (id: string) => ({ id, name: 'Producto', soldInBulk: false, price: null, mainImage: null, variants: [] }) as never,
  )
  resetPosProductLookups()
  addBulkItem.mockClear()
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
    expect(titles()).toEqual(['Asignar cliente', 'Cambiar lista de precios'])
    wrapper.unmount()
  })

  it('lists the actions of a sale with products, Cobrar with its total and F8', async () => {
    activeTabId.value = 'sale-b'
    const wrapper = mountView()
    await flushPromises()
    expect(titles()).toEqual([
      'Asignar cliente',
      'Cambiar lista de precios',
      'Descuento a toda la venta',
      'Cobrar $267.00',
    ])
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
      'Cambiar lista de precios',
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

  it('«Cambiar lista de precios» says the current list and opens the cart selector', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(action('Cambiar lista de precios').context).toBe('Ahora: PUBLICO')
    expect(action('Cambiar lista de precios').requires).toEqual([['update', 'Sale']])
    await action('Cambiar lista de precios').run()
    await flushPromises()
    expect(openPriceList).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})

describe('SalesView — search results act on the sale (T3b)', () => {
  const handlers = () => registry.current.value!.handlers!

  it('«Agregar a la venta» reuses the add-to-sale handler (one unit)', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(handlers().requires).toEqual([['update', 'Sale']])
    await handlers().addProduct('p-1', 'v-2')
    expect(addItem).toHaveBeenCalledWith('p-1', 'v-2', 1)
    wrapper.unmount()
  })

  it('a parent with variants opens the existing variant picker, then adds the chosen variant', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue({
      id: 'p-1',
      name: 'Arena Sanitaria',
      mainImage: null,
      variants: [
        { id: 'v-1', name: '5kg', sku: null, barcode: null, mainImage: 'img-5', price: null, stock: null },
        { id: 'v-2', name: '10kg', sku: null, barcode: null, mainImage: null, price: null, stock: null },
      ],
    } as never)
    const wrapper = mountView()
    await flushPromises()
    await handlers().pickVariant('p-1')
    await flushPromises()
    const picker = wrapper.get('[data-testid="search-variant-picker"]')
    expect(picker.attributes('data-open')).toBe('true')
    expect(picker.attributes('data-product')).toBe('Arena Sanitaria')
    expect(picker.text()).toBe('5kg,10kg')
    expect(addItem).not.toHaveBeenCalled()
    await wrapper.findComponent({ name: 'VariantPickerModal' }).vm.$emit('add-variant', 'p-1', 'v-1')
    await flushPromises()
    expect(addItem).toHaveBeenCalledWith('p-1', 'v-1', 1)
    expect(wrapper.get('[data-testid="search-variant-picker"]').attributes('data-open')).toBe('false')
    wrapper.unmount()
  })

  it('a product that cannot be read for the picker says so and adds nothing', async () => {
    vi.mocked(saleApi.getProductDetail).mockRejectedValue(new Error('404'))
    const wrapper = mountView()
    await flushPromises()
    await handlers().pickVariant('p-1')
    await flushPromises()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    expect(addItem).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('«Asignar a esta venta» reuses the draft assignment; a failure shows the shared copy', async () => {
    const wrapper = mountView()
    await flushPromises()
    await handlers().assignCustomer('c-9')
    expect(assignCustomer).toHaveBeenCalledWith({ customerId: 'c-9' })
    assignCustomer.mockRejectedValueOnce({ code: 'SALE_NOT_DRAFT' })
    await handlers().assignCustomer('c-9')
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Esta venta ya no es un borrador. Recarga la página.', color: 'error' }),
    )
    wrapper.unmount()
  })

  it('«Vender ahora» from elsewhere: a sale with content gets a new tab, then the product', async () => {
    activeTabId.value = 'sale-b'
    openNewTab.mockImplementation(async () => {
      drafts.value = [...drafts.value, draft('sale-c', '2026-12-03T12:00:00Z')]
      activeTabId.value = 'sale-c'
    })
    requestSaleWithProduct({ productId: 'p-7', variantId: null })
    const wrapper = mountView()
    await flushPromises()
    expect(openNewTab).toHaveBeenCalledTimes(1)
    expect(addItem).toHaveBeenCalledWith('p-7', null, 1)
    expect(takeSaleIntent()).toBeNull()
    wrapper.unmount()
  })

  it('«Vender ahora»: if the new tab cannot be created, adds nothing to the sale with content', async () => {
    activeTabId.value = 'sale-b'
    openNewTab.mockRejectedValue({ response: { data: { message: 'Límite de ventas abiertas' } } })
    requestSaleWithProduct({ productId: 'p-7', variantId: null })
    const wrapper = mountView()
    await flushPromises()
    expect(openNewTab).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Límite de ventas abiertas', color: 'error' }),
    )
    expect(addItem).not.toHaveBeenCalled()
    expect(activeTabId.value).toBe('sale-b')
    wrapper.unmount()
  })

  it('«Vender ahora»: a create that resolves without switching to a new tab adds nothing', async () => {
    activeTabId.value = 'sale-b'
    openNewTab.mockResolvedValue(undefined)
    requestSaleWithProduct({ productId: 'p-7', variantId: null })
    const wrapper = mountView()
    await flushPromises()
    expect(openNewTab).toHaveBeenCalledTimes(1)
    expect(addItem).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('«Vender ahora»: an open sale with only a delivery method is not reused (same rule as closing a tab)', async () => {
    drafts.value = [draft('sale-a', '2026-12-03T10:00:00Z', { deliveryMethod: 'OWN_ROUTE' })]
    openNewTab.mockImplementation(async () => {
      drafts.value = [...drafts.value, draft('sale-c', '2026-12-03T12:00:00Z')]
      activeTabId.value = 'sale-c'
    })
    requestSaleWithProduct({ productId: 'p-7', variantId: null })
    const wrapper = mountView()
    await flushPromises()
    expect(openNewTab).toHaveBeenCalledTimes(1)
    expect(addItem).toHaveBeenCalledWith('p-7', null, 1)
    expect(activeTabId.value).toBe('sale-c')
    wrapper.unmount()
  })

  it('«Vender ahora» reuses the empty sale that is already open', async () => {
    requestSaleWithProduct({ productId: 'p-7', variantId: 'v-1' })
    const wrapper = mountView()
    await flushPromises()
    expect(openNewTab).not.toHaveBeenCalled()
    expect(addItem).toHaveBeenCalledWith('p-7', 'v-1', 1)
    wrapper.unmount()
  })
})


// bulk-selling T2 (handoff 73 §9.1): «Agregar a la venta» of a bulk product asks how much instead of
// adding `quantity: 1` (that would be 1 gram); the dialog's choice goes out as the bulk body.
describe('SalesView — bulk products from the search ask how much', () => {
  const handlers = () => registry.current.value!.handlers!

  it('opens the Peso / Monto / Presentación dialog and adds with the chosen body', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue({
      id: 'g-1',
      name: 'Croqueta granel',
      mainImage: null,
      soldInBulk: true,
      displayUnit: 'kg',
      price: { priceCents: 8000, priceDecimal: 80, priceListName: 'PUBLICO' },
      variants: [],
    } as never)
    const wrapper = mountView()
    await flushPromises()
    await handlers().addProduct('g-1', null)
    await flushPromises()
    expect(addItem).not.toHaveBeenCalled()
    const dialog = wrapper.findComponent({ name: 'BulkQuantityDialog' })
    expect(dialog.exists()).toBe(true)
    expect(dialog.props('target')).toMatchObject({ productId: 'g-1', displayUnit: 'kg', priceCents: 8000 })
    await (dialog.props('onSubmit') as (choice: unknown) => Promise<void>)({ mode: 'weight', quantityKg: '0.4' })
    expect(addBulkItem).toHaveBeenCalledWith('g-1', null, { mode: 'weight', quantityKg: '0.4' })
    wrapper.unmount()
  })
})

// bulk-selling verify item 1: a failed lookup never adds a unit (1 g of a bulk product) and says so.
describe('SalesView — a failed product lookup never adds', () => {
  const handlers = () => registry.current.value!.handlers!

  it('«Agregar a la venta» shows a retry message and adds nothing', async () => {
    vi.mocked(saleApi.getProductDetail).mockRejectedValue(new Error('offline'))
    const wrapper = mountView()
    await flushPromises()
    await handlers().addProduct('g-2', null)
    await flushPromises()
    expect(addItem).not.toHaveBeenCalled()
    expect(addBulkItem).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('No se pudo revisar el producto') }))
    wrapper.unmount()
  })

  it('the next try looks the product up again (failures are not cached)', async () => {
    let failed = false
    vi.mocked(saleApi.getProductDetail).mockImplementation(async (id: string) => {
      if (id === 'g-3' && !failed) {
        failed = true
        throw new Error('offline')
      }
      return { id, name: 'Producto', soldInBulk: false, price: null, mainImage: null, variants: [] } as never
    })
    const wrapper = mountView()
    await flushPromises()
    await handlers().addProduct('g-3', null)
    await flushPromises()
    await handlers().addProduct('g-3', null)
    await flushPromises()
    expect(addItem).toHaveBeenCalledTimes(1)
    expect(addItem).toHaveBeenCalledWith('g-3', null, 1)
    wrapper.unmount()
  })
})

// bulk-selling verify L3 + L4: the weight-line dialog gets the refusal as its message; a price list on
// a presentation line is explained in clear Spanish.
describe('SalesView — bulk line refusals', () => {
  const panelAttr = (wrapper: ReturnType<typeof mountView>, name: string) => {
    const attrs = wrapper.findAllComponents(ActiveSalePanelStub)[0]!.vm.$attrs
    const kebab = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    return (attrs[name] ?? attrs[kebab]) as (...args: unknown[]) => Promise<unknown>
  }

  beforeEach(() => {
    updateQty.mockReset()
    updateItemPrice.mockReset()
    drafts.value = [draft('sale-a', '2026-12-03T10:00:00Z')]
    activeTabId.value = 'sale-a'
  })

  it('L3 — a refused weight-line change rejects with the clear message (the dialog stays open)', async () => {
    updateQty.mockRejectedValue({ response: { status: 400, data: { code: 'BULK_QUANTITY_INVALID' } } })
    const wrapper = mountView()
    await flushPromises()
    await expect(panelAttr(wrapper, 'onUpdateQuantity')('item-1', { quantityKg: '0' })).rejects.toThrow(
      'Escribe un peso mayor que 0 con hasta 3 decimales.',
    )
    expect(updateQty).toHaveBeenCalledWith('item-1', { quantityKg: '0' })
    wrapper.unmount()
  })

  it('L3 — a saved weight-line change resolves', async () => {
    updateQty.mockResolvedValue({ id: 'sale-a', items: [] })
    const wrapper = mountView()
    await flushPromises()
    await expect(panelAttr(wrapper, 'onUpdateQuantity')('item-1', { amountCents: 2000 })).resolves.toBeUndefined()
    wrapper.unmount()
  })

  it('L4 — PRESENTATION_PRICE_LIST_NOT_SUPPORTED on the price override reads in Spanish', async () => {
    updateItemPrice.mockRejectedValue({ response: { status: 422, data: { code: 'PRESENTATION_PRICE_LIST_NOT_SUPPORTED' } } })
    const wrapper = mountView()
    await flushPromises()
    await expect(panelAttr(wrapper, 'onSubmitPriceOverride')('item-1', { priceListId: 'pl-1' })).rejects.toBeTruthy()
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Un paquete sigue la lista de precios de la venta; no se le puede poner otra lista. Si necesitas otro precio, cámbialo por paquete.' }),
    )
    wrapper.unmount()
  })
})

// Live bulk audit A3: an over-stock bulk add reads kg in the dialog, never grams.
describe('SalesView — bulk stock refusal (audit A3)', () => {
  const handlers = () => registry.current.value!.handlers!

  it('«Solo hay 5.000 kg disponibles; esta venta pediría 10.750 kg.»', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue({
      id: 'g-9', name: 'Croqueta granel', mainImage: null, soldInBulk: true, displayUnit: 'kg',
      price: { priceCents: 10000, priceDecimal: 100, priceListName: 'PUBLICO' }, variants: [], presentations: [],
    } as never)
    addBulkItem.mockRejectedValueOnce({
      response: { status: 422, data: { error: 'BUSINESS_RULE_VIOLATION', message: 'Available: 5000, Requested: 10750' } },
    } as never)
    const wrapper = mountView()
    await flushPromises()
    await handlers().addProduct('g-9', null)
    await flushPromises()
    const dialog = wrapper.findComponent({ name: 'BulkQuantityDialog' })
    await expect((dialog.props('onSubmit') as (c: unknown) => Promise<void>)({ mode: 'weight', quantityKg: '9' })).rejects.toThrow(
      'Solo hay 5.000 kg disponibles; esta venta pediría 10.750 kg.',
    )
    wrapper.unmount()
  })
})

// Live bulk audit B2: a scanned pack that merges into its line says so.
describe('SalesView — scanned pack feedback (audit B2)', () => {
  it('toasts «+1 Bolsa 400 g» after the add', async () => {
    addBulkItem.mockResolvedValueOnce({
      id: 'sale-a',
      items: [{ id: 'i1', productId: 'g-1', variantId: null, productName: 'Croqueta', variantName: null, quantity: 3, unitPriceCents: 4000,
        presentation: { id: 'pr-1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' } }],
    } as never)
    const wrapper = mountView()
    await flushPromises()
    wrapper.findComponent({ name: 'ProductSearchPanel' }).vm.$emit('add-presentation', 'g-1', null, 'pr-1')
    await flushPromises()
    expect(addBulkItem).toHaveBeenCalledWith('g-1', null, { mode: 'presentation', presentationId: 'pr-1', packages: 1 })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: '+1 Bolsa 400 g' }))
    wrapper.unmount()
  })
})

// Handoff 73 §5.2: a PRESENTATION hit of the global search adds that pack (presentationId + 1)
// through the sale's own pack add, never the bare product (which would open the weight dialog).
describe('SalesView — a pack from the global search', () => {
  const handlers = () => registry.current.value!.handlers!

  it('«Agregar a la venta» on a PRESENTATION hit adds one pack', async () => {
    const wrapper = mountView()
    await flushPromises()
    await handlers().addPresentation!('g-1', null, 'pr-1')
    await flushPromises()
    expect(addBulkItem).toHaveBeenCalledWith('g-1', null, { mode: 'presentation', presentationId: 'pr-1', packages: 1 })
    expect(addItem).not.toHaveBeenCalled()
    expect(wrapper.findComponent({ name: 'BulkQuantityDialog' }).exists()).toBe(false)
    wrapper.unmount()
  })

  it('«Vender ahora» on a PRESENTATION hit adds that pack to the sale', async () => {
    requestSaleWithProduct({ productId: 'g-1', variantId: 'v-1', presentationId: 'pr-2' })
    const wrapper = mountView()
    await flushPromises()
    expect(addBulkItem).toHaveBeenCalledWith('g-1', 'v-1', { mode: 'presentation', presentationId: 'pr-2', packages: 1 })
    expect(addItem).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
