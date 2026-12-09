// reserved-stock T2 (handoff 70 §8.1–§8.2) — risk item 2. The REAL manager dialog and the REAL drafts
// composable run against a mocked http layer: a charge answered 409 STOCK_RESERVED_FOR_DEFERRED_SALE
// explains itself, and with pinOverrideAllowed the charge is re-sent with `reservedStockApproval`.
// After success and failure no PIN remains in the axios error nor in the mutation cache.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type ComponentMountingOptions, type VueWrapper } from '@vue/test-utils'
import { inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'
import { http } from '@/core/shared/api/http'

const PIN = '4321'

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
const unpriced: Sale['items'][number] = {
  id: 'item-z',
  productId: 'prod-z',
  variantId: 'var-z',
  productName: 'Arnés Acolchado para Paseo',
  variantName: 'Mediano',
  quantity: 1,
  unitPriceCents: 0,
  unitPriceCurrency: 'MXN',
}

let serverDrafts: Sale[] = []
const draft = (items: Sale['items'], totalCents: number): Sale => ({
  id: 'sale-1',
  userId: 'u-me',
  status: 'DRAFT',
  items,
  totalCents,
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
    props: ['activeDraft'],
    emits: ['charge-click'],
    setup() {
      return { zp: inject(SALE_LINE_ZERO_PRICE_KEY, null) }
    },
    template:
      '<div>' +
      '<p data-testid="zp-states">{{ zp && activeDraft ? activeDraft.items.map((i) => i.id + ":" + zp.lineState(activeDraft.id, i).kind).join("|") : "" }}</p>' +
      '<button data-testid="zp-request-z" @click="zp.requestApproval(activeDraft.id, activeDraft.items.find((i) => i.id === \'item-z\'))">r</button>' +
      '<button data-testid="zp-gift-1" @click="zp.requestGift(activeDraft.id, activeDraft.items.find((i) => i.id === \'item-1\'))">g</button>' +
      '<button data-testid="charge-click" @click="$emit(\'charge-click\')">c</button>' +
      '</div>',
  },
  PaymentModal: {
    props: ['open', 'saleId', 'totalCents'],
    emits: ['submit'],
    template:
      '<div><p data-testid="payment-open">{{ open }}</p><button data-testid="submit-charge" @click="$emit(\'submit\', { saleId, payload: { method: \'cash\', amountCents: totalCents }, idempotencyKey: \'idem-1\' })">s</button></div>',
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

async function mountView(items: Sale['items'], totalCents: number) {
  serverDrafts = [draft(items, totalCents)]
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

async function approveInDialog(wrapper: VueWrapper, approverId: string, pin: string, confirm: string) {
  await flushPromises()
  await wrapper.get(`[data-testid="approver-${approverId}"]`).trigger('click')
  await wrapper.get('[data-testid="approval-pin"]').setValue(pin)
  // The $0.00 step requires a reason; the reserved-stock and credit steps have no reason field.
  if (wrapper.find('[data-testid="approval-reason"]').exists()) {
    await wrapper.get('[data-testid="approval-reason"]').setValue('Cortesía')
  }
  await wrapper.findAll('button').find((b) => b.text() === confirm)!.trigger('click')
  await flushPromises()
}


function mutationCacheText(): string {
  return JSON.stringify(
    queryClient.getMutationCache().getAll().map((mutation) => ({
      variables: mutation.state.variables,
      error: mutation.state.error ? { ...(mutation.state.error as object) } : null,
    })),
  )
}

function expectNoPin(text: string) {
  // The cache must really hold the retry being checked (an empty cache proves nothing): the mutation
  // whose payload carried `reservedStockApproval` keeps it, with the PIN blanked (verify finding 4).
  const retries = queryClient.getMutationCache().getAll()
    .map((mutation) => mutation.state.variables as { payload?: { reservedStockApproval?: { pin: string } } } | undefined)
    .filter((variables) => variables?.payload?.reservedStockApproval)
  expect(retries.length).toBeGreaterThan(0)
  for (const retry of retries) expect(retry!.payload!.reservedStockApproval!.pin).toBe('')
  expect(text).not.toContain(PIN)
}

const dialogOpen = (wrapper: VueWrapper) => wrapper.find('[data-testid="manager-approval"]').exists()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(http.get).mockImplementation(async (url: string) => {
    if (url === '/sales/drafts') return { data: serverDrafts }
    return { data: { variants: [], mainImage: null } }
  })
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
  localStorage.clear()
})


const RESERVED_409 = (pinOverrideAllowed: boolean, body: unknown) =>
  axiosFailure(409, {
    statusCode: 409, error: 'STOCK_RESERVED_FOR_DEFERRED_SALE', message: 'STOCK_RESERVED_FOR_DEFERRED_SALE',
    available: 2, reservedForDeferredSales: 8, pinOverrideAllowed,
  }, body)

const CHARGED = {
  saleId: 'sale-1', folio: 'A-202612-000050', subtotalCents: 10000, discountCents: 0, totalCents: 10000, paidCents: 10000,
  debtCents: 0, changeDueCents: 0, paymentStatus: 'PAID', confirmedAt: '2026-12-09T18:00:00.000Z',
}

async function charge(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="charge-click"]').trigger('click')
  await wrapper.get('[data-testid="submit-charge"]').trigger('click')
  await flushPromises()
}

const toastTexts = () => JSON.stringify(addToast.mock.calls)

describe('charge over stock reserved for deferred sales', () => {
  it('BLOCK: explains the figures, opens no manager step and sends nothing else', async () => {
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      throw RESERVED_409(false, body)
    })
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(dialogOpen(wrapper)).toBe(false)
    expect(toastTexts()).toContain('Solo hay 2 disponibles; 8 están apartados para ventas por entregar.')
    expect(toastTexts()).not.toContain('STOCK_RESERVED_FOR_DEFERRED_SALE')
  })

  it('ALLOW_WITH_PIN: the manager approves and the SAME charge goes again with reservedStockApproval, under a new key', async () => {
    const sent: Array<{ body: unknown; key: unknown }> = []
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown, config?: unknown) => {
      const headers = (config as { headers?: Record<string, string> } | undefined)?.headers
      sent.push({ body: JSON.parse(JSON.stringify(body)), key: headers?.['Idempotency-Key'] })
      if (sent.length === 1) throw RESERVED_409(true, body)
      return { data: CHARGED }
    })
    const { loadApprovers } = await import('../../api/approval.api')
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)

    expect(dialogOpen(wrapper)).toBe(true)
    expect(vi.mocked(loadApprovers)).toHaveBeenCalledWith('RESERVED_STOCK')
    expect(wrapper.text()).toContain('Solo hay 2 disponibles; 8 están apartados para ventas por entregar.')
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(sent).toHaveLength(2)
    expect(sent[1]!.body).toEqual({
      method: 'cash',
      amountCents: 10000,
      reservedStockApproval: { approverUserId: 'mgr-1', pin: PIN },
    })
    expect(sent[1]!.key).toBeTruthy()
    expect(sent[1]!.key).not.toBe(sent[0]!.key)
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000050')
    expect(toastTexts()).toContain('quedó con faltante de stock')
    expectNoPin(mutationCacheText())
    expect(toastTexts()).not.toContain(PIN)
  })

  it('a wrong PIN stays in the dialog and leaves no PIN in the axios error nor the mutation cache', async () => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      if (vi.mocked(http.post).mock.calls.length === 1) throw RESERVED_409(true, body)
      failure = axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)
      throw failure
    })
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(http.post).toHaveBeenCalledTimes(2)
    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('PIN incorrecto')
    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
  })

  it('when the deferred sales no longer cover it, the dialog closes and says why (nothing charged)', async () => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      failure = RESERVED_409(true, body)
      throw failure
    })
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    addToast.mockClear()
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(http.post).toHaveBeenCalledTimes(2)
    expect(dialogOpen(wrapper)).toBe(false)
    expect(toastTexts()).toContain('Solo hay 2 disponibles')
    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
  })
})
