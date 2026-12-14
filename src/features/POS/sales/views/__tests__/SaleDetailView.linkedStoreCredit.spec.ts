// linked-customers T3b (handoff 76 §9.7): the sale detail hands the customer's per-branch store credit
// to «Registrar pago». Fix unit L15-M1 / L14 decision: whenever the server sends `linkedStoreCredit`
// (the business switch is the authority), for any user, also a single-branch cashier. L15-L4: the
// cancel dialog says each store-credit part returns «a su sucursal» only when the sale used another
// branch's credit and its sources are known (payment rows with `sourceTenantId`); otherwise as before.
// Harness of SaleDetailView.cancel.test.ts.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailView from '../SaleDetailView.vue'

vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return {
    ...actual,
    saleApi: {
      ...actual.saleApi,
      getById: vi.fn(),
      getPdfBlob: vi.fn(),
      cancelSale: vi.fn(),
    },
  }
})

vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: {
    getGlobalPriceLists: vi.fn().mockResolvedValue([]),
  },
}))

const addToast = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return {
    ...actual,
    useToast: () => ({
      add: addToast,
      update: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      toasts: { value: [] },
    }),
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'sale-1' } }),
  useRouter: () => ({ push: vi.fn() }),
}))

const mockSaleDetail = vi.hoisted(() => ({ value: null as unknown }))

vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => mockSaleDetail.value),
    isLoading: computed(() => false),
    isError: computed(() => false),
  }),
}))

vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: () => ({
    submit: vi.fn(),
    submitSafe: vi.fn(),
    isSubmitting: computed(() => false),
    externalError: computed(() => null),
    externalErrorCode: computed(() => null),
    shouldClose: computed(() => false),
    resetError: vi.fn(),
  }),
}))

vi.mock('../../composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({
    data: computed(() => []),
    isLoading: computed(() => false),
    isFetching: computed(() => false),
    isError: computed(() => false),
    error: computed(() => null),
    refetch: vi.fn(),
  }),
}))

vi.mock('../../composables/useSaleComments', () => ({
  useSaleComments: () => ({
    addComment: vi.fn().mockResolvedValue(undefined),
    updateComment: vi.fn().mockResolvedValue(undefined),
    deleteComment: vi.fn().mockResolvedValue(undefined),
    isPending: computed(() => false),
    lastError: computed(() => null),
  }),
}))

vi.mock('../../composables/useUpdatePaymentReference', () => ({
  useUpdatePaymentReference: () => ({
    updateReference: vi.fn(),
    isPending: computed(() => false),
    lastError: computed(() => null),
  }),
}))

vi.mock('../../components/AssignSellerSlideover.vue', () => ({
  default: { template: '<div />', props: ['open', 'saleId'], emits: ['update:open'] },
}))

vi.mock('../../components/PaymentsListSection.vue', () => ({
  default: {
    template: '<div data-testid="payments-list-section" />',
    props: ['payments', 'loading'],
    emits: ['submit'],
  },
}))

const cancelSaleMock = vi.fn()
const cancelPendingRef = ref(false)
// T7: the view passes `onShipmentActive` so a 409 SHIPMENT_ACTIVE can point at «Cancelar guía».
const cancellationOptions = vi.hoisted(() => ({ value: null as { onShipmentActive?: (shipmentId: string | null) => void } | null }))
// hold-expire-now T2: the detail also mounts «Vencer apartado ahora» (its own spec covers it).
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({ expireHold: vi.fn(), resetAttempt: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: (_id: unknown, options?: { onShipmentActive?: (shipmentId: string | null) => void }) => {
    cancellationOptions.value = options ?? null
    return {
      cancelSale: cancelSaleMock,
      isPending: computed(() => cancelPendingRef.value),
    }
  },
}))
const revealCancelLabel = vi.hoisted(() => vi.fn(() => true))
vi.mock('@/features/shipping/orders/components/SaleOrderBlock.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'SaleOrderBlock',
      props: ['sale', 'portalClass'],
      setup(_props, { expose }) {
        expose({ revealCancelLabel })
        return () => h('div', { 'data-testid': 'sale-order-block-stub' })
      },
    }),
  }
})

const userCanMock = vi.hoisted(() =>
  vi.fn<(action: string, subject: string) => boolean>(() => true),
)
const memberships = vi.hoisted(() => ({ list: [] as Array<{ id: string; name: string }> }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: userCanMock, memberships: memberships.list, currentTenantId: 'norte' }),
}))

