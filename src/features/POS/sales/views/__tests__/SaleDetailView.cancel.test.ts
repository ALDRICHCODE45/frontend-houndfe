// PCA-3 (promotion-capacity-alerts): SaleDetailView cancellation action.
//
// Contract asserted here:
//   - The action is rendered ONLY for CONFIRMED sales AND the exact
//     `delete:Sale` permission.
//   - It lives INSIDE the existing action dropdown (mobile-safe) instead of a
//     wide header button, and the trigger carries an honest accessible label
//     now that the menu holds non-PDF actions.
//   - Confirmation uses SaleCancelDialog, which asks the reason (VENTAS-11) and
//     says what stays as a pending refund; the view forwards the chosen reason.
//   - Success closes the modal; failure keeps it open so the user can recover.
//   - Existing receipt PDF behavior/permissions are preserved.
//
// NOTE: `UDropdownMenu` is auto-imported by the Nuxt UI vite plugin, so VTU
// stubs do not intercept it (its items render in a portal only after a click).
// Like the pre-existing SaleDetailView PDF tests, this spec drives the
// `actionItems` wiring directly — the item's `onSelect` IS the click handler.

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
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: userCanMock }),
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

type TestStatus = 'CONFIRMED' | 'DRAFT' | 'CANCELED'

interface TestActionItem {
  label: string
  disabled?: boolean
  destructive?: boolean
  onSelect?: () => void
}

function confirmModalStub() {
  return {
    name: 'ConfirmModal',
    props: ['open', 'title', 'description', 'confirmLabel', 'confirmColor', 'loading'],
    emits: ['update:open', 'confirm', 'cancel'],
    template: `
      <div
        data-testid="confirm-modal"
        :data-open="open ? 'true' : 'false'"
        :data-description="description"
        :data-confirm-label="confirmLabel"
        :data-confirm-color="confirmColor"
        :data-loading="loading ? 'true' : 'false'"
      >
        <button data-testid="confirm-modal-confirm" @click="$emit('confirm')">confirm</button>
        <button data-testid="confirm-modal-dismiss" @click="$emit('update:open', false)">dismiss</button>
      </div>
    `,
  }
}

function cancelDialogStub() {
  return {
    name: 'SaleCancelDialog',
    props: ['open', 'paidCents', 'loading', 'saleId', 'hasCustomer', 'canEditDeductions', 'refundError', 'result'],
    emits: ['update:open', 'confirm'],
    template: `
      <div
        data-testid="cancel-dialog"
        :data-open="open ? 'true' : 'false'"
        :data-paid="paidCents"
        :data-loading="loading ? 'true' : 'false'"
        :data-sale-id="saleId"
        :data-has-customer="hasCustomer ? 'true' : 'false'"
        :data-can-edit-deductions="canEditDeductions ? 'true' : 'false'"
        :data-result="result ? result.refund?.refundId ?? 'none' : ''"
      >
        <button data-testid="cancel-dialog-confirm-refund" @click="$emit('confirm', 'OTHER', null, { refundDestination: { type: 'STORE_CREDIT' } })">confirm with refund</button>
        <button data-testid="cancel-dialog-confirm" @click="$emit('confirm', 'ORDER_ERROR', null)">confirm</button>
        <button data-testid="cancel-dialog-confirm-note" @click="$emit('confirm', 'OTHER', 'Se llevó otro modelo')">confirm with note</button>
        <button data-testid="cancel-dialog-dismiss" @click="$emit('update:open', false)">dismiss</button>
      </div>
    `,
  }
}

