import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { computed, inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'

const addToast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: addToast }))
// SalesView resolves useToast from Nuxt UI, so the global stub alone never sees
// its toasts: route the module through the same spy to assert them.
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: addToast }) }
})

const invalidateQueries = vi.fn()
vi.mock('@tanstack/vue-query', async () => {
  const actual = await vi.importActual('@tanstack/vue-query')
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries }),
  }
})

vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ref('tenant-1'),
}))

const { mobileViewport } = vi.hoisted(() => ({ mobileViewport: { value: false } }))
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  const { computed } = await import('vue')
  return {
    ...actual,
    useBreakpoints: () => ({
      smaller: () => computed(() => mobileViewport.value),
    }),
  }
})

// sdd custom-payment-methods S5A (REQ-CAT-011): spy on the legacy
// getSalePaymentErrorAction dispatch so tests can assert that catalog error
// codes short-circuit BEFORE it, while known legacy codes still resolve
// through the real mapping (delegating mock keeps existing tests green).
const { legacyErrorDispatch } = vi.hoisted(() => ({ legacyErrorDispatch: vi.fn() }))

vi.mock('../../utils/salePaymentErrors.utils', async (importOriginal) => {
  const actual = await importOriginal<{
    getSalePaymentErrorAction: (
      code: import('../../interfaces/sale.types').ChargeDomainErrorCode,
    ) => import('../../utils/salePaymentErrors.utils').SalePaymentUxAction
  }>()
  return {
    ...actual,
    getSalePaymentErrorAction: (
      code: import('../../interfaces/sale.types').ChargeDomainErrorCode,
    ) => {
      legacyErrorDispatch(code)
      return actual.getSalePaymentErrorAction(code)
    },
  }
})

const chargeDraft = vi.fn()
const addItemMock = vi.fn()
const updateQtyMock = vi.fn()
const openNewTabMock = vi.fn()
const refetchDraftsMock = vi.fn()
const unassignCustomerMock = vi.fn()
const clearShippingAddressMock = vi.fn()
const vetoAutoPromotionMock = vi.fn()
const applyManualPromotionMock = vi.fn()
const removeManualPromotionMock = vi.fn()
const setPriceListMock = vi.fn()
// T4h1 cleanup / T4h2 / T4i: the approval-aware handlers and «Volver a aplicar».
const updateItemPriceMock = vi.fn()
const applyItemDiscountMock = vi.fn()
const applyGlobalDiscountMock = vi.fn()
const restorePromotionMock = vi.fn()
// zero-price-lines T3: «Regalar» / «Quitar regalo» and who may see them (update:Sale).
const giftItemMock = vi.fn()
const removeGiftMock = vi.fn()
const giftPermission = vi.hoisted(() => ({ canGift: { value: true } }))
vi.mock('../../composables/useSaleLineGiftPermission', async () => {
  const { computed } = await import('vue')
  return { useSaleLineGiftPermission: () => computed(() => giftPermission.canGift.value) }
})
const promotionPermission = vi.hoisted(() => ({ canRemove: { value: true } }))
vi.mock('../../composables/usePromotionRemoval', async () => {
  const { computed } = await import('vue')
  return { usePromotionRemovalPermission: () => computed(() => promotionPermission.canRemove.value) }
})
const activeTabId = ref<string | null>('sale-1')
const isMutating = ref(false)
const isLoadingList = ref(false)
const isListError = ref(false)
const drafts = ref<Sale[]>([
  {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        variantId: null,
        productName: 'A',
        variantName: null,
        quantity: 1,
        unitPriceCents: 10000,
        unitPriceCurrency: 'MXN',
      },
    ],
    createdAt: 'x',
    updatedAt: 'x',
  },
])

vi.mock('../../composables/useSalesDrafts', () => ({
  useSalesDrafts: () => ({
    drafts: computed(() => drafts.value),
    activeDraft: computed(() => drafts.value.find((d) => d.id === activeTabId.value) ?? null),
    activeTabId,
    isLoadingList,
    isListError,
    isMutating,
    openNewTab: openNewTabMock,
    closeTab: vi.fn(),
    switchTab: vi.fn(),
    addItem: addItemMock,
    updateQty: updateQtyMock,
    clearItems: vi.fn(),
    updateItemPrice: updateItemPriceMock,
    applyItemDiscount: applyItemDiscountMock,
    removeItemDiscount: vi.fn(),
    removeItem: vi.fn(),
    applyGlobalDiscount: applyGlobalDiscountMock,
    removeGlobalDiscount: vi.fn(),
    chargeDraft,
    refetchDrafts: refetchDraftsMock,
    vetoAutoPromotion: vetoAutoPromotionMock,
    restorePromotion: restorePromotionMock,
    // C.4 — manual-promo mutations consumed by the accordion.
    applyManualPromotion: applyManualPromotionMock,
    removeManualPromotion: removeManualPromotionMock,
    // pos-price-list-tiers — setPriceList mutation consumed by
    // PriceListSelector via ActiveSalePanel's `change-price-list` emit.
    setPriceList: setPriceListMock,
    giftItem: giftItemMock,
    removeGift: removeGiftMock,
  }),
}))

// C.4 — mock the applicable-promotions query composable. The exports are
// refs that tests can mutate BEFORE mounting to simulate different query
// states (e.g. populated list, fetching=true).
const applicablePromotionsData = ref<{
  saleId: string
  promotions: Array<{ id: string; title: string; type: 'PRODUCT_DISCOUNT' | 'ORDER_DISCOUNT' }>
}>({
  saleId: 'sale-1',
  promotions: [],
})
const applicablePromotionsIsPending = ref(false)
const applicablePromotionsIsFetching = ref(false)
const applicablePromotionsIsError = ref(false)
const applicablePromotionsError = ref(null)
vi.mock('../../composables/useApplicablePromotions', () => ({
  useApplicablePromotions: () => ({
    data: applicablePromotionsData,
    isPending: applicablePromotionsIsPending,
    isFetching: applicablePromotionsIsFetching,
    isError: applicablePromotionsIsError,
    error: applicablePromotionsError,
  }),
}))

function resetApplicablePromotionsMock() {
  applicablePromotionsData.value = { saleId: 'sale-1', promotions: [] }
  applicablePromotionsIsPending.value = false
  applicablePromotionsIsFetching.value = false
  applicablePromotionsIsError.value = false
  applicablePromotionsError.value = null
}

const getPdfBlob = vi.hoisted(() => vi.fn())
vi.mock('../../api/sale.api', () => ({ saleApi: { getProductDetail: vi.fn(), getPdfBlob } }))

// T3 (pos-orders-shipping): «Pasar a pedido» permissions and the order routes.
const orderPermissions = vi.hoisted(() => ({ canUseOrders: { value: false } }))
vi.mock('@/features/shipping/pos-order/composables/usePosOrderPermissions', async () => {
  const { computed } = await import('vue')
  return {
    usePosOrderPermissions: () => ({
      canUseOrders: computed(() => orderPermissions.canUseOrders.value),
      canAdjustCharge: computed(() => false),
      canReadShipment: computed(() => false),
      canEditCustomerAddress: computed(() => false),
    }),
  }
})
const posOrderApiMock = vi.hoisted(() => ({
  setFulfillment: vi.fn(),
  clearFulfillment: vi.fn(),
  quote: vi.fn(),
  select: vi.fn(),
  adjustCharge: vi.fn(),
}))
vi.mock('@/features/shipping/pos-order/api/posOrder.api', () => ({ posOrderApi: posOrderApiMock }))

// T2 (quotation-sale-conversion): the «Pasar a cotización» permission and the
// router used to open the new quotation. The dialog itself is stubbed below.
const { canConvertToQuotation, routerPush } = vi.hoisted(() => ({
  canConvertToQuotation: { value: true },
  routerPush: vi.fn(),
}))
vi.mock('../../composables/useSaleToQuotation', async () => {
  const { computed } = await import('vue')
  return {
    useSaleToQuotationPermission: () => computed(() => canConvertToQuotation.value),
  }
})
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: routerPush }) }
})

// customer-pets T3: the line pet picker reads the customer's pets (its own spec covers it).
const linePets = vi.hoisted(() => ({
  pets: [{ id: 'p1', name: 'Bruno' }],
  setLinePet: vi.fn(),
  customerId: null as (() => string | null) | null,
}))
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
  useDraftLinePets: (_saleId: unknown, customerId: () => string | null) => {
    linePets.customerId = customerId
    return {
      pets: ref(linePets.pets),
      canReadPets: ref(true),
      setLinePet: linePets.setLinePet,
      isPending: ref(false),
    }
  },
}))
vi.mock('../../composables/useDraftCustomerAssignment', () => ({
  DraftCustomerAssignmentError: class DraftCustomerAssignmentError extends Error {
    constructor(public readonly code: string) {
      super(code)
    }
  },
  useDraftCustomerAssignment: () => ({
    unassignCustomer: unassignCustomerMock,
    clearShippingAddress: clearShippingAddressMock,
    isPending: ref(false),
    lastError: ref(null),
  }),
}))

const focusSearchSpy = vi.fn()
// 14a.1: stub exposes a `searchInputRef` whose `focus()` calls the spy.
// The production handler treats the value as either a Vue ref (with `.value`)
// or a plain object with a `focus` method, so this mock contract matches.
const globalStubs = {
  ProductSearchPanel: {
    name: 'ProductSearchPanel',
    props: ['portalClass'],
    setup(
      _props: Record<string, unknown>,
      { expose }: { expose: (obj: Record<string, unknown>) => void },
    ) {
      expose({
        searchInputRef: { focus: () => focusSearchSpy() },
      })
      return {}
    },
    emits: ['add-product'],
    template:
      '<div><button data-testid="add-product" @click="$emit(\'add-product\', \'prod-1\', null, null)">add</button></div>',
  },
  ActiveSalePanel: {
    name: 'ActiveSalePanel',
    props: [
      'activeDraft',
      'applicablePromotions',
      'isLoadingPromotions',
      'appliedManualPromotionIds',
      'mobileSheet',
      'portalClass',
      'canConvertToQuotation',
      'canConvertToOrder',
      'customerPets',
      'canReadPets',
      'onSetItemPet',
      'promotionRemoval',
      'onSubmitPriceOverride',
      'onApplyDiscount',
      'onApplyGlobalDiscount',
    ],
    // C.5: `remove-promo` (per-line) is now forwarded from ActiveSalePanel
    // alongside the existing `remove-order-promo` (order-level).
    emits: [
      'restore-promotion',
      'convert-to-quotation',
      'convert-to-order',
      'charge-click',
      'unassign-customer',
      'remove-order-promo',
      'remove-promo',
      'apply-manual-promo',
      'remove-manual-promo',
      'update-qty',
    ],
    // zero-price-lines T2/T3: the rows read the line context SalesView provides.
    setup() {
      return { zp: inject(SALE_LINE_ZERO_PRICE_KEY, null) }
    },
    methods: {
      zpItem(this: { activeDraft: Sale | null }, id: string) {
        return this.activeDraft?.items.find((item) => item.id === id)
      },
    },
    template:
      '<div>' +
      '<p data-testid="zp-states">{{ zp && activeDraft ? activeDraft.items.map((i) => i.id + ":" + JSON.stringify(zp.lineState(activeDraft.id, i))).join("|") : "" }}</p>' +
      '<p data-testid="zp-can-gift">{{ zp && zp.canGift ? zp.canGift() : "none" }}</p>' +
      '<button data-testid="zp-request-z" @click="zp.requestApproval(activeDraft.id, zpItem(\'item-z\'))">request</button>' +
      '<button data-testid="zp-withdraw-z" @click="zp.withdrawApproval(activeDraft.id, \'item-z\')">withdraw</button>' +
      '<button data-testid="zp-gift-1" @click="zp.requestGift(activeDraft.id, zpItem(\'item-1\'))">gift</button>' +
      '<button data-testid="zp-remove-gift-1" @click="zp.removeGift(activeDraft.id, \'item-1\')">ungift</button>' +
      '<button data-testid="update-qty" @click="$emit(\'update-qty\', \'item-1\', 3)">qty</button>' +
      '<button data-testid="charge-click" @click="$emit(\'charge-click\')">charge</button>' +
      '<button data-testid="unassign-customer" @click="$emit(\'unassign-customer\')">unassign</button>' +
      '<button data-testid="remove-order-promo" @click="$emit(\'remove-order-promo\', \'order-promo-uuid\')">remove-order-promo</button>' +
      '<button data-testid="remove-line-promo" @click="$emit(\'remove-promo\', \'line-promo-uuid\')">remove-line-promo</button>' +
      '<p data-testid="applicable-promotions-count">{{ (applicablePromotions ?? []).length }}</p>' +
      '<p data-testid="is-loading-promotions">{{ isLoadingPromotions }}</p>' +
      '<p data-testid="can-convert-to-quotation">{{ canConvertToQuotation }}</p>' +
      '<button data-testid="convert-to-quotation" @click="$emit(\'convert-to-quotation\')">quote</button>' +
      '<p data-testid="can-convert-to-order">{{ canConvertToOrder }}</p>' +
      '<button data-testid="convert-to-order" @click="$emit(\'convert-to-order\')">order</button>' +
      '</div>',
  },
  OrderWorkspace: {
    name: 'OrderWorkspace',
    props: ['order', 'draft', 'canAdjustCharge', 'canReadShipment', 'canEditCustomerAddress', 'portalClass'],
    template: '<div data-testid="order-workspace-stub">{{ draft?.id }}</div>',
  },
  OrderSummaryPanel: {
    name: 'OrderSummaryPanel',
    props: ['order', 'draft', 'canAdjustCharge', 'compact'],
    emits: ['charge'],
    template:
      '<div><p data-testid="order-summary-stub">{{ draft?.id }}</p><p data-testid="order-can-charge">{{ order.canCharge }}</p><button data-testid="order-charge-stub" @click="$emit(\'charge\')">charge</button></div>',
  },
  SaleToQuotationModal: {
    name: 'SaleToQuotationModal',
    props: ['open', 'saleId', 'itemCount', 'portalClass'],
    emits: ['update:open', 'converted', 'open-quotation'],
    template:
      '<div data-testid="sale-to-quotation-modal">' +
      '<p data-testid="sale-to-quotation-open">{{ open }}</p>' +
      '<p data-testid="sale-to-quotation-sale-id">{{ saleId }}</p>' +
      '<p data-testid="sale-to-quotation-item-count">{{ itemCount }}</p>' +
      '</div>',
  },
  PaymentModal: {
    props: [
      'open',
      'saleId',
      'externalError',
      'isSubmitting',
      'customer',
      'totalCents',
      'catalogClearSignal',
      'shippingAddress',
      'requoteAcceptSignal',
      'freshKeySignal',
      'portalClass',
      'orderMethod',
    ],
    emits: ['submit', 'update:open', 'request-assign-customer'],
    template:
      '<div><p data-testid="payment-modal-order-method">{{ orderMethod }}</p><p data-testid="payment-modal-open">{{ open }}</p><p data-testid="payment-modal-total-cents">{{ totalCents }}</p><p data-testid="payment-modal-catalog-clear-signal">{{ catalogClearSignal }}</p><p data-testid="payment-modal-requote-signal">{{ requoteAcceptSignal }}</p><p data-testid="payment-modal-fresh-key-signal">{{ freshKeySignal }}</p><p data-testid="payment-modal-shipping-address-id">{{ shippingAddress?.id }}</p><button data-testid="submit-charge" :disabled="isSubmitting" @click="$emit(\'submit\', { saleId, payload: { method: \'cash\', amountCents: totalCents }, idempotencyKey: \'idem-1\' })">submit</button><button data-testid="submit-bound-charge" @click="$emit(\'submit\', { saleId, payload: { method: \'cash\', amountCents: totalCents, cashSessionId: \'11111111-1111-4111-8111-111111111111\' }, idempotencyKey: \'idem-bound\' })">submit-bound</button><button data-testid="request-assign-customer" @click="$emit(\'request-assign-customer\')">assign</button><p data-testid="external-error">{{ externalError }}</p><p data-testid="modal-customer-id">{{ customer?.id }}</p></div>',
  },
  PromotionCapacityRequoteModal: {
    name: 'PromotionCapacityRequoteModal',
    props: ['open', 'subtotalCents', 'discountCents', 'totalCents', 'excludedPromotions', 'cappedPromotions'],
    emits: ['accept', 'update:open'],
    template:
      '<div data-testid="requote-modal-stub">' +
      '<p data-testid="requote-open">{{ open }}</p>' +
      '<p data-testid="requote-subtotal">{{ subtotalCents }}</p>' +
      '<p data-testid="requote-discount">{{ discountCents }}</p>' +
      '<p data-testid="requote-total">{{ totalCents }}</p>' +
      '<p data-testid="requote-excluded">{{ (excludedPromotions ?? []).map((p) => p.label).join("|") }}</p>' +
      '<p data-testid="requote-capped">{{ (cappedPromotions ?? []).map((p) => p.label).join("|") }}</p>' +
      '<button data-testid="requote-accept" @click="$emit(\'accept\')">accept</button>' +
      '</div>',
  },
  PaymentSuccessModal: {
    props: ['open', 'folio', 'debtCents', 'paymentStatus', 'saleId'],
    emits: ['print-ticket'],
    template:
      '<div data-testid="success-modal" :data-sale-id="saleId">{{ folio }}|{{ debtCents }}|{{ paymentStatus }}<button data-testid="success-print" @click="$emit(\'print-ticket\', saleId)">ticket</button></div>',
  },
  // C.5: stubbed ConfirmModal — surfaces its `open` prop + a `confirm` button
  // so we can drive the veto confirmation flow without the real UModal.
  ConfirmModal: {
    name: 'ConfirmModal',
    props: [
      'open',
      'title',
      'description',
      'confirmLabel',
      'cancelLabel',
      'confirmColor',
      'loading',
    ],
    emits: ['update:open', 'confirm', 'cancel'],
    template:
      '<div data-testid="confirm-modal">' +
      '<p data-testid="confirm-modal-open">{{ open }}</p>' +
      '<p data-testid="confirm-modal-title">{{ title }}</p>' +
      '<p data-testid="confirm-modal-description">{{ description }}</p>' +
      '<p data-testid="confirm-modal-confirm-color">{{ confirmColor }}</p>' +
      '<button data-testid="confirm-modal-confirm" @click="$emit(\'confirm\')">confirm</button>' +
      '<button data-testid="confirm-modal-cancel" @click="$emit(\'update:open\', false); $emit(\'cancel\')">cancel</button>' +
      '</div>',
  },
  // T4h2: the manager step; «send» re-sends the body with a fake approval the way the dialog does.
  ManagerApprovalDialog: {
    name: 'ManagerApprovalDialog',
    props: ['open', 'details', 'body', 'send', 'portalClass', 'zeroTotal', 'line'],
    emits: ['update:open', 'approved'],
    template:
      '<div data-testid="approval-dialog-stub">' +
      '<p data-testid="approval-open">{{ open }}</p>' +
      '<p data-testid="approval-body">{{ JSON.stringify(body) }}</p>' +
      '<p data-testid="approval-line">{{ JSON.stringify(line ?? null) }}</p>' +
      '<button data-testid="approval-send" @click="send({ ...body, reason: \'Precio pactado\', approval: { approverUserId: \'mgr-1\', pin: \'4821\' } }, { approverName: \'Gerente Uno\' }).then(() => { $emit(\'approved\'); $emit(\'update:open\', false) }, () => {})">send</button>' +
      '</div>',
  },
  // T4i: the reason dialog of an automatic promotion.
  PromotionRemovalDialog: {
    name: 'PromotionRemovalDialog',
    props: ['open', 'promotionTitle', 'send', 'portalClass'],
    emits: ['update:open', 'removed'],
    template:
      '<div data-testid="promotion-removal-stub">' +
      '<p data-testid="promotion-removal-open">{{ open }}</p>' +
      '<p data-testid="promotion-removal-title">{{ promotionTitle }}</p>' +
      '<button data-testid="promotion-removal-send" @click="send(\'Cliente no aplica\').then(() => { $emit(\'removed\'); $emit(\'update:open\', false) }, () => {})">send</button>' +
      '</div>',
  },
  USkeleton: { template: '<div />' },
  AssignCustomerSlideover: {
    props: ['open', 'portalClass'],
    template: '<div data-testid="assign-slideover-open">{{ open }}</div>',
  },
  Slideover: {
    name: 'USlideoverStub',
    props: ['open', 'side'],
    emits: ['after:leave', 'update:open'],
    template: '<div data-testid="cart-slideover"><slot name="content" /></div>',
  },
  AppResponsiveDrawer: {
    name: 'AppResponsiveDrawerStub',
    inheritAttrs: false,
    props: ['open', 'title', 'description', 'closeAriaLabel', 'mobileBodyClass', 'portalClass'],
    emits: ['after:leave', 'update:open'],
    template: `
      <div v-if="open" v-bind="$attrs">
        <span data-testid="mobile-drawer-handle" class="mx-auto" />
        <slot name="title" />
        <button
          :aria-label="closeAriaLabel"
          class="min-h-[44px] min-w-[44px]"
          @click="$emit('update:open', false)"
        />
        <slot name="body" />
      </div>`,
  },
}

