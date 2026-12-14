// linked-customers T3b (handoff 76 §9.7; Risk item 1, money): «Registrar pago» (abono) with store credit
// of linked branches. With `linkedStoreCredit` the entry shows each branch (this one first), fills this
// branch first, never more than a branch's available nor the debt, and sends one part per branch
// (`sourceTenantId` only for the others). A linked refusal is said in the sheet, lowers that branch's
// available and is never re-sent; the next confirm goes with a new key. Without it the body is
// byte-identical to main. One click, one request. Harness of DebtPaymentModal.storeCredit.spec.ts.
import { computed, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DebtPaymentModal from '../DebtPaymentModal.vue'
import type { ActivePaymentMethodProjection } from '../../interfaces/sale.types'
import type { StoreCreditError } from '@/core/shared/payments/storeCredit'
import type { LinkedStoreCreditError } from '@/core/shared/components/payments/linkedStoreCredit'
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
const linkedErrorRef = ref<LinkedStoreCreditError | null>(null)
const debtOptions = vi.hoisted(() => ({ last: null as null | { linkedSources?: () => unknown } }))

vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: (_saleId: string, options: { linkedSources?: () => unknown }) => ((debtOptions.last = options), {
    submitSafe: submitSafeMock,
    isSubmitting: computed(() => isSubmittingRef.value),
    externalErrorCode: externalErrorCodeRef,
    shouldClose: shouldCloseRef,
    resetError: resetErrorMock,
    catalogClearSignal: catalogClearSignalRef,
    storeCreditError: storeCreditErrorRef,
    linkedStoreCreditError: linkedErrorRef,
  }),
}))

let keySeq = 0
vi.mock('../../utils/idempotency.utils', () => ({
  newIdempotencyKey: vi.fn(() => `key-${++keySeq}`),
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
  StoreCreditSourcesField: false,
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
  linkedErrorRef.value = null
  debtOptions.last = null
  projectionData.value = []
  cashSessions.value = [openSession('sess-1')]
  cashCanRead.value = true
  cashFetching.value = false
  cashSelectedId.value = null
})

const LINKED = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
  ],
}
const source = (wrapper: ReturnType<typeof mountModal>, tenantId: string) => wrapper.find(`input[data-testid="store-credit-source-${tenantId}"]`)
async function typeSource(wrapper: ReturnType<typeof mountModal>, tenantId: string, value: string) {
  await source(wrapper, tenantId).setValue(value)
  await source(wrapper, tenantId).trigger('blur')
  await flushPromises()
}
const confirm = (wrapper: ReturnType<typeof mountModal>) => wrapper.get('[data-testid="confirm-debt-payment"]')

describe('DebtPaymentModal — without linkedStoreCredit (byte-identical to main)', () => {
  it.each([undefined, null])('linkedStoreCredit %s: store credit alone and with cash; no sources handed to the composable', async (linked) => {
    const wrapper = mountModal({ storeCreditBalanceCents: 5000, linkedStoreCredit: linked })
    expect(debtOptions.last?.linkedSources?.()).toBeNull()
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    expect(wrapper.find('[data-testid="store-credit-sources"]').exists()).toBe(false)
    await wrapper.get('[data-testid="payment-method-tile-cash"]').trigger('click')
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(submitted()[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 5000 },
        { method: 'cash', amountCents: 15000 },
      ],
      cashSessionId: 'sess-1',
    })
  })
})

// L15-L5: transfer, card «crédito», a partial abono (the rest stays on account) and a split, with and
// without `linkedStoreCredit`; each body pinned as main sends it (captured by running these scenarios
// against main's DebtPaymentModal.vue). The block changes nothing when store credit is not used.
describe('DebtPaymentModal — transfer, credit card, partial and split stay as on main (L15-L5)', () => {
  const MAIN_BODIES: Record<string, unknown> = {
    transfer: { payments: [{ method: 'transfer', amountCents: 20000, reference: 'SPEI-778' }] },
    cardCredit: { payments: [{ method: 'card_credit', amountCents: 20000 }] },
    partial: { payments: [{ method: 'cash', amountCents: 5000 }], cashSessionId: 'sess-1' },
    split: {
      payments: [
        { method: 'cash', amountCents: 8000 },
        { method: 'transfer', amountCents: 12000, reference: 'SPEI-778' },
      ],
      cashSessionId: 'sess-1',
    },
  }

  async function scenario(name: string, linked: unknown) {
    submitSafeMock.mockClear()
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: linked })
    if (name === 'transfer') {
      await wrapper.get('[data-testid="payment-method-tile-transfer"]').trigger('click')
      await wrapper.get('[data-testid="payment-reference-0"]').setValue('SPEI-778')
    } else if (name === 'cardCredit') {
      await wrapper.get('[data-testid="payment-method-tile-card_credit"]').trigger('click')
    } else if (name === 'partial') {
      await wrapper.get('[data-testid="payment-method-tile-cash"]').trigger('click')
      await wrapper.get('[data-testid="payment-amount-0"]').setValue('50')
      await wrapper.get('[data-testid="payment-amount-0"]').trigger('blur')
    } else {
      await wrapper.get('[data-testid="payment-method-tile-cash"]').trigger('click')
      await wrapper.get('[data-testid="payment-amount-0"]').setValue('80')
      await wrapper.get('[data-testid="payment-amount-0"]').trigger('blur')
      await wrapper.get('[data-testid="payment-method-tile-transfer"]').trigger('click')
      await wrapper.get('[data-testid="payment-amount-1"]').setValue('120')
      await wrapper.get('[data-testid="payment-amount-1"]').trigger('blur')
      await wrapper.get('[data-testid="payment-reference-1"]').setValue('SPEI-778')
    }
    await flushPromises()
    await confirm(wrapper).trigger('click')
    await flushPromises()
    const body = submitted()[0]?.payload
    wrapper.unmount()
    return body
  }

  it.each(['transfer', 'cardCredit', 'partial', 'split'])('%s: the same body without the block, with null and with it', async (name) => {
    for (const linked of [undefined, null, LINKED]) {
      expect(await scenario(name, linked)).toEqual(MAIN_BODIES[name])
    }
  })
})