function mountView(status: TestStatus = 'CONFIRMED') {
  mockSaleDetail.value = { ...defaultSale, status }
  return mountWithUApp(SaleDetailView, {
    global: {
      stubs: {
        ConfirmModal: confirmModalStub(),
        SaleCancelDialog: cancelDialogStub(),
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

function actionItems(wrapper: ViewWrapper): TestActionItem[] {
  return (wrapper.vm as unknown as { actionItems: TestActionItem[] }).actionItems
}

function findAction(wrapper: ViewWrapper, label: string): TestActionItem | undefined {
  return actionItems(wrapper).find((item) => item.label === label)
}

async function openCancelModal(wrapper: ViewWrapper) {
  const item = findAction(wrapper, 'Cancelar venta…')
  expect(item?.onSelect).toBeTypeOf('function')
  item?.onSelect?.()
  await nextTick()
}

describe('SaleDetailView cancellation (PCA-3)', () => {
  beforeEach(() => {
    mockSaleDetail.value = defaultSale
    addToast.mockReset()
    cancelSaleMock.mockReset()
    cancelSaleMock.mockResolvedValue({
      saleId: 'sale-1',
      status: 'CANCELED',
      refundedCents: 127000,
      restockedItems: [{ productId: 'prod-1', variantId: null, quantity: 1 }],
      canceledAt: '2026-09-21T18:04:11.482Z',
    })
    cancelPendingRef.value = false
    userCanMock.mockReset()
    userCanMock.mockImplementation(() => true)
  })

  it('shows the cancellation action for a CONFIRMED sale with delete:Sale', () => {
    const wrapper = mountView('CONFIRMED')

    expect(findAction(wrapper, 'Cancelar venta…')).toBeDefined()
    expect(userCanMock).toHaveBeenCalledWith('delete', 'Sale')
  })

  it('hides the cancellation action for a DRAFT sale', () => {
    const wrapper = mountView('DRAFT')

    expect(findAction(wrapper, 'Cancelar venta…')).toBeUndefined()
  })

  it('hides the cancellation action for a CANCELED sale', () => {
    const wrapper = mountView('CANCELED')

    expect(findAction(wrapper, 'Cancelar venta…')).toBeUndefined()
  })

  it('hides the cancellation action without the exact delete:Sale permission', () => {
    userCanMock.mockImplementation(
      (action: string, subject: string) => !(action === 'delete' && subject === 'Sale'),
    )

    const wrapper = mountView('CONFIRMED')

    expect(findAction(wrapper, 'Cancelar venta…')).toBeUndefined()
  })

  // ROLES-07: «Asignar vendedor» needs update:Sale (the seller PUT answers 403 otherwise).
  it('hides «Asignar vendedor» without update:Sale', () => {
    userCanMock.mockImplementation((action: string, subject: string) => !(action === 'update' && subject === 'Sale'))
    const wrapper = mountView('CONFIRMED')

    expect(findAction(wrapper, 'Asignar vendedor')).toBeUndefined()
  })

  it('keeps the receipt PDF entries alongside the cancel action', () => {
    const wrapper = mountView('CONFIRMED')
    const labels = actionItems(wrapper).map((item) => item.label)

    expect(labels).toContain('Recibo A4')
    expect(labels).toContain('Recibo ticket')
    expect(labels).toContain('Cancelar venta…')
  })

  it('places cancellation in the action dropdown (mobile-safe) with an honest trigger label', () => {
    const wrapper = mountView('CONFIRMED')

    // No new wide header button — the cancel affordance is a dropdown item.
    expect(wrapper.find('[data-testid="cancel-sale-header"]').exists()).toBe(false)
    const cancelItem = findAction(wrapper, 'Cancelar venta…')
    expect(cancelItem).toBeDefined()
    // Destructive and ending in an ellipsis because it opens a confirmation.
    expect(cancelItem?.destructive).toBe(true)

    // The ⋮ trigger names the record it acts on.
    const trigger = wrapper.find('[aria-label="Más acciones de la venta"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.attributes('aria-haspopup')).toBe('menu')
  })

  it('opens the reason dialog with what the customer paid (the pending refund)', async () => {
    const wrapper = mountView('CONFIRMED')

    expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-open')).toBe('false')

    await openCancelModal(wrapper)

    const modal = wrapper.get('[data-testid="cancel-dialog"]')
    expect(modal.attributes('data-open')).toBe('true')
    expect(modal.attributes('data-paid')).toBe('127000')
  })

  it('confirms cancellation through the composable fixed UI path and closes the modal on success', async () => {
    const wrapper = mountView('CONFIRMED')
    await openCancelModal(wrapper)

    await wrapper.get('[data-testid="cancel-dialog-confirm"]').trigger('click')
    await Promise.resolve()
    await Promise.resolve()
    await nextTick()

    // VENTAS-11: the view forwards the reason chosen in the dialog.
    expect(cancelSaleMock).toHaveBeenCalledTimes(1)
    expect(cancelSaleMock.mock.calls[0]).toEqual(['ORDER_ERROR', null])
    expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-open')).toBe('false')
  })

  it('D8 (handoff 58): forwards the note written in the dialog', async () => {
    const wrapper = mountView('CONFIRMED')
    await openCancelModal(wrapper)
    await wrapper.get('[data-testid="cancel-dialog-confirm-note"]').trigger('click')
    await Promise.resolve()
    await nextTick()
    expect(cancelSaleMock.mock.calls[0]).toEqual(['OTHER', 'Se llevó otro modelo'])
  })

  it('keeps the confirmation modal open when cancellation fails', async () => {
    cancelSaleMock.mockResolvedValue(undefined)
    const wrapper = mountView('CONFIRMED')
    await openCancelModal(wrapper)

    await wrapper.get('[data-testid="cancel-dialog-confirm"]').trigger('click')
    await Promise.resolve()
    await Promise.resolve()
    await nextTick()

    expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-open')).toBe('true')
  })

  it('does not let the view emit its own success toast (composable owns the authoritative copy)', async () => {
    const wrapper = mountView('CONFIRMED')
    await openCancelModal(wrapper)

    await wrapper.get('[data-testid="cancel-dialog-confirm"]').trigger('click')
    await Promise.resolve()
    await Promise.resolve()
    await nextTick()

    expect(addToast).not.toHaveBeenCalled()
  })

  // bot-cancellations-refunds T5 (handoff 74 §3.2): the dialog previews and edits the refund.
  describe('refund preview and choices', () => {
    it('passes the sale id, whether it has a customer and update:RefundDeduction to the dialog', async () => {
      userCanMock.mockImplementation((action: string, subject: string) => !(action === 'update' && subject === 'RefundDeduction'))
      const wrapper = mountView('CONFIRMED')
      const modal = wrapper.get('[data-testid="cancel-dialog"]')
      expect(modal.attributes('data-sale-id')).toBe('sale-1')
      expect(modal.attributes('data-has-customer')).toBe('false')
      expect(modal.attributes('data-can-edit-deductions')).toBe('false')
      expect(userCanMock).toHaveBeenCalledWith('update', 'RefundDeduction')
    })

    it('forwards the refund choices and keeps the dialog open on the refund summary', async () => {
      cancelSaleMock.mockResolvedValue({
        saleId: 'sale-1',
        status: 'CANCELED',
        refundedCents: 127000,
        restockedItems: [],
        canceledAt: '2026-12-10T18:00:00.000Z',
        refund: { refundId: 'r-1', grossCents: 127000, deductions: [], netCents: 127000, remainingCents: 0, destination: { type: 'STORE_CREDIT' } },
      })
      const wrapper = mountView('CONFIRMED')
      await openCancelModal(wrapper)
      await wrapper.get('[data-testid="cancel-dialog-confirm-refund"]').trigger('click')
      await Promise.resolve()
      await Promise.resolve()
      await nextTick()

      expect(cancelSaleMock.mock.calls[0]).toEqual(['OTHER', null, { refundDestination: { type: 'STORE_CREDIT' } }])
      const modal = wrapper.get('[data-testid="cancel-dialog"]')
      expect(modal.attributes('data-open')).toBe('true')
      expect(modal.attributes('data-result')).toBe('r-1')

      await wrapper.get('[data-testid="cancel-dialog-dismiss"]').trigger('click')
      await nextTick()
      expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-result')).toBe('')
    })
  })

  // ODD pos-orders-shipping T7 (handoff 39 §3).
  describe('sale with an active carrier label (409 SHIPMENT_ACTIVE)', () => {
    function mountOrder() {
      mockSaleDetail.value = { ...defaultSale, deliveryStatus: 'PENDING', order: { deliveryMethod: 'CARRIER', actions: ['cancel_label'] } }
      return mountWithUApp(SaleDetailView, {
        global: {
          stubs: {
            ConfirmModal: confirmModalStub(),
            SaleCancelDialog: cancelDialogStub(),
            DebtPaymentModal: { template: '<div />' },
            AssignSellerSlideover: { template: '<div />' },
            SaleDetailItemsList: { template: '<div />' },
            SaleDetailTotalsCard: { template: '<div />' },
          },
        },
      })
    }

    it('closes the confirmation and points at «Cancelar guía» of the order block', async () => {
      cancelSaleMock.mockImplementation(async () => {
        cancellationOptions.value?.onShipmentActive?.('shp-1')
        return undefined
      })
      const wrapper = mountOrder()
      expect(wrapper.find('[data-testid="sale-cancel-shipment-guard"]').exists()).toBe(false)
      await openCancelModal(wrapper)
      await wrapper.get('[data-testid="cancel-dialog-confirm"]').trigger('click')
      await Promise.resolve()
      await Promise.resolve()
      await nextTick()

      expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-open')).toBe('false')
      const guard = wrapper.get('[data-testid="sale-cancel-shipment-guard"]')
      expect(guard.attributes('role')).toBe('alert')
      expect(guard.text()).toContain('Primero cancela la guía de este pedido')
      await wrapper.get('[data-testid="sale-cancel-go-to-cancel-label"]').trigger('click')
      expect(revealCancelLabel).toHaveBeenCalledTimes(1)
    })

    it('regression: a counter sale failure keeps the modal open and shows no shipment guard', async () => {
      cancelSaleMock.mockResolvedValue(undefined)
      const wrapper = mountView('CONFIRMED')
      await openCancelModal(wrapper)
      await wrapper.get('[data-testid="cancel-dialog-confirm"]').trigger('click')
      await Promise.resolve()
      await Promise.resolve()
      await nextTick()
      expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-open')).toBe('true')
      expect(wrapper.find('[data-testid="sale-cancel-shipment-guard"]').exists()).toBe(false)
    })
  })

  it('marks the confirm button as loading while the cancellation is pending', async () => {
    cancelPendingRef.value = true
    const wrapper = mountView('CONFIRMED')
    await openCancelModal(wrapper)

    expect(wrapper.get('[data-testid="cancel-dialog"]').attributes('data-loading')).toBe('true')
  })
})
