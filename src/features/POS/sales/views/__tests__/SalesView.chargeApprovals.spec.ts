// customer-credit follow-up (handoff 72 §13–§14, verify L2): the charge approval chain is dropped on a
// tab/draft switch; `approvalTarget` attributes a charge PIN failure to exactly one approval (dialog
// step, held approval or the reported lines) and keeps the others; a $0.00 step that appears after a
// reserved-stock or credit re-send opens its dialog; the verdict of approvals held for the same charge
// (no line approvals, no approvalTarget). Risk item 2: no PIN stays in the cache.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type ComponentMountingOptions, type VueWrapper } from '@vue/test-utils'
import { inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'
import { http } from '@/core/shared/api/http'

const PIN = '4321'
const PIN_2 = '9876'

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
const CUSTOMER = { id: 'c-1', firstName: 'Ana', lastName: 'López' }
const CREDIT_BLOCK = {
  enabled: true, limitCents: 10000, days: 15, note: null, openDebtCents: 5000, overdueDebtCents: 0,
  availableCents: 5000, source: 'BRANCH',
}
const draft = (items: Sale['items'], totalCents: number, customer: Sale['customer'] = CUSTOMER, id = 'sale-1'): Sale => ({
  id,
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
  SalesTabsStrip: {
    props: ['drafts'],
    emits: ['switch'],
    template: '<div><button v-for="d in drafts" :key="d.id" :data-testid="\'tab-\' + d.id" @click="$emit(\'switch\', d.id)">{{ d.id }}</button></div>',
  },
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
      '<p data-testid="zp-states">{{ zp && activeDraft ? activeDraft.items.map((i) => i.id + ":" + zp.lineState(activeDraft.id, i).kind).join("|") : "" }}</p>' +
      '<button data-testid="zp-request-y" @click="zp.requestApproval(activeDraft.id, activeDraft.items.find((i) => i.id === \'item-y\'))">ry</button>' +
      '<button data-testid="zp-request-z" @click="zp.requestApproval(activeDraft.id, activeDraft.items.find((i) => i.id === \'item-z\'))">r</button>' +
      '<button data-testid="zp-gift-1" @click="zp.requestGift(activeDraft.id, activeDraft.items.find((i) => i.id === \'item-1\'))">g</button>' +
      '<button data-testid="charge-click" @click="$emit(\'charge-click\')">c</button>' +
      '<p data-testid="panel-credit">{{ customerCredit ? customerCredit.limitCents + "/" + customerCredit.availableCents : "none" }}</p>' +
      '</div>',
  },
  // The sheet mints its key from the fresh-key signal, like the real one (handoff 52 §2).
  PaymentModal: {
    props: ['open', 'saleId', 'totalCents', 'externalError', 'freshKeySignal', 'customerCredit', 'creditDaysSource'],
    emits: ['submit'],
    template:
      '<div><p data-testid="payment-open">{{ open }}</p><p data-testid="payment-error">{{ externalError }}</p>' +
      '<p data-testid="payment-credit">{{ customerCredit ? customerCredit.days + ":" + creditDaysSource : "none" }}</p>' +
      '<button data-testid="submit-charge" @click="$emit(\'submit\', { saleId, payload: { method: \'cash\', amountCents: 5000 }, idempotencyKey: \'idem-\' + (freshKeySignal ?? 0) })">s</button></div>',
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

const dialogOpen = (wrapper: VueWrapper) => wrapper.find('[data-testid="manager-approval"]').exists()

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

const unpricedY: Sale['items'][number] = {
  id: 'item-y',
  productId: 'prod-y',
  variantId: null,
  productName: 'Collar Reflejante',
  variantName: null,
  quantity: 1,
  unitPriceCents: 0,
  unitPriceCurrency: 'MXN',
}

const CREDIT_422 = (over: Record<string, unknown>, body: unknown) =>
  axiosFailure(422, {
    statusCode: 422, error: 'CREDIT_LIMIT_EXCEEDED', reason: 'OVER_LIMIT', reasons: ['OVER_LIMIT'], limitCents: 1000,
    openDebtCents: 0, requestedCents: 2000, overdueDebtCents: 0, availableCents: 1000, pinOverrideAllowed: true, ...over,
  }, body)
const RESERVED_409 = (body: unknown) =>
  axiosFailure(409, {
    statusCode: 409, error: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 2, reservedForDeferredSales: 8, pinOverrideAllowed: true,
  }, body)
const PIN_FAILURE = (code: string, extra: Record<string, unknown>, body: unknown) =>
  axiosFailure(422, { statusCode: 422, error: code, ...extra }, body)
const ZERO_TOTAL_422 = (body: unknown) =>
  axiosFailure(422, { statusCode: 422, error: 'ZERO_TOTAL_APPROVAL_REQUIRED', totalCents: 0 }, body)

const CHARGED = {
  saleId: 'sale-1', folio: 'A-202612-000070', subtotalCents: 10000, discountCents: 0, totalCents: 10000, paidCents: 5000,
  debtCents: 5000, changeDueCents: 0, paymentStatus: 'PARTIAL', confirmedAt: '2026-12-09T18:00:00.000Z',
}

type Sent = { body: Record<string, unknown> }

function recordPosts(answer: (call: number, body: unknown) => unknown): Sent[] {
  const sent: Sent[] = []
  vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
    sent.push({ body: JSON.parse(JSON.stringify(body)) })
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

async function holdLine(wrapper: VueWrapper, line: 'y' | 'z', approverId: string, pin: string) {
  await wrapper.get(`[data-testid="zp-request-${line}"]`).trigger('click')
  await approveInDialog(wrapper, approverId, pin, 'Autorizar')
}

const toastTexts = () => JSON.stringify(addToast.mock.calls)
const states = (wrapper: VueWrapper) => wrapper.get('[data-testid="zp-states"]').text()
const dialogTitle = (wrapper: VueWrapper) => wrapper.find('[data-testid="manager-approval"]').exists()
  ? wrapper.get('[data-testid="manager-approval"]').text()
  : ''

function expectNoPinsLeft() {
  expect(queryClient.getMutationCache().getAll().length).toBeGreaterThan(0)
  expect(mutationCacheText()).not.toContain(PIN)
  expect(mutationCacheText()).not.toContain(PIN_2)
}

async function mountTwoSales() {
  const wrapper = await mountView([priced], 10000)
  serverDrafts = [draft([priced], 10000), draft([priced], 10000, CUSTOMER, 'sale-2')]
  await queryClient.invalidateQueries()
  await flushPromises()
  return wrapper
}

// Item 1 (verify L2 MEDIUM): switching the sale drops the chain and closes the charge dialogs.
describe('tab or draft switch', () => {
  it('a tab switch closes the open credit dialog and forgets the reserved-stock approval of that sale', async () => {
    const sent = recordPosts((n, body) => (n === 1 ? RESERVED_409(body) : n === 2 ? CREDIT_422({}, body) : CHARGED))
    const wrapper = await mountTwoSales()
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    expect(dialogOpen(wrapper)).toBe(true)

    await wrapper.get('[data-testid="tab-sale-2"]').trigger('click')
    await flushPromises()
    expect(dialogOpen(wrapper)).toBe(false)

    await wrapper.get('[data-testid="tab-sale-1"]').trigger('click')
    await flushPromises()
    await charge(wrapper)
    expect(sent).toHaveLength(3)
    expect(sent[2]!.body).toEqual({ method: 'cash', amountCents: 5000 })
  })

  it('a drafts refetch that moves the active tab closes the open dialog', async () => {
    recordPosts((n, body) => (n === 1 ? CREDIT_422({}, body) : CHARGED))
    const wrapper = await mountTwoSales()
    await charge(wrapper)
    expect(dialogOpen(wrapper)).toBe(true)

    serverDrafts = [draft([priced], 10000, CUSTOMER, 'sale-2')]
    await queryClient.invalidateQueries()
    await flushPromises()
    expect(dialogOpen(wrapper)).toBe(false)
    expect(http.post).toHaveBeenCalledTimes(1)
  })
})

// Item 2 (doc 72 §14): approvalTarget names the failing approval.
describe('approvalTarget', () => {
  it('CREDIT_LIMIT in the credit dialog: specific message there, the held line approval kept and re-sent', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? CREDIT_422({}, body)
        : n === 2 ? PIN_FAILURE('APPROVAL_PIN_INVALID', { remainingAttempts: 4, approvalTarget: 'CREDIT_LIMIT' }, body)
          : CHARGED,
    )
    const wrapper = await mountView([priced, unpriced], 10000)
    await holdLine(wrapper, 'z', 'mgr-1', PIN)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'PIN incorrecto de Gerente Dos. Quedan 4 intentos antes de que se bloquee 15 minutos.',
    )
    expect(wrapper.find('[data-testid="approval-error-action"]').exists()).toBe(false)
    expect(states(wrapper)).toContain('item-z:unpriced-held')

    await approveInDialog(wrapper, 'mgr-2', PIN, 'Autorizar y cobrar')
    expect(sent[2]!.body).toMatchObject({
      creditApproval: { approverUserId: 'mgr-2', pin: PIN },
      unpricedLineApprovals: [{ itemId: 'item-z', approval: { approverUserId: 'mgr-1', pin: PIN } }],
    })
    expectNoPinsLeft()
  })

  it('LINE in the reserved-stock dialog: drops only the reported line, keeps the other line and the reserved approval', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(body)
        : n === 2 ? PIN_FAILURE('APPROVAL_PIN_INVALID', { remainingAttempts: 4, approvalTarget: 'LINE', lineId: 'item-z', lineIds: ['item-z'] }, body)
          : CHARGED,
    )
    const wrapper = await mountView([priced, unpriced, unpricedY], 10000)
    await holdLine(wrapper, 'z', 'mgr-1', PIN)
    await holdLine(wrapper, 'y', 'mgr-2', PIN_2)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(false)
    expect(states(wrapper)).not.toContain('item-z:unpriced-held')
    expect(states(wrapper)).toContain('item-y:unpriced-held')
    expect(toastTexts()).toContain('PIN incorrecto')
    expect(toastTexts()).toContain('Arnés Acolchado para Paseo')
    expect(toastTexts()).not.toContain('Uno de los PIN no es correcto')

    // The line is approved again and the charge goes once more: the reserved approval was kept.
    await holdLine(wrapper, 'z', 'mgr-1', PIN_2)
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent).toHaveLength(3)
    expect(sent[2]!.body.reservedStockApproval).toEqual({ approverUserId: 'mgr-2', pin: PIN_2 })
    expect(sent[2]!.body.unpricedLineApprovals).toHaveLength(2)
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000070')
    expectNoPinsLeft()
  })

  it('RESERVED_STOCK in the credit dialog: reopens the reserved-stock step with the message, keeps the credit approval', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(body)
        : n === 2 ? CREDIT_422({}, body)
          : n === 3 ? PIN_FAILURE('APPROVAL_PIN_LOCKED', { unlockAt: null, approvalTarget: 'RESERVED_STOCK' }, body)
            : CHARGED,
    )
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(dialogTitle(wrapper)).toContain('Solo hay 2 disponibles; 8 están apartados para ventas por entregar.')
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('El PIN de Gerente Uno está bloqueado')

    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')
    expect(sent).toHaveLength(4)
    expect(sent[3]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      creditApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
      reservedStockApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expectNoPinsLeft()
  })

  it('ZERO_TOTAL in the reserved-stock dialog: reopens the $0.00 step with the message, keeps the reserved approval', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(body)
        : n === 2 ? PIN_FAILURE('APPROVAL_PIN_NOT_SET', { approvalTarget: 'ZERO_TOTAL' }, body)
          : CHARGED,
    )
    const wrapper = await mountView([priced], 0)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('Gerente Uno todavía no tiene PIN')
    expect(wrapper.find('[data-testid="approval-reason"]').exists()).toBe(true)

    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')
    expect(sent[2]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      reason: 'Cortesía',
      approval: { approverUserId: 'mgr-2', pin: PIN_2 },
      reservedStockApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expectNoPinsLeft()
  })

  it('LINE on a direct charge: drops only the lines in lineIds, names their approver', async () => {
    recordPosts((_n, body) =>
      PIN_FAILURE('APPROVAL_NOT_ALLOWED', { approvalTarget: 'LINE', lineId: 'item-z', lineIds: ['item-z'] }, body),
    )
    const wrapper = await mountView([priced, unpriced, unpricedY], 10000)
    await holdLine(wrapper, 'z', 'mgr-1', PIN)
    await holdLine(wrapper, 'y', 'mgr-2', PIN_2)
    await charge(wrapper)

    expect(states(wrapper)).not.toContain('item-z:unpriced-held')
    expect(states(wrapper)).toContain('item-y:unpriced-held')
    expect(toastTexts()).toContain('Gerente Uno no puede autorizar precios en esta sucursal.')
    expect(toastTexts()).toContain('Arnés Acolchado para Paseo')
    expectNoPinsLeft()
  })
})

