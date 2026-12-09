// reserved-stock T1/T2 in the sale detail (handoff 70 §3, §8.3, §8.5, §8.6): «Descuenta al entregar»,
// «Falta stock» with «Volver a apartar», and «Entregar pedido» for a bot «recoger en tienda» order.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref, type Ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { SaleDetail, SaleHold } from '../../interfaces/sale.types'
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

const detail = vi.hoisted(() => ({ sale: null as unknown as Ref<unknown> }))
vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => detail.sale.value),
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
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: () => ({ cancelSale: vi.fn(), isPending: computed(() => false) }),
}))

const expire = vi.hoisted(() => ({
  expireHold: vi.fn(),
  resetAttempt: vi.fn(),
  pending: { value: false },
}))
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({
    expireHold: expire.expireHold,
    resetAttempt: expire.resetAttempt,
    isPending: computed(() => expire.pending.value),
  }),
}))

const reReserve = vi.hoisted(() => vi.fn())
vi.mock('../../composables/useSaleReReserve', () => ({
  useSaleReReserve: () => ({ reReserve, errorMessage: computed(() => null), isPending: computed(() => false) }),
}))
vi.mock('@/features/shipping/orders/components/OrderHandoverDialog.vue', () => ({
  default: {
    name: 'OrderHandoverDialog',
    props: ['open', 'saleId', 'openDebtCents', 'title', 'items', 'portalClass'],
    template: '<div v-if="open" data-testid="handover-dialog-stub">{{ saleId }}</div>',
  },
}))