const defaultSale = {
  id: 'sale-1',
  folio: 'A-202605-000012',
  status: 'CONFIRMED' as const,
  channel: 'POS',
  register: 'Principal',
  confirmedAt: '2026-05-06T14:43:00.000Z',
  subtotalCents: 127000,
  discountCents: 0,
  totalCents: 127000,
  paidCents: 127000,
  debtCents: 0,
  changeDueCents: 0,
  paymentStatus: 'PAID' as const,
  deliveryStatus: 'DELIVERED' as const,
  customer: null,
  cashier: { id: 'u1', name: 'Cajero' },
  seller: null,
  items: [],
  payments: [],
  timeline: [],
}

const LINKED = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
  ],
}
const STORE_PAYMENT = { id: 'p1', method: 'STORE_CREDIT', amountCents: 13000, tenderedCents: 13000, changeCents: 0, reference: null, paidAt: '2026-12-13T18:00:00.000Z' }

function mountWith(sale: Record<string, unknown>) {
  mockSaleDetail.value = { ...defaultSale, ...sale }
  return mountWithUApp(SaleDetailView, {
    global: {
      stubs: {
        SaleCancelDialog: { name: 'SaleCancelDialog', props: ['open', 'storeCreditReturnNote'], template: '<div data-testid="cancel-dialog" :data-note="storeCreditReturnNote ? \'yes\' : \'no\'" />' },
        DebtPaymentModal: { name: 'DebtPaymentModal', props: ['open', 'linkedStoreCredit'], template: '<div data-testid="debt-modal" :data-linked="linkedStoreCredit ? linkedStoreCredit.branches.length : \'none\'" />' },
        AssignSellerSlideover: { template: '<div />' },
        SaleDetailItemsList: { template: '<div />' },
        SaleDetailTotalsCard: { template: '<div />' },
        SaleDetailTimeline: { template: '<div />' },
        SaleCommentInput: { template: '<div />' },
      },
    },
  })
}

describe('SaleDetailView — store credit of linked branches', () => {
  beforeEach(() => {
    memberships.list = [{ id: 'norte', name: 'Sucursal Norte' }, { id: 'centro', name: 'Sucursal Centro' }]
  })

  it('hands the sale customer\'s linkedStoreCredit to «Registrar pago»; none without it', async () => {
    const wrapper = mountWith({ debtCents: 5000, paymentStatus: 'PARTIAL', customer: { id: 'c-1', name: 'Prueba LC', storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED } })
    await nextTick()
    expect(wrapper.find('[data-testid="debt-modal"]').attributes('data-linked')).toBe('2')
    const plain = mountWith({ debtCents: 5000, paymentStatus: 'PARTIAL', customer: { id: 'c-1', name: 'Ana', storeCreditBalanceCents: 100 } })
    await nextTick()
    expect(plain.find('[data-testid="debt-modal"]').attributes('data-linked')).toBe('none')
  })

  // L15-M1 / L14 decision: the business switch decides, not the cashier's memberships.
  it('a single-branch user (cashier) also gets the branch rows when the server sends the block; none without it', async () => {
    memberships.list = [{ id: 'norte', name: 'Sucursal Norte' }]
    const linked = mountWith({ debtCents: 5000, paymentStatus: 'PARTIAL', customer: { id: 'c-1', name: 'Prueba LC', storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED } })
    await nextTick()
    expect(linked.find('[data-testid="debt-modal"]').attributes('data-linked')).toBe('2')
    const plain = mountWith({ debtCents: 5000, paymentStatus: 'PARTIAL', customer: { id: 'c-1', name: 'Ana', storeCreditBalanceCents: 100 } })
    await nextTick()
    expect(plain.find('[data-testid="debt-modal"]').attributes('data-linked')).toBe('none')
  })

  it('cancel: «a su sucursal» only when a store-credit row names another branch as its source (storeCreditSource)', async () => {
    const wrapper = mountWith({ payments: [{ ...STORE_PAYMENT, storeCreditSource: null }, { ...STORE_PAYMENT, id: 'p2', storeCreditSource: { tenantId: 'centro', branchName: 'Sucursal Centro' } }] })
    await nextTick()
    expect(wrapper.find('[data-testid="cancel-dialog"]').attributes('data-note')).toBe('yes')
  })

  it('cancel: store credit without the key (older backend), this branch only (null), or no store credit: as before', async () => {
    const unknown = mountWith({ payments: [STORE_PAYMENT] })
    await nextTick()
    expect(unknown.find('[data-testid="cancel-dialog"]').attributes('data-note')).toBe('no')
    const own = mountWith({ payments: [{ ...STORE_PAYMENT, storeCreditSource: null }] })
    await nextTick()
    expect(own.find('[data-testid="cancel-dialog"]').attributes('data-note')).toBe('no')
    const noStore = mountWith({ payments: [{ ...STORE_PAYMENT, method: 'CASH' }] })
    await nextTick()
    expect(noStore.find('[data-testid="cancel-dialog"]').attributes('data-note')).toBe('no')
  })
})
