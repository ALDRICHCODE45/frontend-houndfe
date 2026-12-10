// bot-cancellations-refunds T11 (doc 74 §8.4 + «Diferencias (T4)» 5, owner §13-12: yes): «Saldo a favor» in
// «Registrar pago» (POST /sales/:id/payments) — only with a customer balance > 0, capped at
// min(saldo, what the other non-cash methods leave of the debt), combinable, never with a
// paymentMethodId; the store-credit refusals shown in the sheet; bodies without it unchanged.
import { computed, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DebtPaymentModal from '../DebtPaymentModal.vue'
import type { ActivePaymentMethodProjection } from '../../interfaces/sale.types'
import type { StoreCreditError } from '@/core/shared/payments/storeCredit'
import type { CashSession } from '@/features/POS/cash-register/interfaces/cash.types'

const submitSafeMock = vi.fn()
const isSubmittingRef = ref(false)
const externalErrorCodeRef = ref<string | null>(null)
const shouldCloseRef = ref(false)
const resetErrorMock = vi.fn()
// sdd custom-payment-methods S5A: useDebtPayment now returns catalogClearSignal
// (design §8.3) — the mock must provide it so the modal's new watch binds.
const catalogClearSignalRef = ref(0)
const storeCreditErrorRef = ref<StoreCreditError | null>(null)

vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: () => ({
    submitSafe: submitSafeMock,
    isSubmitting: computed(() => isSubmittingRef.value),
    externalErrorCode: externalErrorCodeRef,
    shouldClose: shouldCloseRef,
    resetError: resetErrorMock,
    catalogClearSignal: catalogClearSignalRef,
    storeCreditError: storeCreditErrorRef,
  }),
}))

vi.mock('../../utils/idempotency.utils', () => ({
  newIdempotencyKey: vi.fn().mockReturnValue('key-1'),
}))

vi.mock('../../utils/currency.utils', () => ({
  formatCentsMXN: (cents: number) => `$${(cents / 100).toFixed(2)}`,
}))

// sdd custom-payment-methods S4B: mock the projection composable so the debt
// modal renders fixed + custom tiles deterministically. `data` is a computed
// over a module-scoped ref that each test seeds before mounting.
const projectionData = ref<ActivePaymentMethodProjection[]>([])
vi.mock('../../composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({
    data: computed(() => projectionData.value),
    isLoading: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
    refetch: vi.fn(),
  }),
}))

// BE handoff 24 §3 (T2b): CASH counter payments send the user's OPEN cash session. The shared
// POS source (useCashSaleSession) is faked: `cashSessions` are the own + OPEN rows it offers.
const openSession = (id: string): CashSession => ({
  id,
  tenantId: 'tenant-1',
  registerId: 'reg-1',
  status: 'OPEN',
  cashierUserId: 'user-1',
  openingCents: 0,
  frozenAt: null,
  drawerReleasedAt: null,
  blind: false,
})
const cashSessions = ref<CashSession[]>([openSession('sess-1')])
const cashCanRead = ref(true)
const cashFetching = ref(false)
const cashSelectedId = ref<string | null>(null)
const cashRevalidate = () => cashSessions.value.some((session) => session.id === cashSelectedId.value)
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({
    canReadSessions: computed(() => cashCanRead.value),
    availableSessions: computed(() => (cashCanRead.value ? cashSessions.value : [])),
    selectedId: cashSelectedId,
    isSelectionEligible: computed(() => cashRevalidate()),
    page: computed(() => 1),
    pageSize: computed(() => 25),
    total: computed(() => cashSessions.value.length),
    pageCount: computed(() => 1),
    isFetching: computed(() => cashFetching.value),
    isError: computed(() => false),
    selectSession: (id: string | null) => { cashSelectedId.value = id || null },
    clearSelection: () => { cashSelectedId.value = null },
    isSelectionScopeCurrent: () => cashSelectedId.value !== null,
    revalidateSelection: cashRevalidate,
    setPage: vi.fn(),
    refetch: vi.fn(),
  }),
}))

