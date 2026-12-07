// ODD owner-decisions-permissions T6: sale comments follow read:SaleComment (handoff 59 §1 row 7).

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, type Ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { SaleDetail } from '../../interfaces/sale.types'
import SaleDetailView from '../SaleDetailView.vue'

vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return { ...actual, saleApi: { ...actual.saleApi, getById: vi.fn(), getPdfBlob: vi.fn() } }
})

vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: { getGlobalPriceLists: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ add: vi.fn(), update: vi.fn(), remove: vi.fn(), clear: vi.fn(), toasts: { value: [] } }) }
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'sale-1' } }),
  useRouter: () => ({ push: vi.fn() }),
}))

const detail = vi.hoisted(() => ({ sale: null as unknown as Ref<unknown>, refetch: vi.fn() }))
vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => detail.sale.value),
    isLoading: computed(() => false),
    isError: computed(() => false),
    isNotFound: computed(() => false),
    refetch: detail.refetch,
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
// hold-expire-now T2: the detail also mounts «Vencer apartado ahora» (its own spec covers it).
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({ expireHold: vi.fn(), resetAttempt: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: () => ({ cancelSale: vi.fn(), isPending: computed(() => false) }),
}))

vi.mock('../../components/AssignSellerSlideover.vue', () => ({
  default: { name: 'AssignSellerSlideover', template: '<div />', props: ['open', 'saleId'] },
}))
vi.mock('../../components/PaymentsListSection.vue', () => ({
  default: {
    name: 'PaymentsListSection',
    template: '<div data-testid="payments-list-section" />',
    props: ['payments', 'loading', 'readonly'],
  },
}))
vi.mock('@/features/POS/refunds/components/SettleRefundSlideover.vue', () => ({
  default: {
    name: 'SettleRefundSlideover',
    props: ['open', 'refund'],
    emits: ['update:open'],
    template: '<div v-if="open" data-testid="settle-panel">{{ refund && refund.id }}</div>',
  },
}))

const grants = vi.hoisted(() => ({ value: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    user: { id: 'u-1' },
    userCan: (action: string, subject: string) => grants.value.has(`${action}:${subject}`),
  }),
}))

const confirmed: SaleDetail = {
  id: 'sale-1',
  folio: 'A-202611-000023',
  status: 'CONFIRMED',
  channel: 'POS',
  register: 'Principal',
  confirmedAt: '2026-10-25T18:00:00.000Z',
  dueDate: null,
  subtotalCents: 92910,
  discountCents: 0,
  totalCents: 92910,
  paidCents: 92910,
  debtCents: 0,
  changeDueCents: 0,
  paymentStatus: 'PAID',
  deliveryStatus: 'DELIVERED',
  customer: { id: 'c-1', name: 'María López' },
  cashier: { id: 'u-2', name: 'Cajero' },
  seller: null,
  items: [],
  payments: [],
  timeline: [
    { type: 'SALE_REGISTERED', at: '2026-10-25T18:00:00.000Z', actor: null, register: 'Principal' },
    { type: 'COMMENT', at: '2026-10-25T18:05:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'c-1', body: 'Entregar en la tarde' },
  ],
  canceledAt: null,
  cancelReason: null,
  canceledBy: null,
  refunds: [],
} as SaleDetail

function mountView() {
  detail.sale = ref(confirmed)
  return mountWithUApp(SaleDetailView, {
    attachTo: document.body,
    global: {
      stubs: {
        DebtPaymentModal: { template: '<div />' },
        ConfirmModal: { template: '<div />' },
        SaleDetailItemsList: { template: '<div />' },
        SaleDetailTotalsCard: { template: '<div />' },
      },
    },
  })
}

// ODD owner-decisions-permissions T6 (handoff 59 §1 row 7): the comments and their composer show
// only with read:SaleComment; the sale itself still opens (it is not a 403).
describe('SaleDetailView — sale comments gated by read:SaleComment', () => {
  beforeEach(() => {
    detail.refetch.mockReset()
    document.body.innerHTML = ''
  })

  it('with read and create:SaleComment shows the comment and the composer', async () => {
    grants.value = new Set(['read:Sale', 'read:SaleComment', 'create:SaleComment'])
    const wrapper = mountView()
    await flushPromises()
    const history = wrapper.get('[data-testid="sale-detail-section-history"]')
    expect(history.text()).toContain('Entregar en la tarde')
    expect(history.find('[data-testid="sale-comment-input"]').exists()).toBe(true)
  })

  it('without read:SaleComment still shows the sale history but no comments and no composer', async () => {
    grants.value = new Set(['read:Sale', 'create:SaleComment'])
    const wrapper = mountView()
    await flushPromises()
    const history = wrapper.get('[data-testid="sale-detail-section-history"]')
    expect(history.text()).toContain('Historial')
    expect(history.text()).not.toContain('Entregar en la tarde')
    expect(history.find('[data-testid="sale-comment-input"]').exists()).toBe(false)
    expect(history.findAll('[data-testid="timeline-event"]')).toHaveLength(1)
  })

  it('with read but without create:SaleComment hides only the composer', async () => {
    grants.value = new Set(['read:Sale', 'read:SaleComment'])
    const wrapper = mountView()
    await flushPromises()
    const history = wrapper.get('[data-testid="sale-detail-section-history"]')
    expect(history.text()).toContain('Entregar en la tarde')
    expect(history.find('[data-testid="sale-comment-input"]').exists()).toBe(false)
  })
})