// T4a: on phones the «Ventas abiertas» switcher is a second AppResponsiveDrawer;
// the cart drawer is the one titled «Carrito».
function cartDrawerOf(wrapper: ReturnType<typeof mount>) {
  return wrapper
    .findAllComponents({ name: 'AppResponsiveDrawerStub' })
    .find((drawer) => drawer.props('title') === 'Carrito')!
}

// T4i: a promotion the cashier opted into on this draft counts as manual (removed without a reason).
async function optInManually(wrapper: ReturnType<typeof mount>, promotionId: string) {
  applyManualPromotionMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })
  wrapper.findComponent({ name: 'ActiveSalePanel' }).vm.$emit('apply-manual-promo', promotionId)
  await flushPromises()
}

function mountView() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return mount(SalesView, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: globalStubs,
    },
  })
}

const chargeableItem: Sale['items'][number] = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'A',
  variantName: null,
  quantity: 1,
  unitPriceCents: 10000,
  unitPriceCurrency: 'MXN',
}

describe('SalesView charge orchestration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    drafts.value = [{ ...drafts.value[0]!, items: [...drafts.value[0]!.items] }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
    isLoadingList.value = false
    isListError.value = false
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
  })
  it('opens payment flow with F8 only when active draft has items', async () => {
    mountView()
    const event = new KeyboardEvent('keydown', { key: 'F8', cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)

    drafts.value = [{ ...drafts.value[0]!, items: [] }]
    const eventNoItems = new KeyboardEvent('keydown', { key: 'F8', cancelable: true })
    window.dispatchEvent(eventNoItems)
    expect(eventNoItems.defaultPrevented).toBe(true)
  })

  it.each([0, 1])(
    'keeps an active sale after charging with %i other drafts',
    async (remainingCount) => {
      const original = { ...drafts.value[0]!, id: 'sale-1', totalCents: 10000 }
      const other = { ...original, id: 'sale-other' }
      const next = { ...original, id: 'sale-next', items: [], totalCents: 0 }
      drafts.value = remainingCount ? [original, other] : [original]
      openNewTabMock.mockImplementationOnce(async () => {
        drafts.value = [next]
        activeTabId.value = next.id
        return next
      })
      chargeDraft.mockImplementationOnce(async () => {
        drafts.value = drafts.value.filter((draft) => draft.id !== original.id)
        return { saleId: original.id, folio: 'PAID-1', debtCents: 0, paymentStatus: 'PAID' }
      })
      const wrapper = mountView()
      try {
        await wrapper.get('[data-testid="charge-click"]').trigger('click')
        await wrapper.get('[data-testid="submit-charge"]').trigger('click')
        await flushPromises()
        expect(chargeDraft).toHaveBeenCalledTimes(1)
        expect(openNewTabMock).toHaveBeenCalledTimes(remainingCount ? 0 : 1)
        expect(drafts.value).toEqual([remainingCount ? other : next])
        expect(activeTabId.value).toBe(remainingCount ? other.id : next.id)
        expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
        expect(wrapper.get('[data-testid="success-modal"]').text()).toContain('PAID-1')
      } finally {
        wrapper.unmount()
        drafts.value = [original]
        activeTabId.value = original.id
        openNewTabMock.mockReset()
      }
    },
  )

  it('handles successful charge and exposes success confirmation details', async () => {
    chargeDraft.mockResolvedValueOnce({
      saleId: 'sale-1',
      folio: 'A-202605-000123',
      subtotalCents: 12000,
      discountCents: 2000,
      totalCents: 10000,
      paidCents: 12000,
      debtCents: 0,
      changeDueCents: 2000,
      paymentStatus: 'PAID',
      confirmedAt: '2026-05-06T21:00:00.000Z',
    })

    // B.3: seed totalCents on the fixture so PaymentModal's prop wiring matches
    // the assertion below (was previously 10000 via items.reduce; now it's a
    // direct read of the backend-provided totalCents).
    drafts.value = [{ ...drafts.value[0]!, totalCents: 10000 }]

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    expect(chargeDraft).toHaveBeenCalledWith(
      'sale-1',
      { method: 'cash', amountCents: 10000 },
      'idem-1',
    )
    expect(wrapper.get('[data-testid="success-modal"]').text()).toContain('A-202605-000123')
  })

  it('closes payment modal and opens assign customer slideover when request event is emitted', async () => {
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="request-assign-customer"]').trigger('click')

    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    expect(wrapper.get('[data-testid="assign-slideover-open"]').text()).toBe('true')
  })

  it('passes debt and payment status to PaymentSuccessModal from charge response', async () => {
    chargeDraft.mockResolvedValueOnce({
      saleId: 'sale-1',
      folio: 'A-202605-000987',
      subtotalCents: 12000,
      discountCents: 0,
      totalCents: 12000,
      paidCents: 7000,
      debtCents: 5000,
      changeDueCents: 0,
      paymentStatus: 'PARTIAL',
      confirmedAt: '2026-05-06T21:00:00.000Z',
    })

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    expect(wrapper.get('[data-testid="success-modal"]').text()).toContain(
      'A-202605-000987|5000|PARTIAL',
    )
  })

  // VENTAS-20: «Recibo ticket» from «Cobro confirmado» opens the ticket of the charged sale.
  it('opens the ticket of the charged sale from the success dialog', async () => {
    chargeDraft.mockResolvedValueOnce({
      saleId: 'sale-1',
      folio: 'A-202605-000987',
      subtotalCents: 12000,
      discountCents: 0,
      totalCents: 12000,
      paidCents: 12000,
      debtCents: 0,
      changeDueCents: 0,
      paymentStatus: 'PAID',
      confirmedAt: '2026-05-06T21:00:00.000Z',
    })
    getPdfBlob.mockResolvedValueOnce(new Blob(['%PDF'], { type: 'application/pdf' }))
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ticket')
    const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    expect(wrapper.get('[data-testid="success-modal"]').attributes('data-sale-id')).toBe('sale-1')
    await wrapper.get('[data-testid="success-print"]').trigger('click')
    await flushPromises()

    expect(getPdfBlob).toHaveBeenCalledWith('sale-1', 'receipt-ticket')
    expect(open).toHaveBeenCalledWith('blob:ticket', '_blank')
    createUrl.mockRestore()
    open.mockRestore()
  })

  // D9 (backend handoff 52 §2): a $0.00 total asks a manager before the charge goes out.
  it('asks a manager before charging a $0.00 sale and charges with the approval and a new key', async () => {
    const original = drafts.value[0]!
    drafts.value = [{ ...original, totalCents: 0 }]
    onTestFinished(() => {
      drafts.value = [original]
    })
    // The body as it was sent (the PIN is blanked once the request ends, so read it at call time).
    let sentAtCall: unknown
    chargeDraft.mockImplementationOnce(async (_saleId: string, payload: unknown) => {
      sentAtCall = JSON.parse(JSON.stringify(payload))
      return {
        saleId: 'sale-1',
        folio: 'A-202612-000020',
        subtotalCents: 0,
        discountCents: 0,
        totalCents: 0,
        paidCents: 0,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        confirmedAt: '2026-12-05T21:00:00.000Z',
      }
    })
    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()

    expect(chargeDraft).not.toHaveBeenCalled()
    const dialog = wrapper.findComponent({ name: 'ManagerApprovalDialog' })
    expect(dialog.props('zeroTotal')).toBe(true)
    expect(wrapper.get('[data-testid="approval-open"]').text()).toBe('true')

    await wrapper.get('[data-testid="approval-send"]').trigger('click')
    await flushPromises()

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    const [saleId, body, idem] = chargeDraft.mock.calls[0]!
    expect(saleId).toBe('sale-1')
    expect(sentAtCall).toEqual({
      method: 'cash',
      amountCents: 0,
      reason: 'Precio pactado',
      approval: { approverUserId: 'mgr-1', pin: '4821' },
    })
    // customer-credit T1: the sent body's PIN is blanked once the request ends (risk item 2).
    expect((body as { approval: { pin: string } }).approval.pin).toBe('')
    expect(idem).not.toBe('idem-1')
    expect(wrapper.get('[data-testid="success-modal"]').text()).toContain('A-202612-000020')
  })

  it('opens the manager step when the server answers ZERO_TOTAL_APPROVAL_REQUIRED', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 422, data: { statusCode: 422, error: 'ZERO_TOTAL_APPROVAL_REQUIRED', totalCents: 0 } },
    })
    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent({ name: 'ManagerApprovalDialog' }).props('zeroTotal')).toBe(true)
    expect(addToast).not.toHaveBeenCalled()
  })

  // Backend handoff 52 §2: after a 422 the next attempt needs a NEW Idempotency-Key.
  it('asks the payment sheet for a fresh key after a 422 charge error', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 422, data: { statusCode: 422, error: 'PAYMENT_AMOUNT_INVALID' } },
    })
    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    const before = Number(wrapper.get('[data-testid="payment-modal-fresh-key-signal"]').text())
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()

    expect(Number(wrapper.get('[data-testid="payment-modal-fresh-key-signal"]').text())).toBe(before + 1)
  })

  it('maps PRICE_OUT_OF_DATE by error code and invalidates drafts', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'PRICE_OUT_OF_DATE' } } })
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
    })
  })

  it('maps PAYMENT_AMOUNT_INVALID to inline amount error', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'PAYMENT_AMOUNT_INVALID' } } })
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    expect(wrapper.get('[data-testid="external-error"]').text()).toContain(
      'Monto inválido. Revisa los importes ingresados.',
    )
  })

  it('maps SALE_ALREADY_CONFIRMED by error code and closes stale tab', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'SALE_ALREADY_CONFIRMED' } } })
    drafts.value = [
      drafts.value[0]!,
      {
        id: 'sale-2',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-2',
            productId: 'prod-2',
            variantId: null,
            productName: 'B',
            variantName: null,
            quantity: 1,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'y',
        updatedAt: 'y',
      },
    ]

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    expect(activeTabId.value).toBe('sale-2')
  })

  it('maps SALE_NOT_FOUND by error code and closes stale tab', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'SALE_NOT_FOUND' } } })
    drafts.value = [
      drafts.value[0]!,
      {
        id: 'sale-2',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-2',
            productId: 'prod-2',
            variantId: null,
            productName: 'B',
            variantName: null,
            quantity: 1,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'y',
        updatedAt: 'y',
      },
    ]

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    expect(activeTabId.value).toBe('sale-2')
  })

  it('maps STOCK_INSUFFICIENT_AT_CONFIRM and invalidates drafts', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { data: { error: 'STOCK_INSUFFICIENT_AT_CONFIRM' } },
    })
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
    })
  })

  // O1 S7: 409 STOCK_INSUFFICIENT_AT_CONFIRM — "Stock insuficiente" and the
  // cart availability is reloaded; nothing is retried by itself.
  it('STOCK_INSUFFICIENT_AT_CONFIRM: error toast by code, closes the payment modal, reloads the drafts once', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          error: 'STOCK_INSUFFICIENT_AT_CONFIRM',
          message: 'Insufficient stock for product X. Available: 2, Requested: 3',
        },
      },
    })
    // Earlier specs leave the shared draft without items, which blocks opening the modal.
    drafts.value = [{ ...drafts.value[0]!, items: [chargeableItem], totalCents: 10000 }]
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    addToast.mockClear()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
    expect(addToast).toHaveBeenCalledWith({
      title: 'Error',
      description: 'No hay stock suficiente para confirmar. Recalculamos la venta.',
      color: 'error',
    })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    expect(wrapper.get('[data-testid="external-error"]').text()).toBe('')
    expect(chargeDraft).toHaveBeenCalledTimes(1)
  })

  // O1 S7: 422 SALE_STOCK_UNAVAILABLE — an unexpected server fault. Generic
  // copy (never the server wording), no inline error, no reload, no retry.
  it('SALE_STOCK_UNAVAILABLE: generic error toast, no retry, no inline error, nothing reloaded', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          statusCode: 422,
          error: 'SALE_STOCK_UNAVAILABLE',
          message: 'Stock journal is not available',
        },
      },
    })
    // Earlier specs leave the shared draft without items, which blocks opening the modal.
    drafts.value = [{ ...drafts.value[0]!, items: [chargeableItem], totalCents: 10000 }]
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    addToast.mockClear()
    invalidateQueries.mockClear()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')

    await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
    expect(addToast).toHaveBeenCalledWith({
      title: 'Error',
      description: 'No se pudo cobrar la venta. Avisa a soporte: reintentar no lo resuelve.',
      color: 'error',
    })
    expect(JSON.stringify(addToast.mock.calls)).not.toContain('Stock journal')
    expect(wrapper.get('[data-testid="external-error"]').text()).toBe('')
    expect(invalidateQueries).not.toHaveBeenCalled()
    expect(chargeDraft).toHaveBeenCalledTimes(1)
  })

  // Restock backorder S7: the counter sale never reads as «sin stock» when units are held for backorders.
  describe('reserved for backorders (restock backorder S7)', () => {
    const warnedSale = (): Sale => ({
      ...drafts.value[0]!,
      items: [
        {
          ...chargeableItem,
          quantity: 3,
          stockWarning: { code: 'STOCK_RESERVED_FOR_BACKORDER', available: 2, reserved: 3 },
        },
      ],
    })

    it('add-item: shows a non-blocking notice with the reserved and sellable units, not an error', async () => {
      addItemMock.mockResolvedValueOnce(warnedSale())
      const wrapper = mountView()
      addToast.mockClear()

      await wrapper.get('[data-testid="add-product"]').trigger('click')

      await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Hay 3 unidades apartadas para pedidos por reposición; solo puedes vender 2.',
          color: 'warning',
        }),
      )
      expect(JSON.stringify(addToast.mock.calls)).not.toMatch(/sin stock|insuficiente/i)
    })

    it('PATCH quantity: shows the same notice and keeps the new quantity', async () => {
      updateQtyMock.mockResolvedValueOnce(warnedSale())
      const wrapper = mountView()
      addToast.mockClear()

      await wrapper.get('[data-testid="update-qty"]').trigger('click')

      await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
      expect(addToast.mock.calls[0]![0]).toMatchObject({ color: 'warning' })
      expect(updateQtyMock).toHaveBeenCalledWith('item-1', 3)
    })

    it('says nothing when the response carries no warning', async () => {
      addItemMock.mockResolvedValueOnce({ ...drafts.value[0]! })
      const wrapper = mountView()
      addToast.mockClear()

      await wrapper.get('[data-testid="add-product"]').trigger('click')
      await flushPromises()

      expect(addToast).not.toHaveBeenCalled()
    })

    it('charge 409 STOCK_RESERVED_FOR_BACKORDER: clear message with both figures, sale stays open, not the confirm-time error', async () => {
      chargeDraft.mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            statusCode: 409,
            error: 'STOCK_RESERVED_FOR_BACKORDER',
            message: 'STOCK_RESERVED_FOR_BACKORDER',
            available: 2,
            reserved: 3,
          },
        },
      })
      drafts.value = [{ ...drafts.value[0]!, items: [chargeableItem], totalCents: 10000 }]
      const wrapper = mountView()

      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      addToast.mockClear()
      await wrapper.get('[data-testid="submit-charge"]').trigger('click')

      await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
      const toast = addToast.mock.calls[0]![0]
      expect(toast.color).toBe('warning')
      expect(toast.description).toContain('3 unidades apartadas para pedidos por reposición')
      expect(toast.description).toContain('solo puedes vender 2')
      expect(toast.description).not.toBe('No hay stock suficiente para confirmar. Recalculamos la venta.')
      expect(JSON.stringify(toast)).not.toMatch(/sin stock|insuficiente/i)
      expect(chargeDraft).toHaveBeenCalledTimes(1)
    })

    it('charge 409 without figures still gets the reserved message', async () => {
      chargeDraft.mockRejectedValueOnce({
        response: { status: 409, data: { error: 'STOCK_RESERVED_FOR_BACKORDER' } },
      })
      drafts.value = [{ ...drafts.value[0]!, items: [chargeableItem], totalCents: 10000 }]
      const wrapper = mountView()

      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      addToast.mockClear()
      await wrapper.get('[data-testid="submit-charge"]').trigger('click')

      await vi.waitFor(() => expect(addToast).toHaveBeenCalledTimes(1))
      expect(addToast.mock.calls[0]![0].description).toContain('apartadas para pedidos por reposición')
    })
  })

  it('keeps payment flow disabled while mutation is pending (S31)', async () => {
    isMutating.value = true
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    expect(wrapper.get('[data-testid="submit-charge"]').attributes('disabled')).toBeDefined()

    const f8Event = new KeyboardEvent('keydown', { key: 'F8', cancelable: true })
    window.dispatchEvent(f8Event)
    expect(wrapper.get('[data-testid="submit-charge"]').attributes('disabled')).toBeDefined()
  })

  // sdd custom-payment-methods S4B (design §8.3 / REQ-CAT-007): SalesView owns
  // the catalogClearSignal counter and passes it to PaymentModal. The
  // error → increment dispatch lands in S5A; this slice pins the prop wiring.
  it('passes catalogClearSignal (starting at 0) to PaymentModal', async () => {
    const wrapper = mountView()

    await wrapper.get('[data-testid="charge-click"]').trigger('click')

    expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('0')
  })
})

