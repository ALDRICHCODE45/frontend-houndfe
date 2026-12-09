// customer-credit T1 (handoff 72 §4–§6, §10) — risk item 2. The REAL manager dialog and the REAL drafts
// composable run against a mocked http layer: the credit refusals explain themselves, with
// pinOverrideAllowed the charge is re-sent with `creditApproval` under a new key, the approvals combine
// with the $0.00 total and reserved stock (and the held line approvals, verify finding 2), and no PIN
// remains in the axios error nor in the mutation cache. Also the warnings after charging and the
// 409 CONCURRENT_UPDATE_CONFLICT retry with a new key.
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
      '<p data-testid="zp-states">{{ zp && activeDraft ? activeDraft.items.map((i) => i.id + ":" + zp.lineState(activeDraft.id, i).kind).join("|") : "" }}</p>' +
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

const CREDIT_422 = (over: Record<string, unknown>, body: unknown) =>
  axiosFailure(422, {
    statusCode: 422, error: 'CREDIT_LIMIT_EXCEEDED', reason: 'OVER_LIMIT', reasons: ['OVER_LIMIT'], limitCents: 1000,
    openDebtCents: 0, requestedCents: 2000, overdueDebtCents: 0, availableCents: 1000, pinOverrideAllowed: true, ...over,
  }, body)
const RESERVED_409 = (pinOverrideAllowed: boolean, body: unknown) =>
  axiosFailure(409, {
    statusCode: 409, error: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 2, reservedForDeferredSales: 8, pinOverrideAllowed,
  }, body)

const CHARGED = {
  saleId: 'sale-1', folio: 'A-202612-000060', subtotalCents: 10000, discountCents: 0, totalCents: 10000, paidCents: 5000,
  debtCents: 5000, changeDueCents: 0, paymentStatus: 'PARTIAL', confirmedAt: '2026-12-09T18:00:00.000Z',
}

async function charge(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="charge-click"]').trigger('click')
  await wrapper.get('[data-testid="submit-charge"]').trigger('click')
  await flushPromises()
}

const toastTexts = () => JSON.stringify(addToast.mock.calls)
/** One charge request: the body as sent (deep copy at send time) and its idempotency header. */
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

const idemOf = (sent: Sent[], index: number) => sent[index]?.idem

type ChargeVariables = { payload?: Record<string, { pin?: string } | undefined> }

/** The charge mutations kept by the cache: every PIN field of every retry must be blanked. */
function chargeVariables(): ChargeVariables[] {
  return queryClient.getMutationCache().getAll()
    .map((mutation) => mutation.state.variables as ChargeVariables | undefined)
    .filter((variables): variables is ChargeVariables => !!variables?.payload)
}

function expectPinsBlanked(fields: string[]) {
  const variables = chargeVariables()
  // The cache must really hold the retry being checked (an empty cache proves nothing).
  expect(variables.length).toBeGreaterThan(0)
  for (const field of fields) {
    const carrying = variables.filter((v) => v.payload![field])
    expect(carrying.length).toBeGreaterThan(0)
    for (const v of carrying) expect(v.payload![field]!.pin).toBe('')
  }
  expect(mutationCacheText()).not.toContain(PIN)
  expect(mutationCacheText()).not.toContain(PIN_2)
}

describe('credit block in the POS (handoff 72 §4)', () => {
  it('reads GET /customers/:id for the picked customer and hands the block to the cart and the sheet', async () => {
    const wrapper = await mountView([priced], 10000)
    expect(http.get).toHaveBeenCalledWith('/customers/c-1')
    expect(wrapper.get('[data-testid="panel-credit"]').text()).toBe('10000/5000')
    // creditDays null on the customer → the due date default comes from the branch.
    expect(wrapper.get('[data-testid="payment-credit"]').text()).toBe('15:BRANCH')
  })

  it('without a customer nothing is read', async () => {
    const wrapper = await mountView([priced], 10000, null)
    expect(http.get).not.toHaveBeenCalledWith('/customers/c-1')
    expect(wrapper.get('[data-testid="panel-credit"]').text()).toBe('none')
  })
})

describe('warnings after charging (handoff 72 §5.1, §6)', () => {
  it('shows creditWarning and dueDateWarning with the suggested copy', async () => {
    recordPosts(() => ({
      ...CHARGED,
      creditWarning: { reason: 'OVER_LIMIT', reasons: ['OVER_LIMIT'], limitCents: 3000, openDebtCents: 2000, requestedCents: 1500, overdueDebtCents: 0 },
      dueDateWarning: { reason: 'BEYOND_CREDIT_TERM', creditDays: 10, requestedDueDate: '2027-01-17T00:00:00.000Z', maxDueDate: '2026-12-18T18:00:00.000Z' },
    }))
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000060')
    expect(toastTexts()).toContain('Venta registrada. El cliente superó su límite de crédito ($30.00): debe $35.00')
    expect(toastTexts()).toContain('La fecha elegida pasa el plazo de crédito del cliente (10 días)')
  })

  it('no warning, no extra toast', async () => {
    recordPosts(() => CHARGED)
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(toastTexts()).not.toContain('crédito')
  })
})

