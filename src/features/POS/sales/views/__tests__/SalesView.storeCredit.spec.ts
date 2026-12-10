// bot-cancellations-refunds T6 (handoff 74 §7, §8.4, §11): the draft customer's «Saldo a favor» reaches
// the charge sheet, and the store-credit refusals of the charge explain themselves in the sheet, reload
// the drafts (the balance changed) and the retry goes with a new key. Harness of
// SalesView.customerCredit.spec.ts (real drafts composable over a mocked http layer).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type ComponentMountingOptions, type VueWrapper } from '@vue/test-utils'
import { inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'
import { http } from '@/core/shared/api/http'


const addToast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: addToast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: addToast }) }
})

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => ref('tenant-1') }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
    userCan: () => true,
    currentTenantId: 'tenant-1',
  }),
}))
vi.mock('../../api/approval.api', () => ({
  loadApprovers: vi.fn(async (_purpose?: string) => ({
    source: 'approvers',
    approvers: [
      { id: 'mgr-1', name: 'Gerente Uno', hasPin: true, lockedUntil: null },
      { id: 'mgr-2', name: 'Gerente Dos', hasPin: true, lockedUntil: null },
    ],
  })),
}))
vi.mock('../../composables/useApplicablePromotions', () => ({
  useApplicablePromotions: () => ({
    data: ref({ saleId: 'sale-1', promotions: [] }),
    isPending: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useDraftLinePets', () => ({
  useDraftLinePets: () => ({ pets: ref([]), canReadPets: ref(false), setLinePet: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../../composables/useDraftCustomerAssignment', () => ({
  useDraftCustomerAssignment: () => ({
    assignCustomer: vi.fn(),
    unassignCustomer: vi.fn(),
    clearShippingAddress: vi.fn(),
    isPending: ref(false),
  }),
}))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: vi.fn() }) }
})

const priced: Sale['items'][number] = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'A',
  variantName: null,
  quantity: 1,
  unitPriceCents: 10000,
  unitPriceCurrency: 'MXN',
}

let serverDrafts: Sale[] = []
const CUSTOMER = { id: 'c-1', firstName: 'Ana', lastName: 'López', storeCreditBalanceCents: 12500 }
const CREDIT_BLOCK = {
  enabled: true, limitCents: 10000, days: 15, note: null, openDebtCents: 5000, overdueDebtCents: 0,
  availableCents: 5000, source: 'BRANCH',
}
const draft = (items: Sale['items'], totalCents: number, customer: Sale['customer'] = CUSTOMER): Sale => ({
  id: 'sale-1',
  userId: 'u-me',
  status: 'DRAFT',
  items,
  totalCents,
  customer,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
})

/** An axios-like rejection that keeps the serialized request, like axios does. */
function axiosFailure(status: number, data: Record<string, unknown>, body: unknown) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data },
    config: { data: JSON.stringify(body) },
  })
}

const buttonStub = {
  props: ['label', 'disabled', 'loading'],
  emits: ['click'],
  template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const inputStub = {
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
type Stubs = NonNullable<NonNullable<ComponentMountingOptions<typeof SalesView>['global']>['stubs']>
const stubs: Record<string, Exclude<Stubs, string[]>[string]> = {
  UModal: { props: ['title', 'description'], template: '<div data-testid="modal"><p>{{ description }}</p><slot name="body" /><slot name="footer" /></div>' },
  UButton: buttonStub,
  UInput: inputStub,
  // Like Nuxt's field: the #error slot renders under the input when there is an error (the approval dialog's PIN error).
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><div v-if="typeof error === \'string\' && error"><slot name="error" :error="error">{{ error }}</slot></div></div>' },
  UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' },
  UIcon: true,
  USkeleton: true,
  ProductSearchPanel: true,
  SalesTabsStrip: true,
  VariantPickerModal: true,
  PromotionCapacityRequoteModal: true,
  PaymentSuccessModal: { props: ['folio'], template: '<div data-testid="success">{{ folio }}</div>' },
  AssignCustomerSlideover: true,
  SaleToQuotationModal: true,
  OrderWorkspace: true,
  OrderSummaryPanel: true,
  EmptyState: true,
  ConfirmModal: true,
  PromotionRemovalDialog: true,
  GlobalDiscountModal: true,
  AppResponsiveDrawer: true,
  ActiveSalePanel: {
    name: 'ActiveSalePanel',
    props: ['activeDraft', 'customerCredit'],
    emits: ['charge-click'],
    setup() {
      return { zp: inject(SALE_LINE_ZERO_PRICE_KEY, null) }
    },
    template:
      '<div>' +
      '<button data-testid="charge-click" @click="$emit(\'charge-click\')">c</button>' +
      '<p data-testid="panel-credit">{{ customerCredit ? customerCredit.limitCents + "/" + customerCredit.availableCents : "none" }}</p>' +
      '</div>',
  },
  // The sheet mints its key from the fresh-key signal, like the real one (handoff 52 §2).
  PaymentModal: {
    props: ['open', 'saleId', 'totalCents', 'externalError', 'freshKeySignal', 'customerCredit', 'creditDaysSource', 'storeCreditBalanceCents'],
    emits: ['submit'],
    template:
      '<div><p data-testid="payment-open">{{ open }}</p><p data-testid="payment-error">{{ externalError }}</p>' +
      '<p data-testid="payment-store-credit">{{ storeCreditBalanceCents }}</p>' +
      '<button data-testid="submit-charge" @click="$emit(\'submit\', { saleId, payload: { payments: [{ method: \'store_credit\', amountCents: 5000 }] }, idempotencyKey: \'idem-\' + (freshKeySignal ?? 0) })">s</button></div>',
  },
}

Object.assign(stubs, {
  Modal: stubs.UModal,
  Button: stubs.UButton,
  Input: stubs.UInput,
  FormField: stubs.UFormField,
  Alert: stubs.UAlert,
  Icon: stubs.UIcon,
  Skeleton: stubs.USkeleton,
})

let queryClient: QueryClient
const mounted: VueWrapper[] = []

async function mountView(items: Sale['items'], totalCents: number, customer: Sale['customer'] = CUSTOMER) {
  serverDrafts = [draft(items, totalCents, customer)]
  localStorage.setItem('pos:active-tab', 'sale-1')
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = mount(SalesView, {
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}


beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(http.get).mockImplementation(async (url: string) => {
    if (url === '/sales/drafts') return { data: serverDrafts }
    if (url === '/customers/c-1') {
      return { data: { id: 'c-1', firstName: 'Ana', lastName: 'López', createdAt: '', updatedAt: '', credit: CREDIT_BLOCK, creditDays: null } }
    }
    return { data: { variants: [], mainImage: null } }
  })
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
  localStorage.clear()
})

type Sent = { body: Record<string, unknown>; idem: unknown }
function recordPosts(answer: (call: number, body: unknown) => unknown): Sent[] {
  const sent: Sent[] = []
  vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown, config?: unknown) => {
    const headers = (config as { headers?: Record<string, string> } | undefined)?.headers ?? {}
    sent.push({ body: JSON.parse(JSON.stringify(body)), idem: headers['Idempotency-Key'] })
    const result = answer(sent.length, body)
    if (result instanceof Error) throw result
    return { data: result }
  })
  return sent
}