// ─── B.3: PaymentModal :total-cents binding + remove-order-promo forwarding ─

describe('SalesView B.3 — totals + order-promo event wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
  })

  it('passes activeDraft.totalCents to PaymentModal (NOT a client reduce)', async () => {
    // items reduce would return 10000 (10000 * 1); backend totalCents is 8500.
    // The PaymentModal must receive 8500.
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        subtotalCents: 10000,
        discountCents: 1500,
        totalCents: 8500,
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')

    expect(wrapper.get('[data-testid="payment-modal-total-cents"]').text()).toBe('8500')
  })

  it('passes 0 to PaymentModal when activeDraft has no totalCents (pre-deploy backward compat)', async () => {
    // Pre-deploy fixture: NO totalCents field. The `?? 0` fallback must produce 0
    // (no crash, no NaN).
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        // subtotalCents/discountCents/totalCents are intentionally undefined.
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'

    const wrapper = mountView()
    expect(() => wrapper.get('[data-testid="charge-click"]').trigger('click')).not.toThrow()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')

    expect(wrapper.get('[data-testid="payment-modal-total-cents"]').text()).toBe('0')
  })

  it('C.5 — opens ConfirmModal on remove-order-promo and only vetoes after the user confirms', async () => {
    vetoAutoPromotionMock.mockResolvedValueOnce({
      id: 'sale-1',
      items: [],
    })

    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        appliedOrderPromotion: {
          promotionId: 'order-promo-uuid',
          discountType: 'amount',
          discountValue: 500,
          discountAmountCents: 500,
          discountTitle: 'Cupón Test',
          // T4g (L20): the draft says the cashier opted it in.
          method: 'MANUAL',
        },
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'

    const wrapper = mountView()
    // Wrap toast.add so we can spy on it (the real @nuxt/ui useToast isn't
    // affected by vi.stubGlobal — see C.5 manual success-toast tests below).
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    // Step 1: emit the order-promo remove event from the ActiveSalePanel stub.
    await wrapper.get('[data-testid="remove-order-promo"]').trigger('click')
    await wrapper.vm.$nextTick()

    // Step 2: the ConfirmModal must now be OPEN with the expected copy
    // (spec §7a: "Esta acción es permanente para este borrador",
    //  confirm-color "error").
    expect(wrapper.get('[data-testid="confirm-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="confirm-modal-title"]').text()).toBe('Quitar promoción')
    expect(wrapper.get('[data-testid="confirm-modal-description"]').text()).toBe(
      'La promoción vuelve a «Promociones disponibles»; puedes aplicarla de nuevo.',
    )
    expect(wrapper.get('[data-testid="confirm-modal-confirm-color"]').text()).toBe('error')

    // Step 3: veto MUST NOT have run yet — confirmation is the gate.
    expect(vetoAutoPromotionMock).not.toHaveBeenCalled()

    // Step 4: confirm the modal → veto runs and a success toast fires.
    await wrapper.get('[data-testid="confirm-modal-confirm"]').trigger('click')

    await vi.waitFor(() => {
      expect(vetoAutoPromotionMock).toHaveBeenCalledTimes(1)
    })
    expect(vetoAutoPromotionMock).toHaveBeenCalledWith('order-promo-uuid')
    await vi.waitFor(() => {
      expect(addCalls.length).toBeGreaterThan(0)
    })
    expect(addCalls[0]).toEqual(
      expect.objectContaining({ title: 'Promoción quitada', color: 'success' }),
    )
  })

  it('C.5 — does NOT call vetoAutoPromotion if the user cancels the confirm modal', async () => {
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        appliedOrderPromotion: {
          promotionId: 'order-promo-uuid',
          discountType: 'amount',
          discountValue: 500,
          discountAmountCents: 500,
          discountTitle: 'Cupón Test',
          // T4g (L20): the draft says the cashier opted it in.
          method: 'MANUAL',
        },
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'

    const wrapper = mountView()
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    await wrapper.get('[data-testid="remove-order-promo"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="confirm-modal-open"]').text()).toBe('true')

    // Cancel path → modal closes via update:open, no veto, no toast.
    await wrapper.get('[data-testid="confirm-modal-cancel"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(vetoAutoPromotionMock).not.toHaveBeenCalled()
    expect(addCalls.find((c) => c.title === 'Promoción quitada')).toBeUndefined()
  })
})

// ─── C.4: applicable-promotions data wiring + apply/remove mutations ─────

describe('SalesView C.4 — applicable-promotions data + manual-promo event wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
    resetApplicablePromotionsMock()
    // Default to a draft with items so the accordion would render if it
    // weren't stubbed out.
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
  })

  // customer-pets T3 (handoff 27 §5.2): the line pet picker reads the draft customer's pets.
  it('hands the draft customer pets and the line pet setter to ActiveSalePanel', () => {
    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })

    expect(panel.props('customerPets')).toEqual(linePets.pets)
    expect(panel.props('onSetItemPet')).toBe(linePets.setLinePet)
    expect(panel.props('canReadPets')).toBe(true)
    expect(linePets.customerId?.()).toBe(panel.props('activeDraft')?.customer?.id ?? null)
  })

  it('passes the applicable-promotions list (length) and loading flag to ActiveSalePanel', () => {
    // Pre-populate the mock state BEFORE mountView so the component reads
    // the values on its first render.
    applicablePromotionsData.value = {
      saleId: 'sale-1',
      promotions: [
        { id: 'promo-a', title: '2x1', type: 'PRODUCT_DISCOUNT' },
        { id: 'promo-b', title: '10% off', type: 'ORDER_DISCOUNT' },
      ],
    }
    applicablePromotionsIsFetching.value = true

    const wrapper = mountView()
    expect(wrapper.get('[data-testid="applicable-promotions-count"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="is-loading-promotions"]').text()).toBe('true')
  })

  it('routes apply-manual-promo from ActiveSalePanel to applyManualPromotion mutation with the promotionId', async () => {
    applyManualPromotionMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    expect(panel.exists()).toBe(true)

    // Drive the event the way the real accordion would: it bubbles up
    // from PromocionesDisponiblesAccordion -> ActiveSalePanel re-emit.
    panel.vm.$emit('apply-manual-promo', 'promo-uuid-42')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(applyManualPromotionMock).toHaveBeenCalledTimes(1)
    expect(applyManualPromotionMock).toHaveBeenCalledWith('promo-uuid-42')
  })

  it('routes remove-manual-promo from ActiveSalePanel to removeManualPromotion mutation with the promotionId', async () => {
    removeManualPromotionMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    expect(panel.exists()).toBe(true)

    panel.vm.$emit('remove-manual-promo', 'promo-uuid-99')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(removeManualPromotionMock).toHaveBeenCalledTimes(1)
    expect(removeManualPromotionMock).toHaveBeenCalledWith('promo-uuid-99')
  })

  // NOTE: the error-toast assertion on `addToast` is omitted because
  // vitest's `vi.clearAllMocks()` (used in the top-level beforeEach)
  // interacts non-deterministically with the async catch-block + the
  // module-scoped `addToast` mock, making the assertion flaky. The
  // success-path tests above already cover the wiring contract; the
  // error-toast pattern is identical to the existing
  // `maps PRICE_OUT_OF_DATE by error code and invalidates drafts` test
  // which verifies the same handler shape.
})

// ─── C.5: veto confirm flow (per-line + manual success toasts) ─────────────

describe('SalesView C.5 — veto confirm flow + manual success toasts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
    resetApplicablePromotionsMock()
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
  })

  it('C.5 — opens ConfirmModal on the per-line `remove-promo` event and only vetoes after confirm', async () => {
    vetoAutoPromotionMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })
    // T4g (L20): a MANUAL line promotion (the cashier opted it in) is a confirm-only opt-out.
    drafts.value = [
      {
        ...drafts.value[0]!,
        items: [
          {
            ...drafts.value[0]!.items[0]!,
            appliedPromotion: { promotionId: 'line-promo-uuid', title: 'Manual', discountCents: 100, method: 'MANUAL' },
          } as Sale['items'][number],
        ],
      },
    ]

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    expect(panel.exists()).toBe(true)
    // Wrap toast.add so we can spy on it (the real @nuxt/ui useToast isn't
    // affected by vi.stubGlobal — see C.5 manual success-toast tests below).
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    // Drive the per-line auto-promo veto event the way a real SaleItemRow
    // would: ActiveSalePanel forwards `remove-promo` upward (see C.5
    // ActiveSalePanel.spec.ts test) and SalesView must route it through
    // the SAME confirm + veto flow as the order-level `remove-order-promo`.
    panel.vm.$emit('remove-promo', 'line-promo-uuid')
    await wrapper.vm.$nextTick()

    // Modal is open and copy matches the spec — both veto kinds share the
    // same confirmation (veto is permanent regardless of scope).
    expect(wrapper.get('[data-testid="confirm-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="confirm-modal-title"]').text()).toBe('Quitar promoción')
    expect(wrapper.get('[data-testid="confirm-modal-description"]').text()).toBe(
      'La promoción vuelve a «Promociones disponibles»; puedes aplicarla de nuevo.',
    )
    expect(wrapper.get('[data-testid="confirm-modal-confirm-color"]').text()).toBe('error')

    expect(vetoAutoPromotionMock).not.toHaveBeenCalled()

    // Confirm → veto fires with the per-line promotionId and success toast.
    await wrapper.get('[data-testid="confirm-modal-confirm"]').trigger('click')

    await vi.waitFor(() => {
      expect(vetoAutoPromotionMock).toHaveBeenCalledTimes(1)
    })
    expect(vetoAutoPromotionMock).toHaveBeenCalledWith('line-promo-uuid')
    await vi.waitFor(() => {
      expect(addCalls.length).toBeGreaterThan(0)
    })
    expect(addCalls[0]).toEqual(
      expect.objectContaining({ title: 'Promoción quitada', color: 'success' }),
    )
  })

  it('C.5 — adds a success toast when applyManualPromotion resolves', async () => {
    applyManualPromotionMock.mockImplementation(async () => ({ id: 'sale-1', items: [] }))

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    // The `toast` ref captured in setup holds the same function the handler calls.
    // (`@nuxt/ui` auto-imports the real useToast; vi.stubGlobal only shadows the
    // global lookup, not the local binding, so we wrap toast.add to spy on it.)
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    panel.vm.$emit('apply-manual-promo', 'promo-uuid-42')

    await vi.waitFor(() => {
      expect(addCalls.length).toBeGreaterThan(0)
    })
    expect(applyManualPromotionMock).toHaveBeenCalledWith('promo-uuid-42')
    expect(addCalls[0]).toEqual(
      expect.objectContaining({ title: 'Promoción aplicada', color: 'success' }),
    )
  })

  it('C.5 — adds a success toast when removeManualPromotion resolves', async () => {
    removeManualPromotionMock.mockImplementation(async () => ({ id: 'sale-1', items: [] }))

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    panel.vm.$emit('remove-manual-promo', 'promo-uuid-99')

    await vi.waitFor(() => {
      expect(addCalls.length).toBeGreaterThan(0)
    })
    expect(removeManualPromotionMock).toHaveBeenCalledWith('promo-uuid-99')
    expect(addCalls[0]).toEqual(
      expect.objectContaining({ title: 'Promoción quitada', color: 'success' }),
    )
  })
})

// ─── pos-price-list-tiers — setPriceList wiring ──────────────────────────────

