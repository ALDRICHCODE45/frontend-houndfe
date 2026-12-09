// zero-price-lines — risk item 2 (manager PIN hygiene), verify D1/D2/D4 + review R1/R3/R4.
// The REAL manager dialog and the REAL drafts composable (TanStack mutations) run against a mocked
// http layer: after every gift and $0.00-total charge, success or failure, no PIN may remain in the
// axios error (`config.data`) nor in the mutation cache (variables / error).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type ComponentMountingOptions, type VueWrapper } from '@vue/test-utils'
import { inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'
import { http } from '@/core/shared/api/http'

const PIN_LINE = '2468'
const PIN_TOTAL = '1357'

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
  loadApprovers: vi.fn(async () => ({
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
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><div v-if="typeof error === \'string\' && error" :id="`${label}-error`"><slot name="error" :error="error">{{ error }}</slot></div></div>' },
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
  if (wrapper.find('[data-testid="approval-reason"]').exists() && confirm === 'Autorizar y cobrar') {
    await wrapper.get('[data-testid="approval-reason"]').setValue('Cortesía')
  }
  await wrapper.findAll('button').find((b) => b.text() === confirm)!.trigger('click')
  await flushPromises()
}

async function chargeWithTotalApproval(wrapper: VueWrapper, approverId: string, pin: string) {
  await wrapper.get('[data-testid="charge-click"]').trigger('click')
  await wrapper.get('[data-testid="submit-charge"]').trigger('click')
  await approveInDialog(wrapper, approverId, pin, 'Autorizar y cobrar')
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
  // The cache must really hold the mutations being checked (an empty cache proves nothing).
  expect(queryClient.getMutationCache().getAll().length).toBeGreaterThan(0)
  expect(text).not.toContain(PIN_LINE)
  expect(text).not.toContain(PIN_TOTAL)
}

const states = (wrapper: VueWrapper) => wrapper.get('[data-testid="zp-states"]').text()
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

describe('«Regalar» — no PIN survives (verify D1, review R1-002)', () => {
  it.each([
    ['GIFT_NOT_APPLICABLE', 422, { error: 'GIFT_NOT_APPLICABLE', itemId: 'item-1', cause: 'LINE_HAS_NO_PRICE' }],
    ['SALE_NOT_DRAFT', 409, { error: 'SALE_NOT_DRAFT' }],
    ['a server fault', 500, { message: 'boom' }],
  ])('after %s the axios error and the mutation cache hold no PIN', async (_label, status, data) => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      failure = axiosFailure(status, data, body)
      throw failure
    })
    const wrapper = await mountView([priced], 10000)
    await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
    await approveInDialog(wrapper, 'mgr-1', PIN_LINE, 'Autorizar regalo')

    expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/gift', expect.any(Object))
    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
    expect(dialogOpen(wrapper)).toBe(false)
  })

  it('after a network error (no response) the request is dropped too', async () => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      failure = Object.assign(new Error('Network Error'), { isAxiosError: true, config: { data: JSON.stringify(body) } })
      throw failure
    })
    const wrapper = await mountView([priced], 10000)
    await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
    await approveInDialog(wrapper, 'mgr-1', PIN_LINE, 'Autorizar regalo')

    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
  })

  it('after a successful gift the payload kept by the mutation has a blank PIN', async () => {
    vi.mocked(http.post).mockImplementation(async () => ({
      data: draft([{ ...priced, unitPriceCents: 0, prePriceCentsBeforeDiscount: 10000 }], 0),
    }))
    const wrapper = await mountView([priced], 10000)
    await wrapper.get('[data-testid="zp-gift-1"]').trigger('click')
    await approveInDialog(wrapper, 'mgr-1', PIN_LINE, 'Autorizar regalo')

    const stored = queryClient.getMutationCache().getAll().map((m) => m.state.variables as { payload?: { approval?: { pin: string } } })
    const gift = stored.find((v) => v?.payload?.approval)
    expect(gift).toBeDefined()
    expect(gift!.payload!.approval!.pin).toBe('')
    expectNoPin(mutationCacheText())
  })
})