describe('credit refusals without PIN (handoff 72 §5.3)', () => {
  it.each([
    ['CREDIT_LIMIT_EXCEEDED', {}, 'La sucursal no permite la venta: cobra más para dejar menos deuda, o cobra completo.'],
    ['CREDIT_OVERDUE', { error: 'CREDIT_OVERDUE', reasons: ['OVERDUE'], overdueDebtCents: 3000 }, 'El cliente tiene deuda vencida ($30.00). La sucursal no permite dejarle más deuda: cobra completo.'],
    ['CREDIT_DISABLED', { error: 'CREDIT_DISABLED', pinOverrideAllowed: true }, 'Este cliente no tiene crédito: solo puede llevarse la venta pagada completa.'],
  ])('%s explains in the sheet, opens no PIN and mints a new idempotency key', async (_code, over, message) => {
    const sent = recordPosts((_n, body) => CREDIT_422({ pinOverrideAllowed: false, ...over }, body))
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(sent).toHaveLength(1)
    expect(dialogOpen(wrapper)).toBe(false)
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    expect(wrapper.get('[data-testid="payment-error"]').text()).toContain(message)
    expect(toastTexts()).not.toContain('CREDIT_')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(idemOf(sent, 1)).not.toBe(idemOf(sent, 0))
  })
})

describe('credit refusal with PIN (handoff 72 §5.2) — risk item 2', () => {
  it.each([
    ['CREDIT_LIMIT_EXCEEDED', {}, 'El cliente supera su límite de crédito: disponible $10.00, esta venta $20.00.'],
    ['CREDIT_OVERDUE', { error: 'CREDIT_OVERDUE', reasons: ['OVERDUE'], overdueDebtCents: 3000 }, 'El cliente tiene deuda vencida: $30.00.'],
  ])('%s: the manager approves and the SAME charge goes again with creditApproval, under a new idempotency key', async (_code, over, summary) => {
    const sent = recordPosts((n, body) => (n === 1 ? CREDIT_422(over, body) : CHARGED))
    const { loadApprovers } = await import('../../api/approval.api')
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)

    expect(dialogOpen(wrapper)).toBe(true)
    expect(vi.mocked(loadApprovers)).toHaveBeenCalledWith('CREDIT_LIMIT')
    expect(wrapper.text()).toContain(summary)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(sent).toHaveLength(2)
    expect(sent[1]!.body).toEqual({ method: 'cash', amountCents: 5000, creditApproval: { approverUserId: 'mgr-1', pin: PIN } })
    expect(idemOf(sent, 1)).toBeTruthy()
    expect(idemOf(sent, 1)).not.toBe(idemOf(sent, 0))
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000060')
    expectPinsBlanked(['creditApproval'])
    expect(toastTexts()).not.toContain(PIN)
  })

  it('a wrong PIN stays in the dialog and leaves no PIN in the axios error nor the mutation cache', async () => {
    let failure: { config: { data?: unknown } } | null = null
    recordPosts((n, body) => {
      if (n === 1) return CREDIT_422({}, body)
      failure = axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)
      return failure
    })
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('PIN incorrecto')
    expect(failure!.config.data).toBeUndefined()
    expectPinsBlanked(['creditApproval'])
  })
})

describe('combined approvals in one charge (handoff 70 §8.2 + 72 §5.2)', () => {
  it('reserved stock first, then credit: the last charge carries both approvals', async () => {
    const sent = recordPosts((n, body) => {
      if (n === 1) return RESERVED_409(true, body)
      if (n === 2) return CREDIT_422({}, body)
      return CHARGED
    })
    const { loadApprovers } = await import('../../api/approval.api')
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    expect(vi.mocked(loadApprovers)).toHaveBeenLastCalledWith('CREDIT_LIMIT')
    expect(dialogOpen(wrapper)).toBe(true)
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(sent).toHaveLength(3)
    expect(sent[1]!.body).toEqual({ method: 'cash', amountCents: 5000, reservedStockApproval: { approverUserId: 'mgr-1', pin: PIN } })
    expect(sent[2]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      reservedStockApproval: { approverUserId: 'mgr-1', pin: PIN },
      creditApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expect(new Set(sent.map((s) => s.idem)).size).toBe(3)
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000060')
    expectPinsBlanked(['reservedStockApproval', 'creditApproval'])
  })

  it('credit first, then reserved stock', async () => {
    const sent = recordPosts((n, body) => {
      if (n === 1) return CREDIT_422({}, body)
      if (n === 2) return RESERVED_409(true, body)
      return CHARGED
    })
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')
    expect(sent[2]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      creditApproval: { approverUserId: 'mgr-1', pin: PIN },
      reservedStockApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expectPinsBlanked(['reservedStockApproval', 'creditApproval'])
  })

  it('cancelling the second dialog forgets the first approval (the next charge asks again)', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? RESERVED_409(true, body) : n === 2 ? CREDIT_422({}, body) : CREDIT_422({ pinOverrideAllowed: false }, body),
    )
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    await wrapper.findAll('button').find((b) => b.text() === 'Cancelar')!.trigger('click')
    await flushPromises()
    expect(dialogOpen(wrapper)).toBe(false)
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent[2]!.body).toEqual({ method: 'cash', amountCents: 5000 })
  })

  // Verify finding 3: a $0.00 total that also needs reserved stock goes to the reserved-stock PIN.
  it('$0.00 total then reserved stock: the reserved-stock dialog opens and the last charge carries both', async () => {
    const sent = recordPosts((n, body) => (n === 1 ? RESERVED_409(true, body) : CHARGED))
    const wrapper = await mountView([priced], 0)
    await charge(wrapper)
    expect(dialogOpen(wrapper)).toBe(true)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')
    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.text()).toContain('Solo hay 2 disponibles; 8 están apartados para ventas por entregar.')
    expect(toastTexts()).not.toContain('ajusta las cantidades')
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')
    expect(sent).toHaveLength(2)
    expect(sent[1]!.body).toEqual({
      method: 'cash',
      amountCents: 5000,
      reason: 'Cortesía',
      approval: { approverUserId: 'mgr-1', pin: PIN },
      reservedStockApproval: { approverUserId: 'mgr-2', pin: PIN_2 },
    })
    expectPinsBlanked(['approval', 'reservedStockApproval'])
  })
})