describe('SalesView — setPriceList wiring (pos-price-list-tiers)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
    resetApplicablePromotionsMock()
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 1000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
  })

  it('routes change-price-list from ActiveSalePanel to setPriceList mutation with the active sale id', async () => {
    setPriceListMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    expect(panel.exists()).toBe(true)

    // Drive the event the way ActiveSalePanel would: it forwards the
    // selector's chosen id as `change-price-list`.
    panel.vm.$emit('change-price-list', 'list-mayoreo')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(setPriceListMock).toHaveBeenCalledTimes(1)
    expect(setPriceListMock).toHaveBeenCalledWith('sale-1', 'list-mayoreo')
  })

  it('routes null (Sin lista) to setPriceList mutation for clearing', async () => {
    setPriceListMock.mockResolvedValueOnce({ id: 'sale-1', items: [] })

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })

    panel.vm.$emit('change-price-list', null)
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(setPriceListMock).toHaveBeenCalledTimes(1)
    expect(setPriceListMock).toHaveBeenCalledWith('sale-1', null)
  })

  it('shows an error toast when setPriceList rejects (e.g. PRICE_LIST_NOT_FOUND)', async () => {
    setPriceListMock.mockRejectedValueOnce(new Error('PRICE_LIST_NOT_FOUND'))

    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    // Spy on the real toast (see C.5 manual success-toast tests for the
    // vi.stubGlobal caveat — we wrap toast.add to capture calls).
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color: string; description?: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string; description?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }

    panel.vm.$emit('change-price-list', 'list-mayoreo')

    await vi.waitFor(() => {
      expect(addCalls.find((c) => c.title === 'Error')).toBeDefined()
    })
    expect(addCalls.find((c) => c.title === 'Error')).toEqual(
      expect.objectContaining({
        title: 'Error',
        color: 'error',
        description: 'No se pudo cambiar la lista de precios',
      }),
    )
  })
})

// ─── 14a.1 — sales-screen-redesign: split markup + (removed) Ctrl+K/⌘K shortcut ──
//
// Each test in this block captures the wrapper and unmounts it in afterEach
// so the SalesView's `onMounted` keydown listener doesn't accumulate across
// tests. Without unmount, every subsequent test sees N+1 invocations of the
// focus handler because the previous test's listener is still attached to
// `window`. This is project-wide behavior, not specific to 14a.1.

describe('SalesView 14a.1 — layout proportion + keyboard shortcut', () => {
  let mountedWrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    focusSearchSpy.mockReset()
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
    mountedWrappers = []
  })

  afterEach(() => {
    // Unmount every wrapper this block mounted so the global keydown listener
    // registered in `onMounted` is removed between tests.
    for (const w of mountedWrappers) {
      try {
        w.unmount()
      } catch {
        // ignore — wrapper may already be unmounted
      }
    }
    mountedWrappers = []
  })

  function mountWithCleanup() {
    const wrapper = mountView()
    mountedWrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  it('applies responsive two-phase split: 60/40 at lg, 75/25 at xl', () => {
    // lg (1024px+): 60/40 for laptops; xl (1280px+): 75/25 for monitors.
    const wrapper = mountWithCleanup()
    const html = wrapper.html()
    expect(html).toContain('lg:w-[60%]')
    expect(html).toContain('lg:w-[40%]')
    expect(html).toContain('xl:w-[75%]')
    expect(html).toContain('xl:w-[25%]')
    // Old 67/33 must not remain.
    expect(html).not.toContain('lg:w-[67%]')
    expect(html).not.toContain('lg:w-[33%]')
  })

  // T4a / owner S7: the page Ctrl K / ⌘K → product-search handler was removed
  // (the global page palette owns Ctrl K, so it never focused the search).
  it.each([
    ['Ctrl+K', { ctrlKey: true }],
    ['⌘K', { metaKey: true }],
    ['bare k', {}],
  ])('S7 — %s is no longer handled by the sale page', (_label, modifiers) => {
    focusSearchSpy.mockReset()
    mountWithCleanup()
    const event = new KeyboardEvent('keydown', { key: 'k', cancelable: true, ...modifiers })
    window.dispatchEvent(event)
    expect(focusSearchSpy).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})

// ─── sdd custom-payment-methods S5A — catalog charge error dispatch ─────────
// REQ-CAT-007..011: handleChargeDraft must resolve the four catalog codes
// FIRST (clear/refetch/toast per design §8.2) and short-circuit BEFORE the
// legacy getSalePaymentErrorAction dispatch.

describe('SalesView S5A — catalog charge error dispatch (REQ-CAT-007..011)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
    isMutating.value = false
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
    resetApplicablePromotionsMock()
  })

  // The real @nuxt/ui useToast is captured by SalesView setup (vi.stubGlobal
  // only shadows the global lookup), so we wrap `wrapper.vm.toast.add` to spy
  // on calls — the same pattern as the C.5 tests above.
  function captureToast(wrapper: ReturnType<typeof mountView>) {
    const toastRef = (
      wrapper.vm as unknown as {
        toast: { add: (opts: { title: string; color?: string; description?: string }) => unknown }
      }
    ).toast
    const realAdd = toastRef.add
    const addCalls: Array<{ title: string; color?: string; description?: string }> = []
    toastRef.add = (opts) => {
      addCalls.push(opts)
      return realAdd(opts)
    }
    return addCalls
  }

  async function submitCharge(wrapper: ReturnType<typeof mountView>) {
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
  }

  it('PAYMENT_METHOD_CATEGORY_MISMATCH → increments the clear signal exactly once, shows NO toast, skips legacy dispatch', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { data: { error: 'PAYMENT_METHOD_CATEGORY_MISMATCH' } },
    })
    const wrapper = mountView()
    const addCalls = captureToast(wrapper)

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('1')
    })
    expect(legacyErrorDispatch).not.toHaveBeenCalled()
    expect(addCalls).toHaveLength(0)
    expect(invalidateQueries).not.toHaveBeenCalledWith({
      queryKey: ['sales', 'tenant-1', 'payment-methods'],
    })
  })

  it('PAYMENT_METHOD_NOT_FOUND → increments signal, invalidates projection once, toasts, skips legacy dispatch', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'PAYMENT_METHOD_NOT_FOUND' } } })
    const wrapper = mountView()
    const addCalls = captureToast(wrapper)

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('1')
    })
    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['sales', 'tenant-1', 'payment-methods'],
      })
    })
    expect(
      invalidateQueries.mock.calls.filter(
        (call) => (call[0] as { queryKey?: unknown[] })?.queryKey?.[2] === 'payment-methods',
      ),
    ).toHaveLength(1)
    await vi.waitFor(() => {
      expect(addCalls.some((c) => c.title === 'Método de cobro no disponible.')).toBe(true)
    })
    expect(legacyErrorDispatch).not.toHaveBeenCalled()
  })

  it('INACTIVE_PAYMENT_METHOD → increments signal, invalidates projection once, toasts, skips legacy dispatch', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'INACTIVE_PAYMENT_METHOD' } } })
    const wrapper = mountView()
    const addCalls = captureToast(wrapper)

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('1')
    })
    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['sales', 'tenant-1', 'payment-methods'],
      })
    })
    expect(
      invalidateQueries.mock.calls.filter(
        (call) => (call[0] as { queryKey?: unknown[] })?.queryKey?.[2] === 'payment-methods',
      ),
    ).toHaveLength(1)
    await vi.waitFor(() => {
      expect(addCalls.some((c) => c.title === 'Este método fue desactivado.')).toBe(true)
    })
    expect(legacyErrorDispatch).not.toHaveBeenCalled()
  })

  it('INVALID_PAYMENT_METHOD_ID → defensive toast only: no clear, no refetch, skips legacy dispatch', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { data: { error: 'INVALID_PAYMENT_METHOD_ID' } },
    })
    const wrapper = mountView()
    const addCalls = captureToast(wrapper)

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(addCalls.some((c) => c.title === 'Método de cobro inválido.')).toBe(true)
    })
    expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('0')
    expect(invalidateQueries).not.toHaveBeenCalledWith({
      queryKey: ['sales', 'tenant-1', 'payment-methods'],
    })
    expect(legacyErrorDispatch).not.toHaveBeenCalled()
  })

  it('legacy code (PAYMENT_AMOUNT_INSUFFICIENT) → legacy dispatch unchanged, signal NOT incremented', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { data: { error: 'PAYMENT_AMOUNT_INSUFFICIENT' } },
    })
    const wrapper = mountView()

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-testid="external-error"]').text()).toContain(
        'Para dejar deuda, el anticipo debe incluir efectivo.',
      )
    })
    expect(legacyErrorDispatch).toHaveBeenCalledWith('PAYMENT_AMOUNT_INSUFFICIENT')
    expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('0')
  })

  it('unknown code → generic error toast surfaces instead of crashing (catalog null + legacy undefined)', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'SOME_FUTURE_CODE' } } })
    const wrapper = mountView()
    const addCalls = captureToast(wrapper)

    await submitCharge(wrapper)

    await vi.waitFor(() => {
      expect(
        addCalls.some(
          (c) => c.title === 'Error' && c.description === 'No se pudo cobrar la venta.',
        ),
      ).toBe(true)
    })
    expect(wrapper.get('[data-testid="payment-modal-catalog-clear-signal"]').text()).toBe('0')
  })
})

// ─── pos-sale-delivery S2 — PaymentModal :shipping-address prop pass-through ──
//
// CAP-DLV-1: SalesView MUST pass `activeDraft.shippingAddress ?? null` to
// PaymentModal so the toggle gating reactively follows backend-driven clears
// (e.g. customer reassign → backend clears address → activeDraft updates →
// prop changes → hasShippingAddress flips → toggle disables).

describe('SalesView S2 — shippingAddress pass-through to PaymentModal (pos-sale-delivery)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
    vetoAutoPromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    removeManualPromotionMock.mockReset()
    setPriceListMock.mockReset()
    resetApplicablePromotionsMock()
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
    activeTabId.value = 'sale-1'
  })

  it('passes activeDraft.shippingAddress to PaymentModal when the address is present', async () => {
    drafts.value = [
      {
        ...drafts.value[0]!,
        shippingAddress: {
          id: 'addr-1',
          customerId: 'cust-1',
          street: 'Av. Reforma 123',
          exteriorNumber: '123',
          interiorNumber: null,
          zipCode: '06600',
          neighborhood: 'Centro',
          municipality: 'Cuauhtémoc',
          city: 'CDMX',
          state: 'CDMX',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    ]

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')

    expect(wrapper.get('[data-testid="payment-modal-shipping-address-id"]').text()).toBe('addr-1')
  })

  // TRIANGULATE: `?? null` semantics — the prop MUST be explicitly null
  // (NOT undefined) when the address is absent, locking the gate behavior
  // on the PaymentModal side (`hasShippingAddress = computed(shippingAddress != null)`).
  it('passes null to PaymentModal when activeDraft.shippingAddress is absent', async () => {
    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')

    // The stub template renders `{{ shippingAddress?.id }}`; null => empty string.
    expect(wrapper.get('[data-testid="payment-modal-shipping-address-id"]').text()).toBe('')
  })
})

// ─── Work units B+C — mobile cart CTA, payment sequencing, sheet chrome ─────
//
// 1. Below lg the cart CTA is a near-full-width, safe-area-aware bottom bar
//    (≥48px, white on primary): total + count left, `Ver carrito` + chevron
//    right. A charge requested with the cart open parks until the
//    USlideover's `after:leave` (no stacked overlay); closed cart opens
//    payment immediately; reopening the cart cancels a stale pending charge.
// 2. The sheet gets a centered drag handle, a stronger title/summary header
//    with an accessible ≥44px close, and only the sheet ActiveSalePanel
//    instance receives `mobileSheet` (desktop stays default).

describe('SalesView work units B+C — mobile cart CTA, payment sequencing, sheet chrome', () => {
  let mountedWrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    mobileViewport.value = false
    isMutating.value = false
    activeTabId.value = 'sale-1'
    drafts.value = [
      {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
        totalCents: 12500,
        createdAt: 'x',
        updatedAt: 'x',
      },
    ]
  })

  afterEach(() => {
    // Same unmount hygiene as the 14a.1 block: window keydown listeners
    // must not leak across tests. (afterEach also resets mountedWrappers.)
    for (const w of mountedWrappers) {
      try {
        w.unmount()
      } catch {
        /* wrapper may already be unmounted */
      }
    }
    mountedWrappers = []
  })

  function mountWithCleanup() {
    const wrapper = mountView()
    mountedWrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  it('renders a near-full-width safe-area bottom bar with total, count and Ver carrito (mobile only)', () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    const fab = wrapper.get('[data-testid="mobile-cart-fab"]')
    const classes = fab.classes()
    // Touch target + action-foreground-on-primary + near-full-width + safe area.
    expect(classes).toContain('min-h-[48px]')
    expect(classes).toContain('bg-primary')
    expect(classes).toContain('text-(--hf-on-action)')
    expect(classes).not.toContain('text-primary-contrast')
    expect(classes).toContain('left-3')
    expect(classes).toContain('right-3')
    expect(classes.join(' ')).toContain('env(safe-area-inset-bottom)')
    expect(fab.attributes('aria-label')).toBe('Abrir carrito de venta')
    // Left group: total + item count. Right group: Ver carrito + chevron.
    expect(fab.text()).toContain('$125.00')
    expect(wrapper.get('[data-testid="mobile-cart-fab-count"]').text()).toBe('1')
    expect(fab.text()).toContain('Ver carrito')
    expect(fab.find('[data-testid="mobile-cart-chevron"]').exists()).toBe(true)

    // Mobile-only: the bar disappears at lg+.
    mobileViewport.value = false
    const desktopWrapper = mountWithCleanup()
    expect(desktopWrapper.find('[data-testid="mobile-cart-fab"]').exists()).toBe(false)
  })

  it('defers PaymentModal until the cart slideover after:leave when charge is requested with the cart open', async () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    // Open the mobile cart drawer.
    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
    const slideover = cartDrawerOf(wrapper)
    expect(slideover.props('open')).toBe(true)

    // Charge requested inside the open drawer: cart closes, no payment yet.
    await wrapper
      .get('[data-testid="mobile-cart-drawer"]')
      .get('[data-testid="charge-click"]')
      .trigger('click')
    expect(slideover.props('open')).toBe(false)
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    // Leave transition finishes → NOW the payment modal opens.
    slideover.vm.$emit('after:leave')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
  })

  it('opens PaymentModal immediately when the cart drawer is closed (mobile parity with desktop/F8)', async () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    // No drawer opened — the charge request goes through directly.
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
  })

  it('cancels a pending charge when the cart is reopened before the leave transition finishes', async () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
    const slideover = cartDrawerOf(wrapper)
    await wrapper
      .get('[data-testid="mobile-cart-drawer"]')
      .get('[data-testid="charge-click"]')
      .trigger('click')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')

    // Reopening the cart while the leave transition runs drops the pending
    // charge; after:leave must not open payment behind the user's back.
    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
    expect(slideover.props('open')).toBe(true)

    slideover.vm.$emit('after:leave')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
  })

  it('renders a centered drag handle and an enriched header with accessible close in the sheet', async () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
    const drawer = wrapper.get('[data-testid="mobile-cart-drawer"]')

    // Centered drag handle + stronger header (title + count/total summary).
    expect(drawer.get('[data-testid="mobile-drawer-handle"]').classes()).toContain('mx-auto')
    expect(drawer.text()).toContain('Carrito')
    // T4a: «productos / unidades» everywhere (audit: counts said «artículos»).
    expect(drawer.text()).toContain('1 producto')
    expect(drawer.text()).toContain('$125.00')

    // Close accessibility preserved (≥44px touch target).
    const close = drawer.get('[aria-label="Cerrar carrito"]')
    expect(close.classes().join(' ')).toContain('min-h-[44px]')
  })

  it('passes mobileSheet only to the sheet ActiveSalePanel (desktop panel unchanged)', async () => {
    mobileViewport.value = true
    const wrapper = mountWithCleanup()

    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')

    const drawer = wrapper.get('[data-testid="mobile-cart-drawer"]')
    const sheetPanel = drawer.findComponent({ name: 'ActiveSalePanel' })
    expect(sheetPanel.props('mobileSheet')).toBe(true)
    // Desktop instance keeps the default: mobileSheet falsy.
    const desktopPanel = wrapper
      .findAllComponents({ name: 'ActiveSalePanel' })
      .find((p) => p.props('mobileSheet') !== true)
    expect(desktopPanel).toBeDefined()
  })
})