// Live check D2: only a user who can open a till (create:CashSession) is sent to Caja.
const cashCanOpen = ref(true)
vi.mock('@/features/POS/cash-register/composables/useCashAccess', () => ({
  useCashAccess: () => ({ canOpenSession: computed(() => cashCanOpen.value) }),
}))

// Live check D3: the picker labels each till by its register name.
vi.mock('../../composables/useCashRegisterNames', () => ({
  useCashRegisterNames: () => computed(() => ({ 'reg-1': 'Caja Principal' })),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ params: {} }),
  RouterLink: { template: '<a><slot /></a>' },
}))

// Nuxt UI v4 components resolve to internal names WITHOUT the `U` prefix
// (e.g. <USlideover> → `Slideover`, <UButton> → `Button`). VTU matches stubs by
// that resolved name, so stubs must be keyed by the un-prefixed name. We register
// both keys (prefixed + un-prefixed) so the stub applies regardless. The Slideover
// stub renders the named #content slot that holds the entire modal body.
const stubDefs = {
  Slideover: {
    props: ['open'],
    emits: ['update:open'],
    template: '<div v-if="open"><slot name="content" /></div>',
  },
  Button: {
    props: ['disabled', 'loading', 'icon', 'color', 'variant'],
    emits: ['click'],
    template: '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Icon: {
    props: ['name'],
    template: '<span :data-icon="name" />',
  },
  Badge: {
    props: ['color', 'variant', 'size'],
    template: '<span><slot /></span>',
  },
  Separator: {
    template: '<hr />',
  },
  FormField: {
    props: ['label', 'error'],
    template: '<div><label>{{ label }}</label><slot /><p v-if="error" class="text-error">{{ error }}</p></div>',
  },
  InputNumber: {
    props: ['modelValue', 'min', 'step', 'disabled', 'formatOptions', 'color', 'variant'],
    emits: ['update:modelValue'],
    template: '<input type="number" v-bind="$attrs" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" />',
  },
  Input: {
    props: ['modelValue', 'placeholder', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input v-bind="$attrs" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
} as const

const stubs = {
  ...Object.fromEntries(
    Object.entries(stubDefs).flatMap(([name, def]) => [
      [name, def],
      [`U${name}`, def],
    ]),
  ),
  // The real money field (over the Input stub), so the typed text is parsed.
  HfMoneyInput: false,
}


function mountModal(props: Record<string, unknown> = {}) {
  return mount(DebtPaymentModal, {
    props: { open: true, saleId: 'sale-1', debtCents: 20000, ...props },
    global: { stubs, renderStubDefaultSlot: true },
    shallow: true,
  })
}

type Submitted = { payload: Record<string, unknown>; idempotencyKey: string }
const submitted = () => submitSafeMock.mock.calls.map((call) => call[0] as Submitted)

beforeEach(() => {
  submitSafeMock.mockReset()
  submitSafeMock.mockResolvedValue(undefined)
  resetErrorMock.mockReset()
  isSubmittingRef.value = false
  externalErrorCodeRef.value = null
  shouldCloseRef.value = false
  catalogClearSignalRef.value = 0
  storeCreditErrorRef.value = null
  projectionData.value = []
  cashSessions.value = [openSession('sess-1')]
  cashCanRead.value = true
  cashFetching.value = false
  cashSelectedId.value = null
})

describe('DebtPaymentModal — store credit tile', () => {
  it('shows «Saldo a favor · $X disponible» with a balance > 0', () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 12500 })
    const tile = wrapper.get('[data-testid="payment-method-tile-store_credit"]')
    expect(tile.text()).toContain('Saldo a favor · $125.00 disponible')
  })

  it.each([[{ storeCreditBalanceCents: 0 }], [{}], [{ storeCreditBalanceCents: null }]])('no tile with %j', (props) => {
    const wrapper = mountModal(props)
    expect(wrapper.find('[data-testid="payment-method-tile-store_credit"]').exists()).toBe(false)
  })
})

