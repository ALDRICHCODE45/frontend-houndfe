// bot-cancellations-refunds T11 verify finding 1 (doc 74 «Diferencias (T4)» 5): «Registrar pago» with store
// credit answers `storeCreditBalanceCents` (the balance left). The cached customer that feeds the sheet
// takes it at once and refreshes, so the NEXT sheet suggests from the new balance. Real useDebtPayment;
// only the http layer (saleApi), the cash session and the catalog are faked.
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DebtPaymentModal from '../DebtPaymentModal.vue'
import type { ActivePaymentMethodProjection } from '../../interfaces/sale.types'
import { QueryClient, VueQueryPlugin, useQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { storeCreditBalanceOf } from '@/core/shared/payments/storeCredit'
import type { CashSession } from '@/features/POS/cash-register/interfaces/cash.types'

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


vi.mock('../../api/sale.api', () => ({ saleApi: { registerDebtPayment: vi.fn() } }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => ({ value: 'tenant-1' }) }))
const { addToast } = vi.hoisted(() => ({ addToast: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast.js', () => ({ useToast: () => ({ add: addToast }) }))

import { saleApi } from '../../api/sale.api'

const CUSTOMER_KEY = customerQueryKeys.detail('tenant-1', 'c-1')

beforeEach(() => {
  vi.mocked(saleApi.registerDebtPayment).mockReset()
  projectionData.value = []
  cashSessions.value = [openSession('sess-1')]
  cashCanRead.value = true
  cashFetching.value = false
  cashSelectedId.value = null
})

function mountHost(server: { balance: number }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })
  client.setQueryData(CUSTOMER_KEY, { id: 'c-1', fullName: 'Ana López', storeCreditBalanceCents: 5000 })
  const sheet = reactive({ open: true, saleId: 'sale-1', debtCents: 3000 })
  const Host = defineComponent({
    setup() {
      // The customer page reads its customer like this (useCustomerDetail, staleTime 30 s).
      const customer = useQuery({
        queryKey: CUSTOMER_KEY,
        queryFn: async () => ({ id: 'c-1', fullName: 'Ana López', storeCreditBalanceCents: server.balance }),
        staleTime: 30_000,
      })
      return () =>
        h(DebtPaymentModal, {
          key: sheet.saleId,
          open: sheet.open,
          saleId: sheet.saleId,
          debtCents: sheet.debtCents,
          customerId: 'c-1',
          storeCreditBalanceCents: storeCreditBalanceOf(customer.data.value),
          'onUpdate:open': (value: boolean) => (sheet.open = value),
        })
    },
  })
  const wrapper = mount(Host, {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs, renderStubDefaultSlot: true },
  })
  return { wrapper, sheet, client }
}

describe('«Registrar pago» with store credit → the next sheet uses the new balance', () => {
  it('the response balance updates the cached customer at once and the next tile suggests from it', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockResolvedValue({
      saleId: 'sale-1',
      paidCents: 3000,
      debtCents: 0,
      totalCents: 3000,
      paymentStatus: 'PAID',
      paymentIds: ['p-1'],
      storeCreditAppliedCents: 3000,
      storeCreditBalanceCents: 2000,
    })
    // The server read would say the same; the point is that the sheet does not wait 30 s for it.
    const { wrapper, sheet, client } = mountHost({ balance: 2000 })
    await flushPromises()
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    expect((wrapper.get('[data-testid="payment-amount-0"]').element as HTMLInputElement).value).toBe('30.00')
    await wrapper.get('[data-testid="confirm-debt-payment"]').trigger('click')
    await flushPromises()
    expect(saleApi.registerDebtPayment).toHaveBeenCalledWith(
      'sale-1',
      { payments: [{ method: 'store_credit', amountCents: 3000 }] },
      'key-1',
    )
    expect((client.getQueryData(CUSTOMER_KEY) as { storeCreditBalanceCents: number }).storeCreditBalanceCents).toBe(2000)

    // Another sale of the same customer.
    sheet.saleId = 'sale-2'
    sheet.debtCents = 20000
    sheet.open = true
    await flushPromises()
    const tile = wrapper.get('[data-testid="payment-method-tile-store_credit"]')
    expect(tile.text()).toContain('$20.00 disponible')
    await tile.trigger('click')
    expect((wrapper.get('[data-testid="payment-amount-0"]').element as HTMLInputElement).value).toBe('20.00')
  })

  it('also marks the customer and its store-credit movements stale (refetch)', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockResolvedValue({
      saleId: 'sale-1', paidCents: 3000, debtCents: 0, totalCents: 3000, paymentStatus: 'PAID', paymentIds: ['p-1'],
      storeCreditAppliedCents: 3000, storeCreditBalanceCents: 2000,
    })
    const { wrapper, client } = mountHost({ balance: 2000 })
    client.setQueryData(['customer-store-credit', 'tenant-1', 'c-1', 'movements'], { pages: [], pageParams: [] })
    await flushPromises()
    await wrapper.get('[data-testid="payment-method-tile-store_credit"]').trigger('click')
    await wrapper.get('[data-testid="confirm-debt-payment"]').trigger('click')
    await flushPromises()
    expect(client.getQueryState(['customer-store-credit', 'tenant-1', 'c-1', 'movements'])?.isInvalidated).toBe(true)
  })
})