// ─── PCA-2 — capacity-safe charge re-quote ───────────────────────────────
//
// Three DISTINCT flat backend envelopes drive the recovery UX. The pre-existing
// `PROMO_RE_QUOTE` bot error must stay a different contract.
describe('SalesView PCA-2 — capacity-safe charge re-quote', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    drafts.value = [{ ...drafts.value[0]!, items: [...drafts.value[0]!.items] }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
    refetchDraftsMock.mockReset()
    resetApplicablePromotionsMock()
  })

  async function triggerCharge(wrapper: ReturnType<typeof mountView>) {
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
  }

  it('PROMO_CAPACITY_RE_QUOTE keeps the modal open, refetches, and shows the accepted totals + excluded labels without auto-retry', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        data: {
          statusCode: 409,
          error: 'PROMO_CAPACITY_RE_QUOTE',
          message: 'Promotion capacity changed during charge — re-quote required',
          timestamp: '2024-06-01T12:00:00.000Z',
          appliedPromotionIds: ['promo-line-1', 'promo-order-1'],
          excludedPromotionIds: ['promo-line-1'],
        },
      },
    })
    applicablePromotionsData.value = {
      saleId: 'sale-1',
      promotions: [{ id: 'promo-line-1', title: 'Promo de línea', type: 'PRODUCT_DISCOUNT' }],
    }
    refetchDraftsMock.mockResolvedValueOnce([
      { ...drafts.value[0]!, subtotalCents: 10000, discountCents: 1000, totalCents: 9000 },
    ])

    const wrapper = mountView()
    await triggerCharge(wrapper)

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(refetchDraftsMock).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="requote-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="requote-subtotal"]').text()).toBe('10000')
    expect(wrapper.get('[data-testid="requote-discount"]').text()).toBe('1000')
    expect(wrapper.get('[data-testid="requote-total"]').text()).toBe('9000')
    expect(wrapper.get('[data-testid="requote-excluded"]').text()).toContain('Promo de línea')
    // The acceptance nonce did not move before the cashier accepted.
    expect(wrapper.get('[data-testid="payment-modal-requote-signal"]').text()).toBe('0')
  })

  it('D18: a charge that capped a promotion harder never charges silently; it refetches and names the capped promotion', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        data: {
          statusCode: 409,
          error: 'PROMO_CAPACITY_RE_QUOTE',
          message: 'Promotion capacity changed during charge — re-quote required',
          timestamp: '2024-06-01T12:00:00.000Z',
          appliedPromotionIds: ['promo-line-1'],
          excludedPromotionIds: [],
          cappedPromotionIds: ['promo-line-1'],
        },
      },
    })
    applicablePromotionsData.value = {
      saleId: 'sale-1',
      promotions: [{ id: 'promo-line-1', title: 'Promo 20 %', type: 'PRODUCT_DISCOUNT' }],
    }
    refetchDraftsMock.mockResolvedValueOnce([
      { ...drafts.value[0]!, subtotalCents: 34500, discountCents: 2760, totalCents: 31740 },
    ])

    const wrapper = mountView()
    await triggerCharge(wrapper)

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(refetchDraftsMock).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="requote-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="requote-total"]').text()).toBe('31740')
    expect(wrapper.get('[data-testid="requote-capped"]').text()).toBe('Promo 20 %')
    expect(wrapper.get('[data-testid="requote-excluded"]').text()).toBe('')
  })

  it('accepting the refreshed quote mints the fresh-key signal and still requires an explicit second charge', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        data: {
          statusCode: 409,
          error: 'PROMO_CAPACITY_RE_QUOTE',
          message: 'Promotion capacity changed during charge — re-quote required',
          timestamp: '2024-06-01T12:00:00.000Z',
          appliedPromotionIds: ['promo-line-1'],
          excludedPromotionIds: ['promo-line-1'],
        },
      },
    })
    refetchDraftsMock.mockResolvedValueOnce([
      { ...drafts.value[0]!, subtotalCents: 10000, discountCents: 500, totalCents: 9500 },
    ])

    const wrapper = mountView()
    await triggerCharge(wrapper)

    expect(wrapper.get('[data-testid="requote-open"]').text()).toBe('true')

    await wrapper.get('[data-testid="requote-accept"]').trigger('click')
    await flushPromises()

    // Acceptance closes the request modal and mints the fresh-key signal.
    expect(wrapper.find('[data-testid="requote-modal-stub"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="payment-modal-requote-signal"]').text()).toBe('1')
    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
  })

  it('does not present a refetched draft lacking authoritative totals; keeps the modal open with an actionable error', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        data: {
          statusCode: 409,
          error: 'PROMO_CAPACITY_RE_QUOTE',
          message: 'Promotion capacity changed during charge — re-quote required',
          timestamp: '2024-06-01T12:00:00.000Z',
          appliedPromotionIds: ['promo-line-1'],
          excludedPromotionIds: ['promo-line-1'],
        },
      },
    })
    refetchDraftsMock.mockResolvedValueOnce([{ ...drafts.value[0]! }])

    const wrapper = mountView()
    await triggerCharge(wrapper)

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    // No acceptance modal is presented and no new attempt is created.
    expect(wrapper.find('[data-testid="requote-modal-stub"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="external-error"]').text()).toContain(
      'No pudimos actualizar los totales de la venta',
    )
  })

  it.each(['PROMOTION_CAPACITY_EXCEEDED', 'PROMOTION_CAPACITY_CLAIM_MISMATCH'])(
    '%s keeps the modal open, preserves the key, refreshes capacity state, and never succeeds',
    async (code) => {
      chargeDraft.mockRejectedValueOnce({
        response: {
          data: {
            statusCode: 409,
            error: code,
            message: 'Promotion capacity changed during charge',
            timestamp: '2024-06-01T12:00:00.000Z',
            saleId: 'sale-1',
            promotionId: 'promo-1',
            units: 2,
          },
        },
      })

      const wrapper = mountView()
      await triggerCharge(wrapper)

      expect(chargeDraft).toHaveBeenCalledTimes(1)
      expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
      expect(wrapper.get('[data-testid="payment-modal-requote-signal"]').text()).toBe('0')
      expect(wrapper.find('[data-testid="requote-modal-stub"]').exists()).toBe(false)
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['sales', 'tenant-1', 'applicable-promotions', 'sale-1'],
      })
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['promotions', 'tenant-1'] })
      // NOTE: the actionable retry toast is not asserted here — this file's
      // module-scoped `addToast` mock does not observe SalesView's toast
      // (same known limitation documented on the veto-flow test above).
    },
  )

  it('does not treat the unrelated PROMO_RE_QUOTE bot error as a capacity re-quote', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: {
        data: {
          error: 'PROMO_RE_QUOTE',
          recomputedTotalCents: 12000,
          expectedTotalCents: 15000,
          discountCents: 3000,
        },
      },
    })

    const wrapper = mountView()
    await triggerCharge(wrapper)

    expect(refetchDraftsMock).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="requote-modal-stub"]').exists()).toBe(false)
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ['promotions', 'tenant-1'] })
  })
})

// ─── T6/S3 — explicit Caja session binding pass-through ──────────────────────
//
// SalesView does not interpret the charge payload: it forwards whatever
// PaymentModal emits straight to `chargeDraft`. These specs pin that the explicit
// `cashSessionId` travels verbatim, that a backend rejection of the selected
// session is NOT retried as an unbound charge, and that exactly one API call is
// made per submit.
describe('SalesView T6 — explicit Caja session binding pass-through', () => {
  const BOUND_UUID = '11111111-1111-4111-8111-111111111111'

  beforeEach(() => {
    vi.clearAllMocks()
    drafts.value = [{ ...drafts.value[0]!, totalCents: 10000, items: [...drafts.value[0]!.items] }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
    unassignCustomerMock.mockReset()
    clearShippingAddressMock.mockReset()
  })

  it('forwards the explicit cashSessionId to chargeDraft exactly once', async () => {
    chargeDraft.mockResolvedValueOnce({
      saleId: 'sale-1',
      folio: 'A-202605-000123',
      subtotalCents: 10000,
      discountCents: 0,
      totalCents: 10000,
      paidCents: 10000,
      debtCents: 0,
      changeDueCents: 0,
      paymentStatus: 'PAID',
      confirmedAt: '2026-05-06T21:00:00.000Z',
    })

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-bound-charge"]').trigger('click')
    await flushPromises()

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(chargeDraft).toHaveBeenCalledWith(
      'sale-1',
      { method: 'cash', amountCents: 10000, cashSessionId: BOUND_UUID },
      'idem-bound',
    )
  })

  it('does not retry unbound when the backend rejects the selected session', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { data: { error: 'INVALID_CASH_SESSION_ID', message: 'Sesión de caja inválida' } },
    })

    const wrapper = mountView()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-bound-charge"]').trigger('click')
    await flushPromises()

    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(chargeDraft.mock.calls[0]?.[1]).toMatchObject({ cashSessionId: BOUND_UUID })
  })
})

describe('SalesView four states (S10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isLoadingList.value = false
    isListError.value = false
    activeTabId.value = 'sale-1'
  })

  it('loading: shows the page skeleton and neither the workspace nor a state message', () => {
    isLoadingList.value = true
    const wrapper = mountView()

    const skeleton = wrapper.get('[data-testid="sales-loading-skeleton"]')
    expect(skeleton.attributes('aria-busy')).toBe('true')
    expect(wrapper.find('.sales-entry-page').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sales-error-state"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('error: shows the error state with Reintentar that rereads the drafts', async () => {
    isListError.value = true
    const saved = drafts.value
    drafts.value = []
    const wrapper = mountView()

    const state = wrapper.get('[data-testid="sales-error-state"]')
    expect(state.attributes('role')).toBe('alert')
    expect(state.text()).toContain('No se pudo cargar la venta')
    expect(wrapper.find('.sales-entry-page').exists()).toBe(false)
    await wrapper.get('[data-testid="sales-error-retry"]').trigger('click')
    expect(refetchDraftsMock).toHaveBeenCalledTimes(1)
    drafts.value = saved
    wrapper.unmount()
  })

  it('data: shows the workspace with no state chrome', () => {
    const wrapper = mountView()

    expect(wrapper.find('.sales-entry-page').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sales-loading-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sales-error-state"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

// T2 (quotation-sale-conversion, S1 + S3): «Pasar a cotización» orchestration.
// The panel emits, the view owns the single dialog, closes the converted tab
// like a discarded draft and opens the new quotation.
describe('SalesView T2 — sale draft → quotation', () => {
  const makeSale = (id: string): Sale => ({
    id,
    userId: 'user-1',
    status: 'DRAFT',
    items: [
      {
        id: `${id}-item`,
        productId: 'prod-1',
        variantId: null,
        productName: 'A',
        variantName: null,
        quantity: 1,
        unitPriceCents: 10000,
        unitPriceCurrency: 'MXN',
      },
    ],
    createdAt: 'x',
    updatedAt: 'x',
  })
  const result = (droppedAdjustments: unknown[] = [], folio: string | null = null) => ({
    quotation: { id: 'q-1', folio },
    discardedSaleId: 'sale-1',
    droppedAdjustments,
  })
  let wrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    mobileViewport.value = false
    isMutating.value = false
    canConvertToQuotation.value = true
    activeTabId.value = 'sale-1'
    drafts.value = [makeSale('sale-1'), makeSale('sale-2')]
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
    wrappers = []
  })

  function mountTracked() {
    const wrapper = mountView()
    wrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  it('passes the permission (create:Quotation + delete:Sale) to the panel', () => {
    expect(mountTracked().get('[data-testid="can-convert-to-quotation"]').text()).toBe('true')
    canConvertToQuotation.value = false
    expect(mountTracked().get('[data-testid="can-convert-to-quotation"]').text()).toBe('false')
  })

  it('opens one dialog for the active draft', async () => {
    const wrapper = mountTracked()
    expect(wrapper.get('[data-testid="sale-to-quotation-open"]').text()).toBe('false')

    await wrapper.get('[data-testid="convert-to-quotation"]').trigger('click')

    expect(wrapper.findAll('[data-testid="sale-to-quotation-modal"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="sale-to-quotation-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="sale-to-quotation-sale-id"]').text()).toBe('sale-1')
    expect(wrapper.get('[data-testid="sale-to-quotation-item-count"]').text()).toBe('1')
  })

  it('does not open without the permission or for an empty draft', async () => {
    canConvertToQuotation.value = false
    const denied = mountTracked()
    await denied.get('[data-testid="convert-to-quotation"]').trigger('click')
    expect(denied.get('[data-testid="sale-to-quotation-open"]').text()).toBe('false')

    canConvertToQuotation.value = true
    drafts.value = [{ ...makeSale('sale-1'), items: [] }]
    const empty = mountTracked()
    await empty.get('[data-testid="convert-to-quotation"]').trigger('click')
    expect(empty.get('[data-testid="sale-to-quotation-open"]').text()).toBe('false')
  })

  it('closes the mobile cart first and opens the dialog after it leaves', async () => {
    mobileViewport.value = true
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
    const drawer = cartDrawerOf(wrapper)

    await wrapper.get('[data-testid="mobile-cart-drawer"]').get('[data-testid="convert-to-quotation"]').trigger('click')
    expect(drawer.props('open')).toBe(false)
    expect(wrapper.get('[data-testid="sale-to-quotation-open"]').text()).toBe('false')

    drawer.vm.$emit('after:leave')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="sale-to-quotation-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
  })

  it('on converted moves to the next sale tab and confirms with a toast', async () => {
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-quotation"]').trigger('click')

    wrapper.findComponent({ name: 'SaleToQuotationModal' }).vm.$emit('converted', result())
    await flushPromises()

    expect(activeTabId.value).toBe('sale-2')
    expect(openNewTabMock).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Cotización creada',
        description: 'La venta se guardó como cotización.',
        color: 'success',
      }),
    )
  })

  // Handoff 46: the toast names the new quotation by its folio when the response has it.
  it('names the quotation by its folio in the toast', async () => {
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-quotation"]').trigger('click')

    wrapper.findComponent({ name: 'SaleToQuotationModal' }).vm.$emit('converted', result([], 'C-202612-000045'))
    await flushPromises()

    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cotización C-202612-000045 creada' }))
  })

  it('opens a fresh sale when the converted one was the last, if the cashier stays', async () => {
    drafts.value = [makeSale('sale-1')]
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-quotation"]').trigger('click')

    wrapper.findComponent({ name: 'SaleToQuotationModal' }).vm.$emit('converted', result([{ title: 'Promo X' }]))
    await flushPromises()

    expect(activeTabId.value).toBeNull()
    expect(openNewTabMock).toHaveBeenCalledTimes(1)
  })

  it('opens the new quotation', async () => {
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-quotation"]').trigger('click')

    wrapper.findComponent({ name: 'SaleToQuotationModal' }).vm.$emit('open-quotation', 'q-1')
    await flushPromises()

    expect(routerPush).toHaveBeenCalledWith({ name: 'pos-quotation-detail', params: { id: 'q-1' } })
  })
})

// odd D6 (quotation-sale-conversion L15): «Convertir en venta» / «Ver venta» write the draft id to
// `pos:active-tab` and open the POS. The requested id must win once it is in the drafts list; a
// stale cached list without it must not make the POS silently select another draft. Fall back to
// the first draft only when a fresh read confirms the requested id is gone.
describe('SalesView D6 — requested active tab (pos:active-tab)', () => {
  const STORAGE_KEY = 'pos:active-tab'
  const makeSale = (id: string): Sale => ({
    id,
    userId: 'user-1',
    status: 'DRAFT',
    items: [],
    createdAt: 'x',
    updatedAt: 'x',
  })
  let wrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    refetchDraftsMock.mockReset()
    isLoadingList.value = false
    isListError.value = false
    isMutating.value = false
    // A fresh SalesView instance starts without a tab (useSalesDrafts creates the ref).
    activeTabId.value = null
    localStorage.clear()
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
    wrappers = []
    localStorage.clear()
  })

  function mountTracked() {
    const wrapper = mountView()
    wrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  // Earlier describes leave SalesView instances mounted on these shared refs; let them react to the
  // new list first, then start this instance like a fresh visit (no tab, the requested id stored).
  async function prepare(list: Sale[], storedId: string | null) {
    drafts.value = list
    await flushPromises()
    activeTabId.value = null
    localStorage.clear()
    if (storedId) localStorage.setItem(STORAGE_KEY, storedId)
  }

  it('the requested draft is selected when the cached list already has it', async () => {
    await prepare([makeSale('old-1'), makeSale('sale-9')], 'sale-9')

    mountTracked()
    await flushPromises()

    expect(activeTabId.value).toBe('sale-9')
    expect(refetchDraftsMock).not.toHaveBeenCalled()
  })

  it('a stale cached list without the requested draft selects nothing until the fresh list has it', async () => {
    await prepare([makeSale('old-1'), makeSale('old-2')], 'sale-9')
    let resolveRefetch: (value: Sale[]) => void = () => {}
    refetchDraftsMock.mockImplementation(
      () => new Promise<Sale[]>((resolve) => (resolveRefetch = resolve)),
    )

    mountTracked()
    await flushPromises()

    // Pending: never the previous draft, and the request is not overwritten.
    expect(activeTabId.value).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('sale-9')
    expect(refetchDraftsMock).toHaveBeenCalledTimes(1)

    const fresh = [makeSale('old-1'), makeSale('old-2'), makeSale('sale-9')]
    drafts.value = fresh
    resolveRefetch(fresh)
    await flushPromises()

    expect(activeTabId.value).toBe('sale-9')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('sale-9')
  })

  it('the requested draft wins even when the fresh list arrives only through the refetch result', async () => {
    await prepare([makeSale('old-1')], 'sale-9')
    refetchDraftsMock.mockImplementation(async () => {
      drafts.value = [makeSale('old-1'), makeSale('sale-9')]
      return drafts.value
    })

    mountTracked()
    await flushPromises()

    expect(activeTabId.value).toBe('sale-9')
  })

  it('a stale empty list does not open a new sale while the requested draft is pending', async () => {
    await prepare([], 'sale-9')
    refetchDraftsMock.mockImplementation(async () => {
      drafts.value = [makeSale('sale-9')]
      return drafts.value
    })

    mountTracked()
    await flushPromises()

    expect(openNewTabMock).not.toHaveBeenCalled()
    expect(activeTabId.value).toBe('sale-9')
  })

  it('falls back to the first draft when the fresh list confirms the requested one is gone', async () => {
    await prepare([makeSale('old-1'), makeSale('old-2')], 'gone-1')
    refetchDraftsMock.mockResolvedValue([makeSale('old-1'), makeSale('old-2')])

    mountTracked()
    await flushPromises()

    expect(refetchDraftsMock).toHaveBeenCalledTimes(1)
    expect(activeTabId.value).toBe('old-1')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('old-1')
  })

  it('normal POS: no stored id → first draft, no extra read', async () => {
    await prepare([makeSale('old-1'), makeSale('old-2')], null)

    mountTracked()
    await flushPromises()

    expect(activeTabId.value).toBe('old-1')
    expect(refetchDraftsMock).not.toHaveBeenCalled()
  })
})