// Verify finding 2: the reserved-stock (and credit) re-send with held line approvals uses the same
// verdict as the $0.00 path: a PIN error is never blamed on the dialog's approver alone.
describe('charge approvals + held line approvals (handoff 67)', () => {
  async function holdLineApproval(wrapper: VueWrapper, approverId: string, pin: string) {
    await wrapper.get('[data-testid="zp-request-z"]').trigger('click')
    await approveInDialog(wrapper, approverId, pin, 'Autorizar')
    expect(wrapper.get('[data-testid="zp-states"]').text()).toContain('item-z:unpriced-held')
  }

  it.each([
    ['reserved stock', (body: unknown) => RESERVED_409(true, body)],
    ['credit', (body: unknown) => CREDIT_422({}, body)],
  ])('%s: different approvers → neutral message inline, a way out, the line approval kept', async (_kind, first) => {
    let failure: { config: { data?: unknown } } | null = null
    recordPosts((n, body) => {
      if (n === 1) return first(body)
      failure = axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)
      return failure
    })
    const wrapper = await mountView([priced, unpriced], 10000)
    await holdLineApproval(wrapper, 'mgr-1', PIN)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-2', PIN_2, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe('Uno de los PIN no es correcto. Revísalo e intenta de nuevo.')
    expect(wrapper.find('[data-testid="approval-error-action"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="zp-states"]').text()).toContain('item-z:unpriced-held')
    expect(failure!.config.data).toBeUndefined()
    expect(mutationCacheText()).not.toContain(PIN)
    expect(mutationCacheText()).not.toContain(PIN_2)
  })

  it.each([
    ['reserved stock', (body: unknown) => RESERVED_409(true, body)],
    ['credit', (body: unknown) => CREDIT_422({}, body)],
  ])('%s: same approver and PIN → the wrong line PIN is dropped, never re-sent', async (_kind, first) => {
    recordPosts((n, body) => (n === 1 ? first(body) : axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)))
    const wrapper = await mountView([priced, unpriced], 10000)
    await holdLineApproval(wrapper, 'mgr-1', PIN)
    await charge(wrapper)
    await approveInDialog(wrapper, 'mgr-1', PIN, 'Autorizar y cobrar')

    expect(dialogOpen(wrapper)).toBe(false)
    expect(wrapper.get('[data-testid="zp-states"]').text()).not.toContain('item-z:unpriced-held')
    expect(toastTexts()).toContain('Quitamos la autorización de los productos sin precio')
    expect(mutationCacheText()).not.toContain(PIN)
  })
})

describe('409 CONCURRENT_UPDATE_CONFLICT (handoff 72 §10)', () => {
  it('explains that nothing was charged and the retry goes with a new idempotency key', async () => {
    const sent = recordPosts((n, body) =>
      n === 1 ? axiosFailure(409, { statusCode: 409, error: 'CONCURRENT_UPDATE_CONFLICT' }, body) : CHARGED,
    )
    const wrapper = await mountView([priced], 10000)
    await charge(wrapper)
    expect(toastTexts()).toContain('Otra operación cambió a este cliente al mismo tiempo. No se cobró nada: vuelve a confirmar el cobro.')
    expect(wrapper.get('[data-testid="payment-open"]').text()).toBe('true')
    await wrapper.get('[data-testid="submit-charge"]').trigger('click')
    await flushPromises()
    expect(sent).toHaveLength(2)
    expect(idemOf(sent, 1)).not.toBe(idemOf(sent, 0))
    expect(wrapper.get('[data-testid="success"]').text()).toBe('A-202612-000060')
  })
})