vi.mock('../../components/AssignSellerSlideover.vue', () => ({
  default: { name: 'AssignSellerSlideover', template: '<div />', props: ['open', 'saleId'] },
}))
vi.mock('../../components/PaymentsListSection.vue', () => ({
  default: { name: 'PaymentsListSection', template: '<div />', props: ['payments', 'loading', 'readonly'] },
}))
vi.mock('../../components/SaleHoldDeadlineDialog.vue', () => ({
  default: {
    name: 'SaleHoldDeadlineDialog',
    props: ['open', 'saleId', 'hold', 'portalClass'],
    emits: ['update:open'],
    template: '<div v-if="open" data-testid="hold-deadline-dialog-stub">{{ hold.version }}</div>',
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

const hold: SaleHold = {
  paymentIntent: 'IN_STORE',
  expiresAt: '2026-11-19T18:30:00.000Z',
  reminderAt: '2026-11-19T15:30:00.000Z',
  stage: 0,
  version: 2,
}

const onlineHeld: SaleDetail = {
  id: 'sale-1',
  folio: 'A-202611-000031',
  status: 'CONFIRMED',
  channel: 'ONLINE',
  register: 'Bot',
  confirmedAt: '2026-11-18T18:30:00.000Z',
  dueDate: null,
  subtotalCents: 45000,
  discountCents: 0,
  totalCents: 45000,
  paidCents: 0,
  debtCents: 45000,
  changeDueCents: 0,
  paymentStatus: 'CREDIT',
  deliveryStatus: 'PENDING',
  customer: { id: 'c-1', name: 'María López' },
  cashier: { id: 'u-bot', name: 'Bot' },
  seller: null,
  items: [],
  payments: [],
  timeline: [],
  canceledAt: null,
  cancelReason: null,
  canceledBy: null,
  refunds: [],
  hold,
}


function mountView(sale: SaleDetail = onlineHeld) {
  detail.sale = ref(sale)
  return mountWithUApp(SaleDetailView, {
    attachTo: document.body,
    global: {
      stubs: {
        DebtPaymentModal: { template: '<div />' },
        ConfirmModal: {
          name: 'ConfirmModal',
          props: ['open', 'title', 'description', 'confirmLabel', 'cancelLabel', 'confirmColor', 'loading', 'ui'],
          emits: ['update:open', 'confirm'],
          template: '<div />',
        },
        SaleDetailItemsList: { template: '<div />' },
        SaleDetailTotalsCard: { template: '<div />' },
        SaleDetailHistoryCard: { template: '<div />' },
      },
    },
  })
}


describe('SaleDetailView — reserved stock', () => {
  beforeEach(() => {
    grants.value = new Set(['read:Sale', 'update:Sale'])
    document.body.innerHTML = ''
    reReserve.mockReset()
  })

  it('shows «Descuenta al entregar» for an AT_DELIVERY sale', () => {
    const wrapper = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: false })
    expect(wrapper.get('[data-testid="sale-detail-section-stock"]').text()).toContain('Descuenta al entregar')
  })

  it('shows «Falta stock» and «Volver a apartar» calls the re-reservation', async () => {
    const wrapper = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: true })
    expect(wrapper.get('[data-testid="sale-stock-shortage"]').text()).toContain('Falta stock')
    await wrapper.get('[data-testid="sale-stock-re-reserve"]').trigger('click')
    expect(reReserve).toHaveBeenCalledTimes(1)
  })

  it('renders no stock section for an AT_SALE sale without shortage', () => {
    const wrapper = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_SALE', hasStockShortage: false })
    expect(wrapper.find('[data-testid="sale-detail-section-stock"]').exists()).toBe(false)
  })

  it('offers «Entregar pedido» on a pending bot pickup order (handoff 70 §8.6)', async () => {
    const wrapper = mountView({ ...onlineHeld, fulfillmentMode: 'PICKUP' })
    await wrapper.get('[data-testid="sale-pickup-handover"]').trigger('click')
    await nextTick()
    expect(wrapper.get('[data-testid="handover-dialog-stub"]').text()).toBe('sale-1')
  })

  it('no pickup card for a bot delivery order or without update:Sale', () => {
    expect(mountView({ ...onlineHeld, fulfillmentMode: 'DELIVERY' }).find('[data-testid="sale-pickup-card"]').exists()).toBe(false)
    grants.value = new Set(['read:Sale'])
    expect(mountView({ ...onlineHeld, fulfillmentMode: 'PICKUP' }).find('[data-testid="sale-pickup-handover"]').exists()).toBe(false)
  })

  // Live audit M3, L11: «Falta stock» also in the header meta; no empty band above the first card.
  it('shows «Falta stock» in the header and no 64px band above the content', () => {
    const wrapper = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: true })
    expect(wrapper.get('[data-testid="sale-detail-header"] [data-testid="badge-stock-shortage"]').text()).toContain('Falta stock')
    expect(wrapper.html()).not.toContain('sm:pt-16')
    const ok = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: false })
    expect(ok.find('[data-testid="badge-stock-shortage"]').exists()).toBe(false)
  })

  // One primary per surface: while a shortage blocks the sale, «Volver a apartar» leads and
  // «Registrar pago» drops to secondary; otherwise «Registrar pago» stays the primary.
  it('drops «Registrar pago» to secondary while «Volver a apartar» is offered, and restores it without shortage', () => {
    const short = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: true })
    const pay = short.get('[data-testid="register-payment-header"]')
    expect(pay.classes()).not.toContain('hf-primary-control')
    expect(short.get('[data-testid="sale-stock-re-reserve"]').classes()).toContain('hf-primary-control')
    expect(short.findAll('.hf-primary-control')).toHaveLength(1)

    const ok = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: false })
    expect(ok.get('[data-testid="register-payment-header"]').classes()).toContain('hf-primary-control')
  })

  it('without update:Sale neither action shows (no second primary to arbitrate)', () => {
    grants.value = new Set(['read:Sale'])
    const short = mountView({ ...onlineHeld, hold: null, stockMode: 'AT_DELIVERY', hasStockShortage: true })
    expect(short.find('[data-testid="register-payment-header"]').exists()).toBe(false)
    expect(short.find('[data-testid="sale-stock-re-reserve"]').exists()).toBe(false)
  })
})