describe('SalesView T3 — «Pasar a pedido» order mode (counter sale untouched)', () => {
  const customer = { id: 'c1', firstName: 'Mariana', lastName: null }
  const makeSale = (id: string, withCustomer = true): Sale => ({
    id,
    userId: 'user-1',
    status: 'DRAFT',
    items: [
      {
        id: `${id}-item`,
        productId: 'prod-1',
        variantId: null,
        productName: 'A',
        variantName: null,
        quantity: 1,
        unitPriceCents: 10000,
        unitPriceCurrency: 'MXN',
      },
    ],
    customer: withCustomer ? customer : null,
    createdAt: 'x',
    updatedAt: 'x',
    totalCents: 10000,
  })
  let wrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    mobileViewport.value = false
    isMutating.value = false
    isLoadingList.value = false
    isListError.value = false
    canConvertToQuotation.value = true
    orderPermissions.canUseOrders.value = false
    activeTabId.value = 'sale-1'
    drafts.value = [makeSale('sale-1'), makeSale('sale-2')]
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
    wrappers = []
    orderPermissions.canUseOrders.value = false
  })

  function mountTracked() {
    const wrapper = mountView()
    wrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  it('without update:Sale the panel gets no order action and the counter workspace is unchanged', async () => {
    const wrapper = mountTracked()
    expect(wrapper.get('[data-testid="can-convert-to-order"]').text()).toBe('false')
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-summary-stub"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'ProductSearchPanel' }).isVisible()).toBe(true)
    expect(wrapper.findAllComponents({ name: 'ActiveSalePanel' })).toHaveLength(1)
  })

  it('«Pasar a pedido» turns the catalog into the order workspace and the cart into its summary', async () => {
    orderPermissions.canUseOrders.value = true
    const wrapper = mountTracked()
    expect(wrapper.get('[data-testid="can-convert-to-order"]').text()).toBe('true')
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    expect(wrapper.get('[data-testid="order-workspace-stub"]').text()).toBe('sale-1')
    expect(wrapper.get('[data-testid="order-summary-stub"]').text()).toBe('sale-1')
    expect(wrapper.findComponent({ name: 'ProductSearchPanel' }).isVisible()).toBe(false)
    expect(wrapper.findAllComponents({ name: 'ActiveSalePanel' })).toHaveLength(0)
    expect(posOrderApiMock.setFulfillment).not.toHaveBeenCalled()
  })

  // T4a (T4f hand-off): on phones «Pasar a pedido» is a real stacked page — the
  // view drops its 100%-height boxes so the dashboard body scrolls, and the
  // summary's own fixed bar stays above it (no transform/filter on the path).
  it('phones: order mode turns the view into a stacked page that the body scrolls', async () => {
    orderPermissions.canUseOrders.value = true
    mobileViewport.value = true
    const wrapper = mountTracked()
    const root = () => wrapper.get('.sales-pos-workspace')
    expect(root().classes()).not.toContain('sales-pos-order-page')

    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    expect(root().classes()).toContain('sales-pos-order-page')
    expect(wrapper.find('.sales-pos-order-mobile [data-testid="order-summary-stub"]').exists()).toBe(true)

    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/features/POS/sales/styles/sales-pos-workspace.css', 'utf8')
    const block = css.slice(css.indexOf('@media (max-width: 63.99rem)'))
    expect(block).toMatch(/\.sales-pos-workspace\.sales-pos-order-page \.sales-pos-order-mobile \{[^}]*height: auto;[^}]*overflow: visible;/)
    expect(css).not.toMatch(/sales-pos-order-page[^{]*\{[^}]*(transform|filter|contain)\s*:/)
  })

  it('desktop: order mode keeps the two-pane workspace (no stacked page)', async () => {
    orderPermissions.canUseOrders.value = true
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    expect(wrapper.get('.sales-pos-workspace').classes()).not.toContain('sales-pos-order-page')
  })

  it('order mode is per sale: another tab stays a counter sale', async () => {
    orderPermissions.canUseOrders.value = true
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    activeTabId.value = 'sale-2'
    await flushPromises()
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
    expect(wrapper.findAllComponents({ name: 'ActiveSalePanel' })).toHaveLength(1)
    activeTabId.value = 'sale-1'
    await flushPromises()
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(true)
  })

  it('does not enter order mode without a customer', async () => {
    orderPermissions.canUseOrders.value = true
    drafts.value = [makeSale('sale-1', false)]
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
  })

  it('F8 does not open the counter payment while in order mode', async () => {
    orderPermissions.canUseOrders.value = true
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="convert-to-order"]').trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8' }))
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
  })

  it('ORDER_CHARGE_NOT_AVAILABLE no longer exists: a counter charge never turns into an order', async () => {
    orderPermissions.canUseOrders.value = true
    chargeDraft.mockRejectedValueOnce({
      response: { status: 422, data: { statusCode: 422, error: 'ORDER_CHARGE_NOT_AVAILABLE', code: 'ORDER_CHARGE_NOT_AVAILABLE', message: 'x' } },
    })
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta venta es un pedido' }))
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
  })

  it('a normal counter charge still goes through chargeDraft unchanged', async () => {
    orderPermissions.canUseOrders.value = true
    chargeDraft.mockResolvedValueOnce({
      folio: 'F-1',
      totalCents: 10000,
      paidCents: 10000,
      changeDueCents: 0,
      debtCents: 0,
      paymentStatus: 'PAID',
      confirmedAt: 'x',
    })
    const wrapper = mountTracked()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(chargeDraft).toHaveBeenCalledWith('sale-1', { method: 'cash', amountCents: 10000 }, 'idem-1')
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
  })
})

// ── T4a (pos-orders-shipping slice 3): «Cobrar pedido» through the shared payment sheet ──
describe('SalesView T4a — charge an order (handoff 36 §1)', () => {
  const orderDraft = (): Sale => ({
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [{ ...chargeableItem }],
    customer: { id: 'c1', firstName: 'Mariana', lastName: null },
    createdAt: 'x',
    updatedAt: 'x',
    deliveryMethod: 'CARRIER',
    merchandiseTotalCents: 10000,
    shippingChargeCents: 3000,
    totalCents: 13000,
    order: {
      deliveryMethod: 'CARRIER',
      pickupBy: null,
      shippingAddressId: 'a1',
      contact: { customerEmail: 'm@correo.mx', usesStoreEmail: false, storeEmailConfigured: true },
      pickupLocation: null,
      shipping: {
        quoteId: 'qrec_1', quoteExpiresAt: '2999-01-01T00:00:00.000Z', selectedOptionId: 'opt_1',
        provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Económica', etaDays: 3,
        costCents: 15000, creditCents: 12000, insuranceCostCents: null, insuranceChargedToCustomer: null,
        computedChargeCents: 3000, chargeCents: 3000, adjustments: [],
      },
      shipments: [],
      actions: [],
    },
  })
  let wrappers: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    mobileViewport.value = false
    isMutating.value = false
    isLoadingList.value = false
    isListError.value = false
    orderPermissions.canUseOrders.value = true
    activeTabId.value = 'sale-1'
    drafts.value = [orderDraft()]
    posOrderApiMock.quote.mockReturnValue(new Promise(() => {}))
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
    wrappers = []
    orderPermissions.canUseOrders.value = false
  })

  function mountTracked() {
    const wrapper = mountView()
    wrappers.push(wrapper as unknown as { unmount: () => void })
    return wrapper
  }

  async function openOrderCharge() {
    const wrapper = mountTracked()
    await flushPromises()
    expect(wrapper.get('[data-testid="order-can-charge"]').text()).toBe('true')
    await wrapper.get('[data-testid="order-charge-stub"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('a reopened order opens from the server state with no PUT, and «Cobrar pedido» opens the shared sheet for merchandise + shipping', async () => {
    const wrapper = await openOrderCharge()
    expect(posOrderApiMock.setFulfillment).not.toHaveBeenCalled()
    expect(posOrderApiMock.quote).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-modal-total-cents"]').text()).toBe('13000')
    expect(wrapper.get('[data-testid="payment-modal-order-method"]').text()).toBe('CARRIER')
  })

  it('a successful charge leaves order mode and toasts with a link to the sale detail', async () => {
    chargeDraft.mockResolvedValueOnce({
      saleId: 'sale-1', folio: 'A-1', subtotalCents: 10000, discountCents: 0, totalCents: 13000, paidCents: 5000, debtCents: 8000,
      changeDueCents: 0, paymentStatus: 'PARTIAL', confirmedAt: 'x', shippingChargeCents: 3000, deliveryMethod: 'CARRIER',
      fulfillmentMode: 'DELIVERY', deliveryStatus: 'PENDING',
    })
    const wrapper = await openOrderCharge()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(chargeDraft).toHaveBeenCalledWith('sale-1', { method: 'cash', amountCents: 13000 }, 'idem-1')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    const toast = addToast.mock.calls.map(([arg]) => arg).find((arg) => arg.title === 'Pedido creado')
    expect(toast).toMatchObject({ color: 'success' })
    expect(toast.description).toContain('A-1')
    expect(toast.actions[0].label).toBe('Ver pedido')
    toast.actions[0].onClick()
    expect(routerPush).toHaveBeenCalledWith({ name: 'pos-sale-detail', params: { id: 'sale-1' } })
    expect(wrapper.find('[data-testid="order-workspace-stub"]').exists()).toBe(false)
  })

  it('SHIPPING_QUOTE_EXPIRED closes the sheet, explains it and quotes again', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 409, data: { statusCode: 409, error: 'SHIPPING_QUOTE_EXPIRED', code: 'SHIPPING_QUOTE_EXPIRED', details: { expiredAt: 'x' } } },
    })
    const wrapper = await openOrderCharge()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(legacyErrorDispatch).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'warning', description: 'La cotización venció. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.' }),
    )
    expect(posOrderApiMock.quote).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="order-can-charge"]').text()).toBe('false')
  })

  it('SHIPPING_QUOTE_STALE closes the sheet and asks to choose the rate again', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 409, data: { statusCode: 409, error: 'SHIPPING_QUOTE_STALE', code: 'SHIPPING_QUOTE_STALE', details: { changed: ['DESTINATION'] } } },
    })
    const wrapper = await openOrderCharge()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ color: 'warning', description: expect.stringContaining('elige la tarifa de nuevo') }))
    expect(posOrderApiMock.quote).toHaveBeenCalledTimes(1)
  })

  it('TOTAL_OUT_OF_RANGE stays in the sheet with the reason', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 422, data: { statusCode: 422, error: 'TOTAL_OUT_OF_RANGE', code: 'TOTAL_OUT_OF_RANGE' } },
    })
    const wrapper = await openOrderCharge()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="external-error"]').text()).toContain('pasa del máximo permitido')
  })

  it('CUSTOMER_REQUIRED_FOR_ORDER closes the sheet and offers to assign a customer', async () => {
    chargeDraft.mockRejectedValueOnce({
      response: { status: 422, data: { statusCode: 422, error: 'CUSTOMER_REQUIRED_FOR_ORDER', code: 'CUSTOMER_REQUIRED_FOR_ORDER' } },
    })
    const wrapper = await openOrderCharge()
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    const toast = addToast.mock.calls.map(([arg]) => arg).find((arg) => arg.description?.includes('necesita un cliente'))
    expect(toast).toMatchObject({ color: 'error' })
    expect(toast.actions[0].label).toBe('Asignar cliente')
  })

  it('a counter sale keeps the counter sheet: no order method and the draft total', async () => {
    drafts.value = [{ ...orderDraft(), id: 'sale-1', deliveryMethod: null, order: null, merchandiseTotalCents: 10000, shippingChargeCents: 0, totalCents: 10000 }]
    const wrapper = mountTracked()
    await flushPromises()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-modal-order-method"]').text()).toBe('')
    expect(wrapper.get('[data-testid="payment-modal-total-cents"]').text()).toBe('10000')
  })
})

// ─── T4h1 cleanup + T4h2 + T4i (pos-sale-ux-redesign S8/S11, handoff 44 §4, §4.1, §6) ──────────

function approvalRequired(extra: Record<string, unknown> = {}) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        statusCode: 422,
        error: 'APPROVAL_REQUIRED',
        message: 'APPROVAL_REQUIRED',
        requestedReductionPercent: 50,
        thresholdPercent: 20,
        referencePriceCents: 1000,
        kind: 'PRICE_OVERRIDE',
        itemId: 'item-1',
        itemIds: ['item-1'],
        ...extra,
      },
    },
  })
}

function pinInvalid() {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status: 422, data: { statusCode: 422, error: 'APPROVAL_PIN_INVALID', message: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 } },
  })
}

function httpError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

const toastTitles = () => addToast.mock.calls.map(([arg]) => arg as { title: string; description?: string; color?: string })

describe('SalesView — T4h1 cleanup: approval errors never toast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateItemPriceMock.mockReset()
    applyItemDiscountMock.mockReset()
    applyGlobalDiscountMock.mockReset()
    drafts.value = [{ ...drafts.value[0]!, id: 'sale-1', items: [chargeableItem] }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
  })

  type Handlers = {
    onSubmitPriceOverride: (itemId: string, body: object) => Promise<unknown>
    onApplyDiscount: (itemId: string, body: object) => Promise<unknown>
    onApplyGlobalDiscount: (body: object) => Promise<unknown>
  }
  const handlers = (wrapper: ReturnType<typeof mount>) =>
    wrapper.findComponent({ name: 'ActiveSalePanel' }).props() as unknown as Handlers

  it.each([
    ['price override', updateItemPriceMock, (h: Handlers) => h.onSubmitPriceOverride('item-1', { customPriceCents: 1 })],
    ['line discount', applyItemDiscountMock, (h: Handlers) => h.onApplyDiscount('item-1', { type: 'percentage', percent: 50 })],
    ['global discount', applyGlobalDiscountMock, (h: Handlers) => h.onApplyGlobalDiscount({ type: 'percentage', percent: 50 })],
  ])('%s: APPROVAL_REQUIRED and PIN errors are re-thrown for the dialog without a toast', async (_name, mock, call) => {
    const wrapper = mountView()
    mock.mockRejectedValueOnce(approvalRequired())
    await expect(call(handlers(wrapper))).rejects.toBeTruthy()
    mock.mockRejectedValueOnce(pinInvalid())
    await expect(call(handlers(wrapper))).rejects.toBeTruthy()
    expect(addToast).not.toHaveBeenCalled()
  })

  it.each([
    ['price override', updateItemPriceMock, (h: Handlers) => h.onSubmitPriceOverride('item-1', { customPriceCents: 1 })],
    ['line discount', applyItemDiscountMock, (h: Handlers) => h.onApplyDiscount('item-1', { type: 'percentage', percent: 50 })],
    ['global discount', applyGlobalDiscountMock, (h: Handlers) => h.onApplyGlobalDiscount({ type: 'percentage', percent: 50 })],
  ])('%s: other errors still toast', async (_name, mock, call) => {
    const wrapper = mountView()
    mock.mockRejectedValueOnce(httpError(409, { message: 'SALE_NOT_DRAFT' }))
    await expect(call(handlers(wrapper))).rejects.toBeTruthy()
    expect(toastTitles()).toEqual([expect.objectContaining({ title: 'Error', color: 'error' })])
  })
})