describe('$0.00 total + held line approvals (verify D2/D4, review R1-001, R3-001..003, R4-001)', () => {
  // Handoff 67 S5 (owner decision 2026-12-09): with only approved lines no total PIN is asked, so a
  // line at $0.00 for another cause (manual price) keeps the total approval in these cases.
  const manualZero = { ...unpriced, id: 'item-m', priceSource: 'custom', customPriceCents: 0 } as Sale['items'][number]
  async function holdLineApproval(wrapper: VueWrapper, approverId = 'mgr-1', pin = PIN_LINE) {
    await wrapper.get('[data-testid="zp-request-z"]').trigger('click')
    await approveInDialog(wrapper, approverId, pin, 'Autorizar')
    expect(states(wrapper)).toContain('item-z:unpriced-held')
  }

  it('a non-approval failure drops the serialized request and leaves no PIN in the mutation cache', async () => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      failure = axiosFailure(409, { error: 'PRICE_OUT_OF_DATE' }, body)
      throw failure
    })
    const wrapper = await mountView([unpriced, manualZero], 0)
    await holdLineApproval(wrapper)
    await chargeWithTotalApproval(wrapper, 'mgr-2', PIN_TOTAL)

    expect(http.post).toHaveBeenCalledTimes(1)
    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
    // PRICE_OUT_OF_DATE keeps the held approval for the retry.
    expect(states(wrapper)).toContain('item-z:unpriced-held')
  })

  it('a PIN error with different approvers stays inline, neutral, and keeps the line approvals', async () => {
    let failure: { config: { data?: unknown } } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      failure = axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)
      throw failure
    })
    const wrapper = await mountView([unpriced, manualZero], 0)
    await holdLineApproval(wrapper, 'mgr-1', PIN_LINE)
    await chargeWithTotalApproval(wrapper, 'mgr-2', PIN_TOTAL)

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe('Uno de los PIN no es correcto. Revísalo e intenta de nuevo.')
    expect(wrapper.text()).not.toContain('Gerente Uno no')
    expect(addToast).not.toHaveBeenCalled()
    expect(states(wrapper)).toContain('item-z:unpriced-held')
    expect(failure!.config.data).toBeUndefined()
    expectNoPin(mutationCacheText())
    // The approver of the total stays selectable for the retry (nothing marked from an unknown owner).
    expect(wrapper.get('[data-testid="approver-mgr-2"]').attributes('disabled')).toBeUndefined()

    // Retry from the same dialog: the line approval is still sent.
    let sent: { unpricedLineApprovals?: unknown[] } | null = null
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      sent = JSON.parse(JSON.stringify(body))
      return { data: { saleId: 'sale-1', folio: 'A-1', totalCents: 0, debtCents: 0, paymentStatus: 'PAID' } }
    })
    await wrapper.get('[data-testid="approval-pin"]').setValue(PIN_TOTAL)
    await wrapper.findAll('button').find((b) => b.text() === 'Autorizar y cobrar')!.trigger('click')
    await flushPromises()
    expect(sent!.unpricedLineApprovals).toHaveLength(1)
  })

  it('a PIN error when the same approver and PIN cover everything drops the held line approvals and says so', async () => {
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      throw axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 2 }, body)
    })
    const wrapper = await mountView([unpriced, manualZero], 0)
    await holdLineApproval(wrapper, 'mgr-1', PIN_LINE)
    await chargeWithTotalApproval(wrapper, 'mgr-1', PIN_LINE)

    // The held line PIN is known wrong: it is never re-sent (no attempts burnt on retries).
    expect(states(wrapper)).toContain('item-z:unpriced')
    expect(states(wrapper)).not.toContain('unpriced-held')
    expect(dialogOpen(wrapper)).toBe(false)
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Autorización no válida',
        description:
          'PIN incorrecto. Quedan 2 intentos antes de que se bloquee 15 minutos. Quitamos la autorización de los productos sin precio porque usaba el mismo PIN; pídela de nuevo y vuelve a cobrar.',
      }),
    )
    expect(http.post).toHaveBeenCalledTimes(1)
    expectNoPin(mutationCacheText())
  })

  it('in the ambiguous case the dialog offers to ask the line approvals again, which drops them and closes', async () => {
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      throw axiosFailure(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }, body)
    })
    const wrapper = await mountView([unpriced, manualZero], 0)
    await holdLineApproval(wrapper, 'mgr-1', PIN_LINE)
    await chargeWithTotalApproval(wrapper, 'mgr-2', PIN_TOTAL)

    const action = wrapper.get('[data-testid="approval-error-action"]')
    expect(action.text()).toBe('Pedir de nuevo las autorizaciones de los productos sin precio')
    await action.trigger('click')
    await flushPromises()

    expect(dialogOpen(wrapper)).toBe(false)
    expect(states(wrapper)).toContain('item-z:unpriced')
    expect(states(wrapper)).not.toContain('unpriced-held')
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('a non-line approval code stays in the dialog instead of closing it', async () => {
    vi.mocked(http.post).mockImplementation(async (_url: string, body: unknown) => {
      throw axiosFailure(422, { error: 'APPROVAL_REASON_REQUIRED' }, body)
    })
    const wrapper = await mountView([unpriced, manualZero], 0)
    await holdLineApproval(wrapper)
    await chargeWithTotalApproval(wrapper, 'mgr-2', PIN_TOTAL)

    expect(dialogOpen(wrapper)).toBe(true)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'Escribe el motivo del cambio (de 3 a 200 caracteres).',
    )
    expect(addToast).not.toHaveBeenCalled()
    expect(states(wrapper)).toContain('item-z:unpriced-held')
  })
})