describe('DebtPaymentModal — store credit amount and body', () => {
  it('enters with min(saldo, deuda) and goes alone without cashSessionId nor paymentMethodId', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 50000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    expect((wrapper.get('[data-testid="payment-amount-0"]').element as HTMLInputElement).value).toBe('200.00')
    expect(wrapper.find('[data-testid="payment-reference-0"]').exists()).toBe(false)
    await wrapper.get('[data-testid="confirm-debt-payment"]').trigger('click')
    await flushPromises()
    expect(submitted()[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 20000 }] })
  })

  it('combines with cash: store credit first, cash takes what is left, cash goes to the till', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 5000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await wrapper.get('[data-testid="payment-method-tile-cash"]').trigger('click')
    expect((wrapper.get('[data-testid="payment-amount-1"]').element as HTMLInputElement).value).toBe('150.00')
    await wrapper.get('[data-testid="confirm-debt-payment"]').trigger('click')
    await flushPromises()
    expect(submitted()[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 5000 },
        { method: 'cash', amountCents: 15000 },
      ],
      cashSessionId: 'sess-1',
    })
  })

  it('blocks an amount over the balance', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 5000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await wrapper.get('[data-testid="payment-amount-0"]').setValue('60')
    await wrapper.get('[data-testid="payment-amount-0"]').trigger('blur')
    expect(wrapper.get('[data-testid="debt-store-credit-error-0"]').text()).toBe('El saldo a favor disponible es $50.00.')
    expect(wrapper.get('[data-testid="confirm-debt-payment"]').attributes('disabled')).toBeDefined()
  })

  it('blocks an amount over what the other non-cash methods leave (no change)', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 50000 })
    await wrapper.get('[data-testid="payment-method-tile-card_debit"]').trigger('click')
    await wrapper.get('[data-testid="payment-amount-0"]').setValue('150')
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    expect((wrapper.get('[data-testid="payment-amount-1"]').element as HTMLInputElement).value).toBe('50.00')
    await wrapper.get('[data-testid="payment-amount-1"]').setValue('80')
    expect(wrapper.get('[data-testid="debt-store-credit-error-1"]').text()).toBe('El saldo a favor no da cambio: usa hasta $50.00.')
    expect(wrapper.get('[data-testid="confirm-debt-payment"]').attributes('disabled')).toBeDefined()
  })

  it('a server STORE_CREDIT_INSUFFICIENT {availableCents} is shown and becomes the new cap', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 5000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    storeCreditErrorRef.value = { code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 }
    await flushPromises()
    expect(wrapper.get('[data-testid="debt-store-credit-refusal"]').text()).toBe('El saldo a favor disponible es $30.00.')
    expect(wrapper.get('[data-testid="payment-method-tile-store_credit"]').text()).toContain('$30.00 disponible')
    expect(wrapper.get('[data-testid="debt-store-credit-error-0"]').text()).toBe('El saldo a favor disponible es $30.00.')
  })

  it.each([
    [{ code: 'STORE_CREDIT_CUSTOMER_REQUIRED' } as StoreCreditError, 'Para cobrar con saldo a favor, asigna un cliente a la venta.'],
    [{ code: 'PAYMENT_METHOD_NOT_SUPPORTED' } as StoreCreditError, 'Ese método de pago no se acepta aquí. Quítalo e intenta de nuevo.'],
  ])('shows %j', async (error, message) => {
    const wrapper = mountModal({ storeCreditBalanceCents: 5000 })
    storeCreditErrorRef.value = error
    await flushPromises()
    expect(wrapper.get('[data-testid="debt-store-credit-refusal"]').text()).toBe(message)
  })
})

describe('DebtPaymentModal — bodies without store credit stay the same', () => {
  it.each([[{ storeCreditBalanceCents: 12500 }], [{}]])('cash alone with %j', async (props) => {
    const wrapper = mountModal(props)
    await wrapper.get('[data-testid="payment-method-tile-cash"]').trigger('click')
    await wrapper.get('[data-testid="confirm-debt-payment"]').trigger('click')
    await flushPromises()
    expect(JSON.stringify(submitted()[0]!.payload)).toBe(
      JSON.stringify({ payments: [{ method: 'cash', amountCents: 20000 }], cashSessionId: 'sess-1' }),
    )
  })
})