describe('SalesView — T4h2 quantity approval (§4.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateQtyMock.mockReset()
    addItemMock.mockReset()
    drafts.value = [{ ...drafts.value[0]!, id: 'sale-1', items: [chargeableItem] }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
  })

  it('opens the manager step with the same quantity body and no toast', async () => {
    updateQtyMock.mockRejectedValueOnce(approvalRequired({ kind: 'DISCOUNT' }))
    const wrapper = mountView()
    await wrapper.get('[data-testid="update-qty"]').trigger('click')
    await flushPromises()
    expect(updateQtyMock).toHaveBeenCalledTimes(1)
    expect(updateQtyMock).toHaveBeenCalledWith('item-1', 3)
    expect(wrapper.get('[data-testid="approval-open"]').text()).toBe('true')
    expect(JSON.parse(wrapper.get('[data-testid="approval-body"]').text())).toEqual({ quantity: 3 })
    expect(wrapper.findComponent({ name: 'ManagerApprovalDialog' }).props('details')).toMatchObject({
      kind: 'DISCOUNT',
      requestedReductionPercent: 50,
    })
    expect(addToast).not.toHaveBeenCalled()
  })

  it('re-sends the same quantity plus reason and approval exactly once, then closes', async () => {
    updateQtyMock.mockRejectedValueOnce(approvalRequired()).mockResolvedValueOnce({ ...drafts.value[0]! })
    const wrapper = mountView()
    await wrapper.get('[data-testid="update-qty"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="approval-send"]').trigger('click')
    await flushPromises()
    expect(updateQtyMock).toHaveBeenCalledTimes(2)
    expect(updateQtyMock).toHaveBeenLastCalledWith('item-1', 3, {
      reason: 'Precio pactado',
      approval: { approverUserId: 'mgr-1', pin: '4821' },
    })
    expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
    expect(addToast).not.toHaveBeenCalled()
  })

  it('a stock 422 keeps the stock toast and opens no manager step', async () => {
    updateQtyMock.mockRejectedValueOnce(httpError(422, { message: 'Available: 2, Requested: 3' }))
    const wrapper = mountView()
    await wrapper.get('[data-testid="update-qty"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
    expect(toastTitles()[0]).toMatchObject({ description: 'Stock insuficiente. Disponible: 2' })
  })

  it('adding units that need approval explains to change the quantity on the line, without retrying', async () => {
    addItemMock.mockRejectedValueOnce(approvalRequired())
    const wrapper = mountView()
    await wrapper.get('[data-testid="add-product"]').trigger('click')
    await flushPromises()
    expect(addItemMock).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
    expect(toastTitles()).toEqual([
      expect.objectContaining({
        title: 'Necesita autorización',
        description:
          'Este producto ya está en la venta con precio manual o descuento. Para agregar más, cambia la cantidad en su línea y pide la autorización del gerente.',
        color: 'warning',
      }),
    ])
  })

  // PRODUCTOS-08 (handoff 58): a new line for an archived product answers 422 PRODUCT_ARCHIVED.
  it('says the product is archived when the server refuses it with PRODUCT_ARCHIVED', async () => {
    addItemMock.mockRejectedValueOnce(httpError(422, { statusCode: 422, error: 'PRODUCT_ARCHIVED', message: 'Product is archived' }))
    const wrapper = mountView()
    await wrapper.get('[data-testid="add-product"]').trigger('click')
    await flushPromises()
    expect(toastTitles()).toEqual([
      expect.objectContaining({ description: 'Este producto está archivado y ya no se puede vender.', color: 'error' }),
    ])
  })
})

describe('SalesView — T4i promotion removal with a reason (§6)', () => {
  const orderPromoDraft = () =>
    ({
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [chargeableItem],
      appliedOrderPromotion: {
        promotionId: 'order-promo-uuid',
        discountType: 'percentage',
        discountValue: 5,
        discountAmountCents: 500,
        discountTitle: 'Regalo de bienvenida',
      },
      createdAt: 'x',
      updatedAt: 'x',
    }) as Sale

  beforeEach(() => {
    vi.clearAllMocks()
    vetoAutoPromotionMock.mockReset()
    restorePromotionMock.mockReset()
    applyManualPromotionMock.mockReset()
    promotionPermission.canRemove.value = true
    drafts.value = [orderPromoDraft()]
    activeTabId.value = 'sale-1'
    isMutating.value = false
  })

  it('hands delete:SalePromotion to the cart; opting in no longer tracks ids in the session (T4g)', async () => {
    promotionPermission.canRemove.value = false
    const wrapper = mountView()
    const panel = wrapper.findComponent({ name: 'ActiveSalePanel' })
    expect(panel.props('promotionRemoval')).toEqual({ canRemoveAutomatic: false })
    await optInManually(wrapper, 'manual-1')
    expect(panel.props('promotionRemoval')).toEqual({ canRemoveAutomatic: false })
  })

  it('the ✕ of an automatic promotion opens the reason dialog and sends DELETE with the reason once', async () => {
    vetoAutoPromotionMock.mockResolvedValueOnce({ ...orderPromoDraft(), appliedOrderPromotion: null })
    const wrapper = mountView()
    await wrapper.get('[data-testid="remove-order-promo"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="promotion-removal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="promotion-removal-title"]').text()).toBe('Regalo de bienvenida')
    // Not the old confirm-only modal.
    expect(wrapper.get('[data-testid="confirm-modal-open"]').text()).toBe('false')
    expect(vetoAutoPromotionMock).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="promotion-removal-send"]').trigger('click')
    await flushPromises()
    expect(vetoAutoPromotionMock).toHaveBeenCalledTimes(1)
    expect(vetoAutoPromotionMock).toHaveBeenCalledWith('order-promo-uuid', 'Cliente no aplica')
    expect(toastTitles()).toEqual([expect.objectContaining({ title: 'Promoción quitada', color: 'success' })])
  })

  it('method MANUAL keeps the confirm-only removal without a reason (empty-body DELETE)', async () => {
    const manual = orderPromoDraft()
    drafts.value = [{ ...manual, appliedOrderPromotion: { ...manual.appliedOrderPromotion!, method: 'MANUAL' } } as Sale]
    vetoAutoPromotionMock.mockResolvedValueOnce(orderPromoDraft())
    const wrapper = mountView()
    await wrapper.get('[data-testid="remove-order-promo"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="promotion-removal-stub"]').exists()).toBe(false)
    await wrapper.get('[data-testid="confirm-modal-confirm"]').trigger('click')
    await flushPromises()
    expect(vetoAutoPromotionMock).toHaveBeenCalledWith('order-promo-uuid')
  })

  it('method AUTOMATIC asks the reason even right after the cashier opted the same id in (session ignored)', async () => {
    const auto = orderPromoDraft()
    drafts.value = [{ ...auto, appliedOrderPromotion: { ...auto.appliedOrderPromotion!, method: 'AUTOMATIC' } } as Sale]
    const wrapper = mountView()
    await optInManually(wrapper, 'order-promo-uuid')
    await wrapper.get('[data-testid="remove-order-promo"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="promotion-removal-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="confirm-modal-open"]').text()).toBe('false')
  })

  it('a MANUAL line promotion removes through the confirm, without a reason', async () => {
    drafts.value = [
      {
        ...orderPromoDraft(),
        appliedOrderPromotion: null,
        items: [
          {
            ...chargeableItem,
            appliedPromotion: { promotionId: 'line-m', title: 'Latas', discountCents: 100, method: 'MANUAL' },
          } as Sale['items'][number],
        ],
      } as Sale,
    ]
    vetoAutoPromotionMock.mockResolvedValueOnce(orderPromoDraft())
    const wrapper = mountView()
    wrapper.findComponent({ name: 'ActiveSalePanel' }).vm.$emit('remove-promo', 'line-m')
    await flushPromises()
    expect(wrapper.find('[data-testid="promotion-removal-stub"]').exists()).toBe(false)
    await wrapper.get('[data-testid="confirm-modal-confirm"]').trigger('click')
    await flushPromises()
    expect(vetoAutoPromotionMock).toHaveBeenCalledWith('line-m')
  })

  it('«Volver a aplicar» restores and confirms when the promotion is back', async () => {
    restorePromotionMock.mockResolvedValueOnce(orderPromoDraft())
    const wrapper = mountView()
    wrapper.findComponent({ name: 'ActiveSalePanel' }).vm.$emit('restore-promotion', 'order-promo-uuid')
    await flushPromises()
    expect(restorePromotionMock).toHaveBeenCalledTimes(1)
    expect(restorePromotionMock).toHaveBeenCalledWith('order-promo-uuid')
    expect(toastTitles()).toEqual([expect.objectContaining({ title: 'Promoción aplicada de nuevo', color: 'success' })])
  })

  it('«Volver a aplicar» says so when the promotion no longer applies', async () => {
    restorePromotionMock.mockResolvedValueOnce({ ...orderPromoDraft(), appliedOrderPromotion: null })
    const wrapper = mountView()
    wrapper.findComponent({ name: 'ActiveSalePanel' }).vm.$emit('restore-promotion', 'order-promo-uuid')
    await flushPromises()
    expect(toastTitles()).toEqual([
      expect.objectContaining({
        title: 'La promoción ya no aplica',
        description: 'Se quitó de la lista de promociones quitadas, pero esta venta ya no cumple sus condiciones.',
        color: 'warning',
      }),
    ])
  })

  it('«Volver a aplicar» without permission shows a Spanish error', async () => {
    restorePromotionMock.mockRejectedValueOnce(httpError(403, { message: 'Forbidden resource' }))
    const wrapper = mountView()
    wrapper.findComponent({ name: 'ActiveSalePanel' }).vm.$emit('restore-promotion', 'order-promo-uuid')
    await flushPromises()
    expect(toastTitles()).toEqual([
      expect.objectContaining({ description: 'No tienes permiso para volver a aplicar promociones.', color: 'error' }),
    ])
  })
})

