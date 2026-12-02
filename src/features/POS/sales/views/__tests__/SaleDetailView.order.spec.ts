/**
 * T4b (S6, S11): the sale detail mounts the «Pedido» block only when `sale.order` is present; a
 * counter sale renders exactly as before. «Cobrar saldo» from the block opens the existing payment
 * sheet. Only the data sources are mocked; the block itself is stubbed (its own spec covers it).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailView from '../SaleDetailView.vue'

vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: { getGlobalPriceLists: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return {
    ...actual,
    useToast: () => ({ add: vi.fn(), update: vi.fn(), remove: vi.fn(), clear: vi.fn(), toasts: ref([]) }),
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'sale-1' } }),
  useRouter: () => ({ push: vi.fn() }),
}))

const detail = vi.hoisted(() => ({ sale: null as unknown }))

vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => detail.sale),
    isLoading: computed(() => false),
    isError: computed(() => false),
    isNotFound: computed(() => false),
    refetch: vi.fn(),
  }),
}))
vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: () => ({ isSubmitting: computed(() => false) }),
}))
vi.mock('../../composables/useSaleComments', () => ({
  useSaleComments: () => ({
    addComment: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    isPending: computed(() => false),
    lastError: computed(() => null),
  }),
}))
vi.mock('../../composables/useUpdatePaymentReference', () => ({
  useUpdatePaymentReference: () => ({ updateReference: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({ expireHold: vi.fn(), resetAttempt: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: () => ({ cancelSale: vi.fn(), isPending: computed(() => false) }),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: () => true, user: { id: 'u1' } }),
}))

const counterSale = {
  id: 'sale-1',
  folio: 'A-202605-000012',
  status: 'CONFIRMED' as const,
  channel: 'POS',
  confirmedAt: '2026-05-06T14:43:00.000Z',
  subtotalCents: 127000,
  discountCents: 0,
  totalCents: 127000,
  paidCents: 77000,
  debtCents: 50000,
  changeDueCents: 0,
  paymentStatus: 'PARTIAL' as const,
  deliveryStatus: 'PENDING' as const,
  customer: null,
  cashier: { id: 'u1', name: 'Cajero' },
  seller: null,
  items: [],
  payments: [],
  timeline: [],
}

const order = {
  deliveryMethod: 'STORE_PICKUP',
  pickupBy: '2026-12-10',
  shippingAddressId: null,
  contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: true },
  pickupLocation: { name: 'Sucursal Centro', address: null, hours: null, location: null },
  shipping: null,
  shipments: [],
  actions: ['handover', 'collect_balance'],
}

const stubs = {
  AssignSellerSlideover: { template: '<div />' },
  DebtPaymentModal: { props: ['open'], template: '<div data-testid="debt-modal-stub" :data-open="String(open)" />' },
  PaymentsListSection: { template: '<div data-testid="payments-list-section" />' },
  SaleOrderBlock: {
    props: ['sale'],
    emits: ['collect-balance'],
    template: '<div data-testid="sale-order-block-stub" :data-method="sale.order.deliveryMethod"><button data-testid="stub-collect" @click="$emit(\'collect-balance\')" /></div>',
  },
}

const mountDetail = () => mountWithUApp(SaleDetailView, { global: { stubs } })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SaleDetailView — order block', () => {
  it.each([
    ['absent', counterSale],
    ['null', { ...counterSale, order: null }],
  ])('renders no order block for a counter sale (order %s) and keeps the sections as before', (_label, sale) => {
    detail.sale = sale
    const wrapper = mountDetail()
    expect(wrapper.find('[data-testid="sale-detail-section-order"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-order-block-stub"]').exists()).toBe(false)
    const left = wrapper.get('[data-testid="sale-detail-column-main"]')
    expect(left.findAll('[data-testid^="sale-detail-section-"]').map((el) => el.attributes('data-testid'))).toEqual([
      'sale-detail-section-items',
      'sale-detail-section-data',
      'sale-detail-section-history',
    ])
  })

  it('mounts the order block first in the main column when the sale is an order', () => {
    detail.sale = { ...counterSale, order }
    const wrapper = mountDetail()

    const left = wrapper.get('[data-testid="sale-detail-column-main"]')
    const ids = left.findAll('[data-testid^="sale-detail-section-"]').map((el) => el.attributes('data-testid'))
    expect(ids[0]).toBe('sale-detail-section-order')
    expect(wrapper.get('[data-testid="sale-order-block-stub"]').attributes('data-method')).toBe('STORE_PICKUP')
  })

  it('opens the existing payment sheet when the block asks to collect the balance', async () => {
    detail.sale = { ...counterSale, order }
    const wrapper = mountDetail()
    expect(wrapper.get('[data-testid="debt-modal-stub"]').attributes('data-open')).toBe('false')

    await wrapper.get('[data-testid="stub-collect"]').trigger('click')

    expect(wrapper.get('[data-testid="debt-modal-stub"]').attributes('data-open')).toBe('true')
  })
})
