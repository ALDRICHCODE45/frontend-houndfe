// linked-customers T3b (handoff 76 §9.7; Risk item 1, money): the POS charge with store credit of
// linked branches. The draft customer's `linkedStoreCredit` reaches the sheet; every refusal (422
// STORE_CREDIT_INSUFFICIENT {tenantId, availableCents}, 409 CONCURRENT_UPDATE_CONFLICT, the source
// refusals) is said in words in the open sheet, the drafts reload (fresh balances), nothing is
// re-sent by itself, and the cashier's next confirm goes with a new key. A success names each
// branch part on the receipt and refreshes the customer readings of every branch and the
// inter-branch report. Harness of SalesView.storeCredit.spec.ts.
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
const memberships = vi.hoisted(() => ({ list: [{ id: 'tenant-1', name: 'Sucursal Norte' }, { id: 'centro', name: 'Sucursal Centro' }] }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
    userCan: () => true,
    currentTenantId: 'tenant-1',
    memberships: memberships.list,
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
const LINKED = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'tenant-1', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
  ],
}
const CUSTOMER = { id: 'c-1', firstName: 'Prueba LC', lastName: 'T3a Dinero', storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED } as Sale['customer']
const LINKED_PAYLOAD = {
  payments: [
    { method: 'store_credit', amountCents: 17000 },
    { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
  ],
}
let sheetPayload: unknown = LINKED_PAYLOAD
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
  PaymentSuccessModal: {
    props: ['folio', 'storeCreditParts'],
    template: '<div data-testid="success">{{ folio }}<p v-for="part in storeCreditParts ?? []" :key="part" data-testid="success-part">{{ part }}</p></div>',
  },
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
    props: ['open', 'saleId', 'totalCents', 'externalError', 'freshKeySignal', 'customerCredit', 'creditDaysSource', 'storeCreditBalanceCents', 'linkedStoreCredit', 'storeCreditRefusal'],
    emits: ['submit'],
    setup: () => ({ payload: () => sheetPayload }),
    template:
      '<div><p data-testid="payment-open">{{ open }}</p><p data-testid="payment-error">{{ externalError }}</p>' +
      '<p data-testid="payment-refusal">{{ storeCreditRefusal ? storeCreditRefusal.tenantId + ":" + storeCreditRefusal.availableCents : "none" }}</p>' +
      '<p data-testid="payment-linked">{{ linkedStoreCredit ? linkedStoreCredit.branches.map((b) => b.tenantId + ":" + b.balanceCents).join(",") : "none" }}</p>' +
      '<button data-testid="submit-charge" @click="$emit(\'submit\', { saleId, payload: payload(), idempotencyKey: \'idem-\' + (freshKeySignal ?? 0) })">s</button></div>',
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
  sheetPayload = LINKED_PAYLOAD
  memberships.list = [{ id: 'tenant-1', name: 'Sucursal Norte' }, { id: 'centro', name: 'Sucursal Centro' }]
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

const SUCCESS = {
  saleId: 'sale-1', folio: 'N-202612-000060', subtotalCents: 30000, discountCents: 0, totalCents: 30000, paidCents: 30000,
  debtCents: 0, changeDueCents: 0, paymentStatus: 'PAID', confirmedAt: '2026-12-13T18:00:00.000Z',
}

describe('linked store credit in the POS charge (handoff 76 §9.7)', () => {
  it('hands the draft customer\'s linkedStoreCredit to the sheet; none without it', async () => {
    const wrapper = await mountView([priced], 30000)
    expect(wrapper.get('[data-testid="payment-linked"]').text()).toBe('tenant-1:17000,centro:35000')
    mounted.splice(0).forEach((w) => w.unmount())
    const without = await mountView([priced], 30000, { id: 'c-1', firstName: 'Ana', lastName: 'López', storeCreditBalanceCents: 100 } as Sale['customer'])
    expect(without.get('[data-testid="payment-linked"]').text()).toBe('none')
  })

  // L15-M1 / L14 decision: the business switch (the server sending the block) decides, not how many
  // branches the cashier works in.
  it('a single-branch user (cashier) gets the branch rows when the server sends linkedStoreCredit; main\'s tender without it', async () => {
    memberships.list = [{ id: 'tenant-1', name: 'Sucursal Norte' }]
    const wrapper = await mountView([priced], 30000)
    expect(wrapper.get('[data-testid="payment-linked"]').text()).toBe('tenant-1:17000,centro:35000')
    mounted.splice(0).forEach((w) => w.unmount())
    const without = await mountView([priced], 30000, { id: 'c-1', firstName: 'Ana', lastName: 'López', storeCreditBalanceCents: 100 } as Sale['customer'])
    expect(without.get('[data-testid="payment-linked"]').text()).toBe('none')
  })

  it('a single-branch cashier\'s 422 from another branch is said with that branch\'s name', async () => {
    memberships.list = [{ id: 'tenant-1', name: 'Sucursal Norte' }]
    recordPosts((_n, body) =>
      axiosFailure(422, { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', details: { tenantId: 'centro', availableCents: 9000 } }, body),
    )
    const wrapper = await mountView([priced], 30000)
    await charge(wrapper)
    expect(wrapper.get('[data-testid="payment-error"]').text()).toContain('Sucursal Centro ya no tiene ese saldo a favor')
  })

  it('422 STORE_CREDIT_INSUFFICIENT {tenantId, availableCents}: the branch and its real available, fresh balances, no resend', async () => {
    const sent = recordPosts((_n, body) =>
      axiosFailure(422, { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', details: { tenantId: 'centro', availableCents: 9000 } }, body),
    )
    const wrapper = await mountView([priced], 30000)
    const readsBefore = draftReads()
    await charge(wrapper)
    expect(sent).toHaveLength(1)
    expect(sent[0]!.body).toEqual(LINKED_PAYLOAD)
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe(
      'Sucursal Centro ya no tiene ese saldo a favor: tiene $90.00 disponibles. Ajusta el monto y vuelve a confirmar.',
    )
    expect(draftReads()).toBeGreaterThan(readsBefore)
    // L15-L3: the sheet lowers that branch's available until fresh data arrives.
    expect(wrapper.get('[data-testid="payment-refusal"]').text()).toBe('centro:9000')
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(sent).toHaveLength(1)
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent).toHaveLength(2)
    expect(sent[1]!.idem).not.toBe(sent[0]!.idem)
  })

  it('409 CONCURRENT_UPDATE_CONFLICT: said in words, balances refreshed, never re-sent by itself; the next confirm has a new key', async () => {
    const sent = recordPosts((_n, body) => axiosFailure(409, { statusCode: 409, error: 'CONCURRENT_UPDATE_CONFLICT' }, body))
    const wrapper = await mountView([priced], 30000)
    expect(wrapper.get('[data-testid="payment-refusal"]').text()).toBe('none')
    const readsBefore = draftReads()
    await charge(wrapper)
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(sent).toHaveLength(1)
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe(
      'Otra operación usó el saldo a favor de este cliente al mismo tiempo. No se cobró nada: revisa los saldos y vuelve a confirmar.',
    )
    expect(draftReads()).toBeGreaterThan(readsBefore)
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent).toHaveLength(2)
    expect(sent[1]!.idem).not.toBe(sent[0]!.idem)
  })

  it.each([
    [422, 'SHARED_STORE_CREDIT_DISABLED', {}, 'El saldo a favor compartido se apagó: ya solo puedes usar el saldo de esta sucursal. Ajusta el monto y vuelve a confirmar.'],
    [422, 'STORE_CREDIT_SOURCE_NOT_LINKED', { details: { tenantId: 'centro' } }, 'Sucursal Centro ya no está vinculada con este cliente: quita esa parte y vuelve a confirmar.'],
    [400, 'STORE_CREDIT_SOURCE_INVALID', {}, 'No se pudo usar el saldo de otra sucursal tal como se eligió. Revisa las sucursales y vuelve a confirmar.'],
    [400, 'STORE_CREDIT_SOURCE_DUPLICATE', {}, 'No se pudo usar el saldo de otra sucursal tal como se eligió. Revisa las sucursales y vuelve a confirmar.'],
  ])('%i %s: in words in the open sheet, one request, new key next time', async (status, code, extra, message) => {
    const sent = recordPosts((_n, body) => axiosFailure(status, { statusCode: status, error: code, ...extra }, body))
    const wrapper = await mountView([priced], 30000)
    await charge(wrapper)
    expect(sent).toHaveLength(1)
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe(message)
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent[1]!.idem).not.toBe(sent[0]!.idem)
  })

  it('success: the receipt names each branch part; every branch\'s customer and the inter-branch report refresh', async () => {
    recordPosts(() => SUCCESS)
    const wrapper = await mountView([priced], 30000)
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await charge(wrapper)
    expect(wrapper.findAll('[data-testid="success-part"]').map((p) => p.text())).toEqual([
      'Saldo a favor · Sucursal Norte $170.00',
      'Saldo a favor · Sucursal Centro $130.00',
    ])
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toEqual(expect.arrayContaining([['customers'], ['inter-branch', 'tenant-1']]))
  })

  it('success with this branch only: the receipt is as on main (no parts), nothing cross-branch refreshed', async () => {
    sheetPayload = { payments: [{ method: 'store_credit', amountCents: 17000 }, { method: 'cash', amountCents: 13000 }] }
    recordPosts(() => SUCCESS)
    const wrapper = await mountView([priced], 30000)
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await charge(wrapper)
    expect(wrapper.findAll('[data-testid="success-part"]')).toHaveLength(0)
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey))
    expect(keys).not.toContain(JSON.stringify(['inter-branch', 'tenant-1']))
    expect(keys).not.toContain(JSON.stringify(['customers']))
  })
})