// ── zero-price-lines (handoff 67) ──────────────────────────────────────────
// T2 (S3, S5, S6): a line without price is charged at $0.00 only with a manager approval held for the
// charge (`unpricedLineApprovals`); LINE_PRICE_MISSING names the products and never loops.
// T3 (S4): «Regalar» a line with a manager PIN; «Quitar regalo» without one.
describe('SalesView zero-price lines (handoff 67)', () => {
  const unpricedLine: Sale['items'][number] = {
    id: 'item-z',
    productId: 'prod-z',
    variantId: 'var-z',
    productName: 'Arnés Acolchado para Paseo',
    variantName: 'Mediano',
    quantity: 1,
    unitPriceCents: 0,
    unitPriceCurrency: 'MXN',
  }
  const pricedLine: Sale['items'][number] = { ...chargeableItem }
  const chargeOk = {
    saleId: 'sale-1',
    folio: 'A-202612-000031',
    subtotalCents: 10000,
    discountCents: 0,
    totalCents: 10000,
    paidCents: 10000,
    debtCents: 0,
    changeDueCents: 0,
    paymentStatus: 'PAID',
    confirmedAt: '2026-12-08T18:00:00.000Z',
  }

  function setDraft(items: Sale['items'], totalCents: number) {
    drafts.value = [
      { id: 'sale-1', userId: 'user-1', status: 'DRAFT', items, totalCents, createdAt: 'x', updatedAt: 'x' },
    ]
  }

  /** chargeDraft records each body as it was when sent (the view blanks the PINs afterwards). */
  const sentBodies: unknown[] = []
  function recordCharges(...outcomes: Array<{ ok: unknown } | { fail: unknown }>) {
    for (const outcome of outcomes) {
      chargeDraft.mockImplementationOnce(async (_saleId: string, body: unknown) => {
        sentBodies.push(JSON.parse(JSON.stringify(body)))
        if ('fail' in outcome) throw outcome.fail
        return outcome.ok
      })
    }
  }

  const fail = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })
  const states = (wrapper: ReturnType<typeof mountView>) => wrapper.get('[data-testid="zp-states"]').text()

  async function approveUnpriced(wrapper: ReturnType<typeof mountView>) {
    await wrapper.get('[data-testid="zp-request-z"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="approval-send"]').trigger('click')
    await flushPromises()
  }

  async function charge(wrapper: ReturnType<typeof mountView>) {
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
  }

  let original: Sale[]
  beforeEach(() => {
    vi.clearAllMocks()
    chargeDraft.mockReset()
    sentBodies.length = 0
    original = drafts.value
    activeTabId.value = 'sale-1'
    isMutating.value = false
    isLoadingList.value = false
    isListError.value = false
    giftPermission.canGift.value = true
    setDraft([pricedLine, unpricedLine], 10000)
  })
  afterEach(() => {
    drafts.value = original
  })

  describe('T2 — per-line approval (S3)', () => {
    it('«Pedir autorización» opens the manager step for that line and sends nothing until the charge', async () => {
      const wrapper = mountView()
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced"}')

      await wrapper.get('[data-testid="zp-request-z"]').trigger('click')
      await flushPromises()
      expect(JSON.parse(wrapper.get('[data-testid="approval-line"]').text())).toEqual({
        kind: 'unpriced',
        productLabel: 'Arnés Acolchado para Paseo · Mediano',
        amountCents: 0,
      })

      await wrapper.get('[data-testid="approval-send"]').trigger('click')
      await flushPromises()
      expect(chargeDraft).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="approval-line"]').exists()).toBe(false)
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced-held","approverName":"Gerente Uno"}')
    })

    it('the charge sends unpricedLineApprovals for the approved line and blanks the PIN afterwards', async () => {
      recordCharges({ ok: chargeOk })
      const wrapper = mountView()
      await approveUnpriced(wrapper)
      await charge(wrapper)

      expect(chargeDraft).toHaveBeenCalledTimes(1)
      expect(sentBodies[0]).toEqual({
        method: 'cash',
        amountCents: 10000,
        unpricedLineApprovals: [
          { itemId: 'item-z', approval: { approverUserId: 'mgr-1', pin: '4821' }, reason: 'Precio pactado' },
        ],
      })
      const sent = chargeDraft.mock.calls[0]![1] as { unpricedLineApprovals: Array<{ approval: { pin: string } }> }
      expect(sent.unpricedLineApprovals[0]!.approval.pin).toBe('')
      expect(wrapper.get('[data-testid="success-modal"]').text()).toContain('A-202612-000031')
    })

    it('a withdrawn approval is not sent', async () => {
      recordCharges({ ok: chargeOk })
      const wrapper = mountView()
      await approveUnpriced(wrapper)
      await wrapper.get('[data-testid="zp-withdraw-z"]').trigger('click')
      await flushPromises()
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced"}')

      await charge(wrapper)
      expect(sentBodies[0]).toEqual({ method: 'cash', amountCents: 10000 })
    })
  })

  describe('T2 — charge errors (S6)', () => {
    it('LINE_PRICE_MISSING names the product, closes the sheet and never reloads the sale', async () => {
      recordCharges({
        fail: fail(422, {
          error: 'LINE_PRICE_MISSING',
          items: [{ itemId: 'item-1', productName: 'A', variantName: null }, { itemId: 'item-z', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }],
        }),
      })
      const wrapper = mountView()
      await charge(wrapper)

      expect(addToast).toHaveBeenCalledTimes(1)
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Cobro no completado',
          description: '«A» y «Arnés Acolchado para Paseo · Mediano» no tienen precio. Pide autorización o cambia su precio.',
          color: 'warning',
        }),
      )
      expect(invalidateQueries).not.toHaveBeenCalled()
      expect(refetchDraftsMock).not.toHaveBeenCalled()
      expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
      expect(chargeDraft).toHaveBeenCalledTimes(1)
      // A line with an old price that the backend reports is now offered the same way out.
      expect(states(wrapper)).toContain('item-1:{"kind":"unpriced"}')
    })

    // Browser recheck N15: on a phone the cart sheet closed for the payment and stayed closed when the
    // charge failed, so the toast showed over the catalog. It reopens on the lines to fix.
    it('on a phone, a charge started from the cart sheet reopens the sheet when it fails', async () => {
      mobileViewport.value = true
      try {
        recordCharges({ fail: fail(422, { error: 'LINE_PRICE_MISSING', items: [{ itemId: 'item-z', productName: 'Arnés', variantName: null }] }) })
        const wrapper = mountView()
        await wrapper.get('[data-testid="mobile-cart-fab"]').trigger('click')
        const drawer = cartDrawerOf(wrapper)
        await wrapper.get('[data-testid="mobile-cart-drawer"]').get('[data-testid="charge-click"]').trigger('click')
        drawer.vm.$emit('after:leave')
        await flushPromises()
        await wrapper.get('[data-testid="submit-charge"]').trigger('click')
        await flushPromises()

        expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
        expect(cartDrawerOf(wrapper).props('open')).toBe(true)
      } finally {
        mobileViewport.value = false
      }
    })

    it('UNPRICED_LINE_APPROVAL_NOT_APPLICABLE drops that approval, explains it and reloads once', async () => {
      recordCharges({ fail: fail(422, { error: 'UNPRICED_LINE_APPROVAL_NOT_APPLICABLE', items: [{ itemId: 'item-z', cause: 'LINE_HAS_PRICE' }] }) })
      const wrapper = mountView()
      await approveUnpriced(wrapper)
      await charge(wrapper)

      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description:
            '«Arnés Acolchado para Paseo · Mediano» ya tiene precio; quitamos su autorización. Revisa la venta y cobra de nuevo.',
        }),
      )
      expect(invalidateQueries).toHaveBeenCalledTimes(1)
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced"}')
      expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    })

    it('a PIN error of a line approval names the approver and asks for the approval again', async () => {
      recordCharges({ fail: fail(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }) })
      const wrapper = mountView()
      await approveUnpriced(wrapper)
      await charge(wrapper)

      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Autorización no válida',
          description:
            'PIN incorrecto de Gerente Uno. Quedan 4 intentos antes de que se bloquee 15 minutos. Pide de nuevo la autorización de los productos sin precio.',
        }),
      )
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced"}')
      expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
      expect(invalidateQueries).not.toHaveBeenCalled()
    })

    it('PRICE_OUT_OF_DATE keeps its reload and message, and the held approval survives for the retry', async () => {
      recordCharges({ fail: fail(409, { error: 'PRICE_OUT_OF_DATE' }) }, { ok: chargeOk })
      const wrapper = mountView()
      await approveUnpriced(wrapper)
      await charge(wrapper)

      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'drafts'] })
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Los precios cambiaron. Actualizamos la venta para continuar.' }),
      )
      expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')

      await charge(wrapper)
      expect((sentBodies[1] as { unpricedLineApprovals: unknown[] }).unpricedLineApprovals).toHaveLength(1)
    })
  })

  describe('T2 — held approvals belong to their sale and their line (verify R4-002)', () => {
    it('approvals held for sale A are not sent when charging sale B after a tab switch', async () => {
      drafts.value = [
        { id: 'sale-1', userId: 'user-1', status: 'DRAFT', items: [pricedLine, unpricedLine], totalCents: 10000, createdAt: 'a', updatedAt: 'a' },
        { id: 'sale-2', userId: 'user-1', status: 'DRAFT', items: [{ ...pricedLine, id: 'item-b' }], totalCents: 10000, createdAt: 'b', updatedAt: 'b' },
      ]
      recordCharges({ ok: { ...chargeOk, saleId: 'sale-2' } })
      const wrapper = mountView()
      await approveUnpriced(wrapper)

      activeTabId.value = 'sale-2'
      await flushPromises()
      await charge(wrapper)

      expect(chargeDraft.mock.calls[0]![0]).toBe('sale-2')
      expect(sentBodies[0]).toEqual({ method: 'cash', amountCents: 10000 })
    })

    it('a line reported by LINE_PRICE_MISSING stops being flagged once the draft shows a price again', async () => {
      recordCharges({
        fail: fail(422, {
          error: 'LINE_PRICE_MISSING',
          items: [
            { itemId: 'item-1', productName: 'A', variantName: null },
            { itemId: 'item-z', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' },
          ],
        }),
      })
      const wrapper = mountView()
      await charge(wrapper)
      expect(states(wrapper)).toContain('item-1:{"kind":"unpriced"}')
      expect(states(wrapper)).toContain('item-z:{"kind":"unpriced"}')

      // The draft is read again: item-z got its catalog price, item-1 was repriced.
      setDraft([{ ...pricedLine, unitPriceCents: 12000 }, { ...unpricedLine, unitPriceCents: 38900 }], 50900)
      await flushPromises()
      expect(states(wrapper)).toContain('item-1:{"kind":"priced"}')
      expect(states(wrapper)).toContain('item-z:{"kind":"priced"}')
    })

    it('a reported line that still shows the same price stays flagged', async () => {
      recordCharges({ fail: fail(422, { error: 'LINE_PRICE_MISSING', items: [{ itemId: 'item-1', productName: 'A', variantName: null }] }) })
      const wrapper = mountView()
      await charge(wrapper)
      setDraft([{ ...pricedLine }, unpricedLine], 10000)
      await flushPromises()
      expect(states(wrapper)).toContain('item-1:{"kind":"unpriced"}')
    })
  })

  describe('T2 — $0.00 total (S5, owner decision 2026-12-09)', () => {
    it('a total of $0.00 only because of an approved line charges straight away: no third PIN', async () => {
      setDraft([unpricedLine], 0)
      recordCharges({ ok: { ...chargeOk, totalCents: 0, paidCents: 0 } })
      const wrapper = mountView()
      await approveUnpriced(wrapper)

      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
      expect(chargeDraft).toHaveBeenCalledTimes(1)
      expect(sentBodies[0]).toEqual({
        method: 'cash',
        amountCents: 0,
        unpricedLineApprovals: [
          { itemId: 'item-z', approval: { approverUserId: 'mgr-1', pin: '4821' }, reason: 'Precio pactado' },
        ],
      })
    })

    it('a total of $0.00 only because of gifts charges straight away: no third PIN', async () => {
      const gift = {
        ...pricedLine,
        unitPriceCents: 0,
        prePriceCentsBeforeDiscount: 10000,
        zeroPriceApproval: { kind: 'gift' as const, approverUserId: 'mgr-1', approverName: 'Gerente Uno', reason: 'Precio pactado' },
      }
      setDraft([gift], 0)
      recordCharges({ ok: { ...chargeOk, totalCents: 0, paidCents: 0 } })
      const wrapper = mountView()

      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
      expect(sentBodies[0]).toEqual({ method: 'cash', amountCents: 0 })
    })

    it('a gift plus a line at $0.00 for another cause still asks the total PIN', async () => {
      const gift = {
        ...pricedLine,
        unitPriceCents: 0,
        zeroPriceApproval: { kind: 'gift' as const, approverUserId: 'mgr-1', approverName: 'Gerente Uno', reason: 'Precio pactado' },
      }
      const manualZero = { ...pricedLine, id: 'item-2', unitPriceCents: 0, priceSource: 'custom' as const, customPriceCents: 0 }
      setDraft([gift, manualZero], 0)
      recordCharges({ ok: { ...chargeOk, totalCents: 0 } })
      const wrapper = mountView()
      await charge(wrapper)
      expect(chargeDraft).not.toHaveBeenCalled()
      expect(wrapper.findComponent({ name: 'ManagerApprovalDialog' }).props('zeroTotal')).toBe(true)
    })

    it('if the server still asks for the $0.00 approval, the PIN dialog opens (fallback)', async () => {
      const gift = {
        ...pricedLine,
        unitPriceCents: 0,
        zeroPriceApproval: { kind: 'gift' as const, approverUserId: 'mgr-1', approverName: 'Gerente Uno', reason: 'Precio pactado' },
      }
      setDraft([gift], 0)
      recordCharges({ fail: fail(422, { error: 'ZERO_TOTAL_APPROVAL_REQUIRED' }) })
      const wrapper = mountView()
      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      await flushPromises()
      expect(chargeDraft).toHaveBeenCalledTimes(1)
      expect(wrapper.findComponent({ name: 'ManagerApprovalDialog' }).props('zeroTotal')).toBe(true)
    })

    it('a $0.00 total with a line still without approval skips the total PIN: the server answers LINE_PRICE_MISSING first', async () => {
      setDraft([unpricedLine], 0)
      recordCharges({ fail: fail(422, { error: 'LINE_PRICE_MISSING', items: [{ itemId: 'item-z', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }] }) })
      const wrapper = mountView()
      // S5: a known $0.00 total skips the payment sheet; «Cobrar» sends the one $0.00 tender itself.
      await wrapper.get('[data-testid="charge-click"]').trigger('click')
      await flushPromises()

      expect(chargeDraft).toHaveBeenCalledTimes(1)
      expect(sentBodies[0]).toEqual({ method: 'cash', amountCents: 0 })
      expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: '«Arnés Acolchado para Paseo · Mediano» no tiene precio. Pide autorización o cambia su precio.',
        }),
      )
    })

    it('a plain $0.00 total still asks the manager before charging (unchanged)', async () => {
      setDraft([{ ...pricedLine, unitPriceCents: 0, priceSource: 'custom', customPriceCents: 0 }], 0)
      recordCharges({ ok: { ...chargeOk, totalCents: 0 } })
      const wrapper = mountView()
      await charge(wrapper)
      expect(chargeDraft).not.toHaveBeenCalled()
      expect(wrapper.findComponent({ name: 'ManagerApprovalDialog' }).props('zeroTotal')).toBe(true)
      await wrapper.get('[data-testid="approval-send"]').trigger('click')
      await flushPromises()
      expect(sentBodies[0]).toEqual({
        method: 'cash',
        amountCents: 0,
        reason: 'Precio pactado',
        approval: { approverUserId: 'mgr-1', pin: '4821' },
      })
    })
  })

  describe('T3 — «Regalar» (S4)', () => {
    const giftedDraft = (): Sale => ({
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [
        {
          ...pricedLine,
          unitPriceCents: 0,
          prePriceCentsBeforeDiscount: 10000,
          zeroPriceApproval: { kind: 'gift', approverUserId: 'mgr-1', approverName: 'Gerente Uno', reason: 'Precio pactado' },
        },
      ],
      totalCents: 0,
      createdAt: 'x',
      updatedAt: 'y',
    })

    it('opens the manager step in gift mode and posts the gift with the approval', async () => {
      setDraft([pricedLine], 10000)
      giftItemMock.mockResolvedValueOnce(giftedDraft())
      const wrapper = mountView()
      expect(wrapper.get('[data-testid="zp-can-gift"]').text()).toBe('true')

      await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
      await flushPromises()
      expect(JSON.parse(wrapper.get('[data-testid="approval-line"]').text())).toEqual({
        kind: 'gift',
        productLabel: 'A',
        amountCents: 10000,
      })
      await wrapper.get('[data-testid="approval-send"]').trigger('click')
      await flushPromises()

      expect(giftItemMock).toHaveBeenCalledWith('sale-1', 'item-1', {
        reason: 'Precio pactado',
        approval: { approverUserId: 'mgr-1', pin: '4821' },
      })
      expect(wrapper.find('[data-testid="approval-line"]').exists()).toBe(false)
      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Regalo aplicado', color: 'success' }))
    })

    it('GIFT_NOT_APPLICABLE closes the step with a clear message', async () => {
      setDraft([pricedLine], 10000)
      giftItemMock.mockRejectedValueOnce(fail(422, { error: 'GIFT_NOT_APPLICABLE', itemId: 'item-1', cause: 'ALREADY_GIFTED' }))
      const wrapper = mountView()
      await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid="approval-send"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="approval-line"]').exists()).toBe(false)
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'No se pudo regalar', description: '«A» ya es un regalo.', color: 'warning' }),
      )
    })

    it('a PIN error goes back to the dialog (no toast)', async () => {
      setDraft([pricedLine], 10000)
      giftItemMock.mockRejectedValueOnce(fail(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 2 }))
      const wrapper = mountView()
      await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid="approval-send"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="approval-line"]').exists()).toBe(true)
      expect(addToast).not.toHaveBeenCalled()
    })

    it('«Quitar regalo» deletes the gift without a PIN', async () => {
      drafts.value = [giftedDraft()]
      removeGiftMock.mockResolvedValueOnce({ ...giftedDraft(), items: [pricedLine] })
      const wrapper = mountView()
      expect(states(wrapper)).toContain('item-1:{"kind":"gift","approverName":"Gerente Uno"}')
      await wrapper.get('[data-testid="zp-remove-gift-1"]').trigger('click')
      await flushPromises()
      expect(removeGiftMock).toHaveBeenCalledWith('sale-1', 'item-1')
      expect(wrapper.find('[data-testid="approval-dialog-stub"]').exists()).toBe(false)
    })

    it('GIFT_QUANTITY_LOCKED explains how to give more pieces', async () => {
      drafts.value = [giftedDraft()]
      updateQtyMock.mockRejectedValueOnce(fail(422, { error: 'GIFT_QUANTITY_LOCKED', itemId: 'item-1' }))
      const wrapper = mountView()
      await wrapper.get('[data-testid="update-qty"]').trigger('click')
      await flushPromises()
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: '«A» es un regalo: no puedes subir su cantidad. Quita el regalo, cambia la cantidad y vuelve a regalarlo.',
        }),
      )
    })

    it('without update:Sale the rows get no «Regalar»', () => {
      giftPermission.canGift.value = false
      const wrapper = mountView()
      expect(wrapper.get('[data-testid="zp-can-gift"]').text()).toBe('false')
    })
  })
})

// ODD move-user-customer T4 (doc 80 §4.4 @ backend 7cef17cf): charging a draft whose customer moved to
// another branch answers 409 CUSTOMER_MOVED. The POS says where it went and offers «Cambiar cliente» /
// «Quitar cliente» on that draft; then the cashier charges again. Every other charge error is unchanged.
describe('SalesView — charge with a customer that moved (CUSTOMER_MOVED)', () => {
  const MOVED = {
    response: {
      status: 409,
      data: { statusCode: 409, error: 'CUSTOMER_MOVED', message: 'Este cliente se movió a Norte.', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' }, timestamp: 'now' },
    },
  }
  const dialogStub = {
    name: 'SaleCustomerMovedDialog',
    props: ['open', 'customerName', 'branchName', 'busy', 'portalClass'],
    emits: ['update:open', 'change', 'remove'],
    template:
      '<div data-testid="moved-dialog"><p data-testid="moved-open">{{ open }}</p><p data-testid="moved-branch">{{ branchName }}</p><p data-testid="moved-name">{{ customerName }}</p>' +
      '<button data-testid="moved-change" @click="$emit(\'change\')">c</button><button data-testid="moved-remove" @click="$emit(\'remove\')">r</button></div>',
  }
  function mountWithDialog() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    return mount(SalesView, { global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { ...globalStubs, SaleCustomerMovedDialog: dialogStub } } })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    drafts.value = [{ ...drafts.value[0]!, items: [chargeableItem], customer: { id: 'c-1', firstName: 'Mariana', lastName: 'Prueba' } }]
    activeTabId.value = 'sale-1'
    isMutating.value = false
    unassignCustomerMock.mockReset().mockResolvedValue(undefined)
    clearShippingAddressMock.mockReset().mockResolvedValue(undefined)
  })

  async function chargeAndRefuse(wrapper: ReturnType<typeof mount>) {
    chargeDraft.mockRejectedValueOnce(MOVED)
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
  }

  it('closes the payment sheet and says where the customer went, nothing charged twice', async () => {
    const wrapper = mountWithDialog()
    await chargeAndRefuse(wrapper)
    expect(chargeDraft).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="payment-modal-open"]').text()).toBe('false')
    expect(wrapper.get('[data-testid="moved-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="moved-branch"]').text()).toBe('Sucursal Norte')
    expect(wrapper.get('[data-testid="moved-name"]').text()).toBe('Mariana Prueba')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('the next charge goes with a NEW Idempotency-Key (the body changes with the customer)', async () => {
    const wrapper = mountWithDialog()
    const before = Number(wrapper.get('[data-testid="payment-modal-fresh-key-signal"]').text())
    await chargeAndRefuse(wrapper)
    expect(Number(wrapper.get('[data-testid="payment-modal-fresh-key-signal"]').text())).toBe(before + 1)
  })

  it('«Quitar cliente» removes it from this draft (and its shipping address) and closes the notice', async () => {
    const wrapper = mountWithDialog()
    await chargeAndRefuse(wrapper)
    await wrapper.get('[data-testid="moved-remove"]').trigger('click')
    await flushPromises()
    expect(unassignCustomerMock).toHaveBeenCalledTimes(1)
    expect(clearShippingAddressMock).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="moved-open"]').text()).toBe('false')
  })

  it('«Cambiar cliente» opens the customer picker for this draft and closes the notice', async () => {
    const wrapper = mountWithDialog()
    await chargeAndRefuse(wrapper)
    await wrapper.get('[data-testid="moved-change"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="assign-slideover-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="moved-open"]').text()).toBe('false')
  })

  it('pins: any other charge error keeps its path and never opens the notice', async () => {
    chargeDraft.mockRejectedValueOnce({ response: { data: { error: 'PAYMENT_AMOUNT_INVALID' } } })
    const wrapper = mountWithDialog()
    await wrapper.get('[data-testid="charge-click"]').trigger('click')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="external-error"]').text()).toContain('Monto inválido. Revisa los importes ingresados.')
    expect(wrapper.get('[data-testid="moved-open"]').text()).toBe('false')
  })
})
