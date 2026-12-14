// ODD move-sale T2 (S7; doc 79 §8; board 02-b «Entrada»): «Mover a otra sucursal…» in the sale detail ⋮.
//
// Contract:
//   - Shown only with move:Sale here AND a membership in another branch; never for a draft.
//   - Single-branch users and users without move:Sale see EXACTLY the main menu and make no move
//     request (system.md «Single-branch users»).
//   - It sits before the separator; «Cancelar venta…» stays last and destructive.
//   - Nothing is asked to the server until the panel opens.
//
// Like the cancellation spec, the menu is driven through `actionItems` (UDropdownMenu renders in a
// portal only after a click).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailView from '../SaleDetailView.vue'

const saleMoveApiMock = vi.hoisted(() => ({ eligibility: vi.fn(), preview: vi.fn() }))
vi.mock('../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: saleMoveApiMock }
})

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

const userCanMock = vi.hoisted(() => vi.fn<(action: string, subject: string) => boolean>(() => true))
const memberships = vi.hoisted(() => ({ value: [] as Array<{ id: string; name: string; slug: string }> }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    userCan: userCanMock,
    get memberships() {
      return memberships.value
    },
    currentTenantId: 'centro',
    user: { id: 'u-1', name: 'Laura' },
  }),
}))

const CENTRO = { id: 'centro', name: 'Sucursal Centro', slug: 'centro' }
const NORTE = { id: 'norte', name: 'Sucursal Norte', slug: 'norte' }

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

interface TestActionItem {
  key: string
  label: string
  disabled?: boolean
  destructive?: boolean
  onSelect?: () => void
}

const movePanelStub = {
  name: 'SaleMovePanel',
  props: ['open', 'saleId', 'folio', 'totalCents', 'confirmedAt', 'portalClass'],
  emits: ['update:open'],
  template: '<div data-testid="sale-move-panel-stub" :data-open="open ? \'true\' : \'false\'" :data-sale-id="saleId" />',
}

function mountView(status: 'CONFIRMED' | 'DRAFT' | 'CANCELED' = 'CONFIRMED', stubPanel = true) {
  mockSaleDetail.value = { ...defaultSale, status }
  return mountWithUApp(SaleDetailView, {
    global: {
      stubs: {
        ...(stubPanel ? { SaleMovePanel: movePanelStub } : {}),
        SaleCancelDialog: { template: '<div />' },
        DebtPaymentModal: { template: '<div />' },
        AssignSellerSlideover: { template: '<div />' },
        SaleDetailItemsList: { template: '<div />' },
        SaleDetailTotalsCard: { template: '<div />' },
        SaleDetailTimeline: { template: '<div />' },
        SaleCommentInput: { template: '<div />' },
      },
    },
  })
}

type ViewWrapper = ReturnType<typeof mountView>
const actionItems = (wrapper: ViewWrapper) => (wrapper.vm as unknown as { actionItems: TestActionItem[] }).actionItems
const labels = (wrapper: ViewWrapper) => actionItems(wrapper).map((item) => item.label)

// The ⋮ of a CONFIRMED sale on main, for a user with every other permission.
const MAIN_MENU = ['Recibo A4', 'Recibo ticket', 'Asignar vendedor', 'Cancelar venta…']

describe('SaleDetailView «Mover a otra sucursal…» (ODD move-sale T2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
  })

  it('shows the entry with move:Sale and another membership, before the destructive cancel', () => {
    const wrapper = mountView()
    expect(labels(wrapper)).toEqual(['Recibo A4', 'Recibo ticket', 'Asignar vendedor', 'Mover a otra sucursal…', 'Cancelar venta…'])
    const move = actionItems(wrapper).find((item) => item.label === 'Mover a otra sucursal…')
    expect(move).toMatchObject({ key: 'move-sale', disabled: false })
    expect(move?.destructive).toBeFalsy()
    expect(userCanMock).toHaveBeenCalledWith('move', 'Sale')
  })

  it('opens the panel only on select; nothing is asked before', async () => {
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="sale-move-panel-stub"]').exists()).toBe(false)
    actionItems(wrapper).find((item) => item.key === 'move-sale')?.onSelect?.()
    await nextTick()
    const panel = wrapper.find('[data-testid="sale-move-panel-stub"]')
    expect(panel.attributes('data-open')).toBe('true')
    expect(panel.attributes('data-sale-id')).toBe('sale-1')
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
  })

  it('a cancelled sale also offers it (the panel explains why it cannot move)', () => {
    const wrapper = mountView('CANCELED')
    expect(labels(wrapper)).toEqual(['Mover a otra sucursal…'])
  })

  it('a draft never offers it', () => {
    const wrapper = mountView('DRAFT')
    expect(labels(wrapper)).not.toContain('Mover a otra sucursal…')
  })

  it('single-branch user with move:Sale: exactly the main menu and no move request', async () => {
    memberships.value = [CENTRO]
    const wrapper = mountView('CONFIRMED', false)
    await nextTick()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
    expect(wrapper.find('[data-testid="sale-move-panel"]').exists()).toBe(false)
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
    expect(saleMoveApiMock.preview).not.toHaveBeenCalled()
  })

  it('multi-branch user without move:Sale: exactly the main menu and no move request', async () => {
    userCanMock.mockImplementation((action: string, subject: string) => !(action === 'move' && subject === 'Sale'))
    const wrapper = mountView('CONFIRMED', false)
    await nextTick()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
  })

  it('memberships not loaded (undefined) reads as single-branch', () => {
    memberships.value = undefined as unknown as []
    const wrapper = mountView()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
  })

  it('the rest of the sale detail renders as before', () => {
    memberships.value = [CENTRO]
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="header-folio"]').text()).toBe('Venta A-202605-000012')
    expect(wrapper.find('[data-testid="sale-detail-header"]').exists()).toBe(true)
  })
})