describe('DebtPaymentModal — store credit from linked branches', () => {
  it('fills this branch first, then the next; one part per branch; the sources reach the composable', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, debtCents: 30000 })
    expect((debtOptions.last?.linkedSources?.() as Array<{ tenantId: string }>).map((s) => s.tenantId)).toEqual(['norte', 'centro'])
    expect(wrapper.get('[data-testid="payment-method-tile-store_credit"]').text()).toContain('$520.00')
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    expect((source(wrapper, 'norte').element as HTMLInputElement).value).toBe('170.00')
    expect((source(wrapper, 'centro').element as HTMLInputElement).value).toBe('130.00')
    expect(wrapper.get('[data-testid="store-credit-parts"]').text()).toContain('Saldo a favor · Sucursal Centro $130.00')
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(submitted()).toHaveLength(1)
    expect(submitted()[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 17000 },
        { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
      ],
    })
  })

  it('never more than a branch available nor the debt', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, debtCents: 30000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await typeSource(wrapper, 'centro', '360')
    expect(wrapper.get('[data-testid="store-credit-source-error-centro"]').text()).toContain('Sucursal Centro tiene $350.00 disponibles.')
    expect(confirm(wrapper).attributes('disabled')).toBeDefined()
    await typeSource(wrapper, 'centro', '300')
    expect(wrapper.find('[data-testid="store-credit-source-error-centro"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="debt-store-credit-error-0"]').text()).toContain('no da cambio')
    expect(confirm(wrapper).attributes('disabled')).toBeDefined()
  })

  it('a linked refusal is said, lowers that branch, is never re-sent, and the next confirm has a new key', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, debtCents: 30000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await confirm(wrapper).trigger('click')
    await flushPromises()
    linkedErrorRef.value = {
      code: 'STORE_CREDIT_INSUFFICIENT', tenantId: 'centro', availableCents: 9000,
      message: 'Sucursal Centro ya no tiene ese saldo a favor: tiene $90.00 disponibles. Ajusta el monto y vuelve a confirmar.',
    }
    await flushPromises()
    expect(wrapper.get('[data-testid="debt-linked-store-credit-refusal"]').text()).toContain('Sucursal Centro ya no tiene ese saldo a favor')
    expect(wrapper.get('[data-testid="store-credit-source-error-centro"]').text()).toContain('Sucursal Centro tiene $90.00 disponibles.')
    expect(confirm(wrapper).attributes('disabled')).toBeDefined()
    expect(submitted()).toHaveLength(1)
    await typeSource(wrapper, 'centro', '90')
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(submitted()).toHaveLength(2)
    expect(submitted()[1]!.idempotencyKey).not.toBe(submitted()[0]!.idempotencyKey)
  })

  it('a 409 conflict: said, no resend; confirming again (unchanged) goes with a new key', async () => {
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, debtCents: 30000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await confirm(wrapper).trigger('click')
    await flushPromises()
    linkedErrorRef.value = { code: 'CONCURRENT_UPDATE_CONFLICT', message: 'Otra operación usó el saldo a favor de este cliente al mismo tiempo. No se cobró nada: revisa los saldos y vuelve a confirmar.' }
    await flushPromises()
    expect(wrapper.get('[data-testid="debt-linked-store-credit-refusal"]').text()).toContain('No se cobró nada')
    expect(submitted()).toHaveLength(1)
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(submitted()).toHaveLength(2)
    expect(submitted()[1]!.idempotencyKey).not.toBe(submitted()[0]!.idempotencyKey)
  })
})

describe('DebtPaymentModal — one click, one request', () => {
  it('a double click while the request is pending sends one', async () => {
    let finish!: (value: unknown) => void
    submitSafeMock.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const wrapper = mountModal({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, debtCents: 10000 })
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    const button = confirm(wrapper).element as HTMLButtonElement
    button.click()
    button.click()
    await flushPromises()
    expect(submitSafeMock).toHaveBeenCalledTimes(1)
    finish(undefined)
    await flushPromises()
  })
})