async function charge(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="charge-click"]').trigger('click')
  await wrapper.get('[data-testid="submit-charge"]').trigger('click')
  await flushPromises()
}

const draftReads = () => vi.mocked(http.get).mock.calls.filter(([url]) => url === '/sales/drafts').length

describe('store credit in the POS charge (handoff 74 §7, §8.4)', () => {
  it('hands the draft customer\'s balance to the sheet; 0 without customer or field', async () => {
    const wrapper = await mountView([priced], 10000)
    expect(wrapper.get('[data-testid="payment-store-credit"]').text()).toBe('12500')
    mounted.splice(0).forEach((w) => w.unmount())

    const without = await mountView([priced], 10000, null)
    expect(without.get('[data-testid="payment-store-credit"]').text()).toBe('0')
    mounted.splice(0).forEach((w) => w.unmount())

    const noField = await mountView([priced], 10000, { id: 'c-1', firstName: 'Ana', lastName: 'López' } as Sale['customer'])
    expect(noField.get('[data-testid="payment-store-credit"]').text()).toBe('0')
  })

  it('STORE_CREDIT_INSUFFICIENT {availableCents}: message in the open sheet, drafts reloaded, new key on retry', async () => {
    const sent = recordPosts((_n, body) =>
      axiosFailure(422, { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 }, body),
    )
    const wrapper = await mountView([priced], 10000)
    const readsBefore = draftReads()
    await charge(wrapper)
    expect(sent[0]!.body).toEqual({ payments: [{ method: 'store_credit', amountCents: 5000 }] })
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe('El saldo a favor disponible es $30.00.')
    expect(draftReads()).toBeGreaterThan(readsBefore)
    expect(JSON.stringify(addToast.mock.calls)).not.toContain('STORE_CREDIT')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent[1]!.idem).not.toBe(sent[0]!.idem)
  })

  it('STORE_CREDIT_CUSTOMER_REQUIRED asks for a customer', async () => {
    recordPosts((_n, body) => axiosFailure(422, { statusCode: 422, error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }, body))
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe(
      'Para cobrar con saldo a favor, asigna un cliente a la venta.',
    )
  })

  // T11 (doc 74 «Diferencias (T4)» 4).
  it.each([
    [{ statusCode: 422, error: 'STORE_CREDIT_EXCEEDS_TOTAL', totalCents: 10000, details: { totalCents: 10000 } }, 'El saldo a favor no puede pasar del total a cobrar ($100.00).'],
    [{ statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000, details: { availableCents: 3000 } }, 'El saldo a favor disponible es $30.00.'],
    [{ statusCode: 422, error: 'PAYMENT_METHOD_NOT_SUPPORTED' }, 'Ese método de pago no se acepta aquí. Quítalo e intenta de nuevo.'],
  ])('%j explains in the open sheet', async (data, message) => {
    recordPosts((_n, body) => axiosFailure(422, data, body))
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe(message)
  })

  // Verify finding 1: a charge that spent store credit refreshes the customer readings even without debt.
  it('a successful charge with store credit refreshes the customer detail and its movements', async () => {
    recordPosts(() => ({
      saleId: 'sale-1', folio: 'A-202612-000060', subtotalCents: 10000, discountCents: 0, totalCents: 10000, paidCents: 10000,
      debtCents: 0, changeDueCents: 0, paymentStatus: 'PAID', confirmedAt: '2026-12-10T18:00:00.000Z',
    }))
    const wrapper = await mountView([priced], 10000)
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await charge(wrapper)
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toEqual(expect.arrayContaining([['customers', 'tenant-1', 'detail', 'c-1'], ['customer-store-credit', 'tenant-1', 'c-1']]))
  })
})