// Item 3 (doc 72 §13, verify L2 LOW-2): a $0.00 step after a re-send opens its dialog.
describe('ZERO_TOTAL_APPROVAL_REQUIRED after a re-send', () => {
  it.each([
    ['reserved stock', (body: unknown) => RESERVED_409(body), 'reservedStockApproval'],
    ['credit', (body: unknown) => CREDIT_422({}, body), 'creditApproval'],
  ])('after the %s PIN, the $0.00 step opens and the next charge carries both', async (_kind, first, field) => {
    const sent = recordPosts((n, body) => (n === 1 ? first(body) : n === 2 ? ZERO_TOTAL_422(body) : CHARGED))
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.find('[data-testid="approval-reason"]').exists()).toBe(true)
    expect(toastTexts()).not.toContain('ZERO_TOTAL')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')
    expect(sent[2]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      [field]: { approverUserId: 'mgr-1', pin: PIN },
      reason: 'Cortesía',
      approval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expectNoPinsLeft()
  })
})

// Item 5: the verdict of approvals held for the same charge (no line approvals, no approvalTarget).
describe('verdict without approvalTarget, only approvals of the same charge', () => {
  it('same approver and PIN → «Vuelve a cobrar para pedir las autorizaciones de nuevo.»', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(body) : n === 2 ? CREDIT_422({}, body) : n === 3 ? PIN_FAILURE('APPROVAL_PIN_INVALID', { remainingAttempts: 3 }, body) : CHARGED,
    )
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(false)
    expect(toastTexts()).toContain('Vuelve a cobrar para pedir las autorizaciones de nuevo.')
    await charge(wrapper)
    expect(sent[3]!.body).toEqual({ method: 'cash', amountCents: 5000 })
  })

  it('different approvers → neutral message and «Pedir de nuevo las autorizaciones», which drops them', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(body) : n === 2 ? CREDIT_422({}, body) : n === 3 ? PIN_FAILURE('APPROVAL_PIN_INVALID', { remainingAttempts: 3 }, body) : CHARGED,
    )
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe('Uno de los PIN no es correcto. Revísalo e intenta de nuevo.')
    const action = wrapper.get('[data-testid="approval-error-action"]')
    expect(action.text()).toBe('Pedir de nuevo las autorizaciones')
    await action.trigger('click')
    await flushPromises()
    expect(dialogOpen(wrapper)).toBe(false)
    await charge(wrapper)
    expect(sent[3]!.body).toEqual({ method: 'cash', amountCents: 5000 })
  })
})