describe('without linkedStoreCredit (main behavior)', () => {
  it('409 CONCURRENT_UPDATE_CONFLICT keeps main\'s toast and nothing in the sheet', async () => {
    sheetPayload = { payments: [{ method: 'store_credit', amountCents: 5000 }] }
    recordPosts((_n, body) => axiosFailure(409, { statusCode: 409, error: 'CONCURRENT_UPDATE_CONFLICT' }, body))
    const wrapper = await mountView([priced], 10000, { id: 'c-1', firstName: 'Ana', lastName: 'López', storeCreditBalanceCents: 12500 } as Sale['customer'])
    await charge(wrapper)
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe('')
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cobro no completado' }))
  })

  it('STORE_CREDIT_INSUFFICIENT with a tenantId still reads main\'s message', async () => {
    sheetPayload = { payments: [{ method: 'store_credit', amountCents: 5000 }] }
    recordPosts((_n, body) => axiosFailure(422, { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', details: { tenantId: 'tenant-1', availableCents: 3000 } }, body))
    const wrapper = await mountView([priced], 10000, { id: 'c-1', firstName: 'Ana', lastName: 'López', storeCreditBalanceCents: 12500 } as Sale['customer'])
    await charge(wrapper)
    expect(wrapper.get('[data-testid="payment-error"]').text()).toBe('El saldo a favor disponible es $30.00.')
  })
})
