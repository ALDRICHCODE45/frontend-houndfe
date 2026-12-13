/**
 * linked-customers T4 (board 05, handoff 76 §6, §7.1; L8 M1): the customer page after T4 — an edit
 * of a linked customer asks «¿Aplicar también en…?» before saving (or follows the preference), an
 * unlinked customer saves exactly as on main, the «Historial de sucursales» link of an unlinked
 * customer with history (never while /linked loads), answers only with update:Customer, and the
 * single-branch regression (no new request). Harness of CustomerDetailView.linked.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, reactive, shallowRef } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { ConfirmedSalesListResponse, ConfirmedSaleRow } from '@/features/POS/sales/interfaces/sale.types'
import type { CustomerDetail } from '../../interfaces/customer.types'
import CustomerDetailView from '../CustomerDetailView.vue'

// ── Router ────────────────────────────────────────────────────────────────────
const route = reactive<{ params: Record<string, string>; query: Record<string, string> }>({
  params: { id: 'c-1' },
  query: {},
})
const router = vi.hoisted(() => ({
  push: vi.fn(async () => undefined),
  replace: vi.fn(async () => undefined),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoute: () => route,
  useRouter: () => router,
  RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path" data-router-link><slot /></a>' },
}))

// ── Permissions ──────────────────────────────────────────────────────────────
const grants = vi.hoisted(() => ({ set: new Set<string>() }))
const memberships = vi.hoisted(() => ({ list: [] as Array<{ id: string; name: string }> }))
const switchTenant = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    memberships: memberships.list,
    switchTenant,
    user: { id: 'u-me', name: 'Yo', email: 'yo@example.com', isActive: true, createdAt: '' },
    userCan: (action: string, subject: string) => grants.set.has(`${action}:${subject}`),
  }),
}))
const ALL = ['read:Customer', 'update:Customer', 'delete:Customer', 'read:Sale', 'update:Sale', 'read:Quotation']

// ── API ───────────────────────────────────────────────────────────────────────
const api = vi.hoisted(() => ({ getById: vi.fn(), remove: vi.fn(), update: vi.fn(), archive: vi.fn(), restore: vi.fn() }))
vi.mock('../../api/customer.api', () => ({ customerApi: api }))
// T5: the KPI strip reads GET /customers/:id/sales-summary; «Cobros y recibos» the payments feed.
const detailApi = vi.hoisted(() => ({ getSalesSummary: vi.fn(), getPayments: vi.fn(), getReceiptPdf: vi.fn() }))
vi.mock('../../api/customer-detail.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-detail.api')>()
  return { ...actual, customerDetailApi: detailApi }
})
vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: { getGlobalPriceLists: vi.fn(async () => []) },
}))

// ── Sales history (customer-wide summary/counts) ─────────────────────────────
const salesResponse = shallowRef<ConfirmedSalesListResponse>()
const historyCalls: Array<{ open: () => boolean }> = []
vi.mock('@/features/POS/sales/composables/useCustomerSalesHistory', () => ({
  useCustomerSalesHistory: (options: { open: unknown }) => {
    const open = options.open
    historyCalls.push({ open: () => (typeof open === 'function' ? open() : (open as { value: boolean }).value) })
    return {
      response: salesResponse,
      customerSummary: computed(() => salesResponse.value?.summary),
      customerCounts: computed(() => salesResponse.value?.counts),
      isLoading: shallowRef(false),
      isFetching: shallowRef(false),
      isPageTransition: shallowRef(false),
      isError: shallowRef(false),
      error: shallowRef(null),
      refetch: vi.fn(),
    }
  },
}))
const monthlyOpen: Array<() => boolean> = []
vi.mock('@/features/POS/sales/composables/useCustomerSalesMonthly', () => ({
  useCustomerSalesMonthly: (options: { open: () => boolean }) => {
    monthlyOpen.push(options.open)
    return {
      canRead: computed(() => grants.set.has('read:Sale')),
      months: shallowRef(undefined),
      isLoading: shallowRef(false),
      isError: shallowRef(false),
      refetch: vi.fn(),
    }
  },
}))
vi.mock('../../pets/usePets', () => ({
  usePetsList: () => ({ data: shallowRef([]), refetch: vi.fn(), isLoading: shallowRef(false), isError: shallowRef(false) }),
  usePetAccess: () => ({ canRead: computed(() => true), canUpdate: computed(() => true), canDelete: computed(() => true) }),
}))
const quotationsEnabled: Array<() => boolean> = []
vi.mock('@/features/POS/quotations/composables/useCustomerQuotations', () => ({
  CUSTOMER_QUOTATIONS_PAGE_SIZE: 10,
  useCustomerQuotations: (options: { enabled: () => boolean }) => {
    quotationsEnabled.push(options.enabled)
    return {
      canRead: computed(() => grants.set.has('read:Quotation')),
      page: shallowRef(1),
      response: shallowRef({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } }),
      isLoading: shallowRef(false),
      isFetching: shallowRef(false),
      isError: shallowRef(false),
      refetch: vi.fn(),
    }
  },
}))

// ── «Nueva venta» (owner-ideas-batch T4; the composable has its own spec) ──────────────────
const startSale = vi.hoisted(() => ({ start: vi.fn(), pending: { value: false } }))
vi.mock('@/features/POS/sales/composables/useStartSaleForCustomer', async () => {
  const { shallowRef } = await import('vue')
  const pending = shallowRef(false)
  startSale.pending = pending
  return { useStartSaleForCustomer: () => ({ start: startSale.start, isPending: pending }) }
})

// ── Heavy children (their own specs cover them) ──────────────────────────────
const stub = vi.hoisted(() => (name: string, testid: string, props: string[] = []) =>
  defineComponent({ name, props, setup: (_, { attrs }) => () => h('div', { 'data-testid': testid, ...attrs }) }))
vi.mock('../../components/CustomerSalesHistoryBody.vue', () => ({ default: stub('CustomerSalesHistoryBody', 'sales-body', ['history', 'showMetrics', 'linkedStoreCredit']) }))
vi.mock('../../components/CustomerSalesHistoryPager.vue', () => ({ default: stub('CustomerSalesHistoryPager', 'sales-pager', ['history', 'variant']) }))
vi.mock('../../components/CustomerPetsSection.vue', () => ({ default: stub('CustomerPetsSection', 'pets-section', ['customerId', 'activePetsCount']) }))
vi.mock('../../components/CustomerStatementDownload.vue', () => ({ default: stub('CustomerStatementDownload', 'statement-download', ['customerId']) }))
vi.mock('../../components/CustomerCollectionSlideover.vue', () => ({ default: stub('CustomerCollectionSlideover', 'collection-sheet', ['open', 'customerId', 'customerName', 'linkedStoreCredit']) }))
vi.mock('../../components/CustomerUpsertSlideover.vue', () => ({ default: stub('CustomerUpsertSlideover', 'customer-editor', ['open', 'mode', 'customer', 'loading', 'errors', 'globalPriceLists', 'showPets', 'linkedChecks', 'linkedAnswers']) }))
const linksApi = vi.hoisted(() => ({
  getLinked: vi.fn(), undoDecision: vi.fn(), unlink: vi.fn(), listBranches: vi.fn(), copy: vi.fn(), decide: vi.fn(), prefill: vi.fn(),
  linkHistory: vi.fn(), preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn(), duplicateCheck: vi.fn(),
}))
vi.mock('../../api/customer-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-links.api')>()
  return { ...actual, customerLinksApi: linksApi }
})
const confirmAnswer = vi.hoisted(() => ({ value: true, asked: [] as Array<{ title?: string; description: string }> }))
vi.mock('@/core/shared/composables/useConfirm', () => ({
  useConfirm: () => ({
    confirm: async (options: { title?: string; description: string }) => {
      confirmAnswer.asked.push(options)
      return confirmAnswer.value
    },
  }),
}))
vi.mock('../../components/SalesHistoryMonthlyChart.vue', () => ({ default: stub('SalesHistoryMonthlyChart', 'monthly-chart', ['months', 'failed']) }))
vi.mock('../../components/SalesHistoryList.vue', () => ({ default: stub('SalesHistoryList', 'sales-list', ['sales', 'layout', 'caption']) }))
vi.mock('@/core/shared/components/ConfirmModal.vue', () => ({
  default: defineComponent({
    name: 'ConfirmModal',
    props: ['open', 'title', 'description', 'confirmLabel', 'cancelLabel', 'confirmColor', 'loading', 'ui'],
    emits: ['confirm', 'update:open'],
    setup: (props) => () => h('div', { 'data-testid': 'confirm', 'data-open': String(props.open) }, props.description),
  }),
}))

const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => toast,
}))

// ── Fixtures ──────────────────────────────────────────────────────────────────
function detail(overrides: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: 'c-1',
    firstName: 'Ana Sofía',
    lastName: 'Treviño Garza',
    fullName: 'Ana Sofía Treviño Garza',
    phoneCountryCode: '+52',
    phone: '8123456789',
    email: 'ana@example.com',
    globalPriceListId: 'pl-1',
    globalPriceListName: 'Público',
    comments: 'Prefiere entrega por la tarde',
    createdAt: '2025-03-15T18:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: 'Ana SA',
    fiscalZipCode: '64000',
    rfc: 'TEGA800101AAA',
    fiscalRegime: '612',
    billingStreet: null,
    billingExteriorNumber: null,
    billingInteriorNumber: null,
    billingZipCode: null,
    billingNeighborhood: null,
    billingMunicipality: null,
    billingCity: null,
    billingState: null,
    addresses: [
      {
        id: 'a-1', customerId: 'c-1', street: 'Padre Mier', exteriorNumber: '1450', interiorNumber: null,
        zipCode: '64000', neighborhood: 'Mitras Centro', municipality: 'Monterrey', city: null, state: 'NL',
        createdAt: '2025-03-15T18:00:00.000Z', updatedAt: '2025-03-15T18:00:00.000Z',
      },
    ],
    activePetsCount: 2,
    ...overrides,
  }
}

function sale(overrides: Partial<ConfirmedSaleRow> = {}): ConfirmedSaleRow {
  return {
    id: 's-1', folio: 'S-000412', status: 'CONFIRMED', paymentStatus: 'PARTIAL', deliveryStatus: 'PENDING',
    totalCents: 148_600, debtCents: 78_600, confirmedAt: '2026-11-22T17:42:00.000Z', dueDate: '2026-12-06',
    customer: null, cashier: { id: 'u', name: 'Caja' }, seller: null, paymentMethods: [], ...overrides,
  }
}

function summaryMetrics(overrides: Record<string, unknown> = {}) {
  return {
    customerId: 'c-1',
    metrics: {
      openDebtCents: 128_400, overdueDebtCents: 49_800, overdueCount: 1, oldestOverdueDueDate: '2026-11-20',
      salesCount: 23, totalSoldCents: 1_846_050, averageTicketCents: 80_263, lastPurchaseAt: '2026-11-22T17:42:00.000Z',
      ...overrides,
    },
  }
}

function withSales(debtCents = 128_400) {
  detailApi.getSalesSummary.mockResolvedValue(summaryMetrics(
    debtCents > 0 ? { openDebtCents: debtCents } : { openDebtCents: 0, overdueDebtCents: 0, overdueCount: 0, oldestOverdueDueDate: null },
  ))
  salesResponse.value = {
    data: [sale()],
    pagination: { page: 1, limit: 10, total: 23, totalPages: 3 },
    counts: { all: 23, pendingPayments: 2, notDelivered: 1, overdue: 1 },
    summary: {
      salesCount: 23, totalSoldCents: 1_846_050, outstandingDebtCents: debtCents, averageTicketCents: 80_263,
      overdueDebtCents: debtCents > 0 ? 49_800 : 0, oldestOverdueDueDate: debtCents > 0 ? '2026-11-20' : null,
    },
  }
}

let wrapper: VueWrapper | undefined
async function mountPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  wrapper = mountWithUApp(CustomerDetailView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  await flushPromises()
  return wrapper
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const qa = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]
const tabLabels = () => qa('[role="tab"]').map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim())

beforeEach(() => {
  document.body.innerHTML = ''
  grants.set = new Set(ALL)
  route.params = { id: 'c-1' }
  route.query = {}
  router.push.mockClear()
  router.replace.mockClear()
  api.getById.mockReset().mockResolvedValue(detail())
  api.remove.mockReset().mockResolvedValue(undefined)
  toast.add.mockClear()
  startSale.start.mockReset().mockResolvedValue(true)
  startSale.pending.value = false
  historyCalls.length = 0
  monthlyOpen.length = 0
  quotationsEnabled.length = 0
  detailApi.getSalesSummary.mockReset()
  detailApi.getPayments.mockReset().mockResolvedValue({ data: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } })
  withSales()
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const CENTRO = { id: 'tenant-1', name: 'Sucursal Centro' }
const NORTE = { id: 'n', name: 'Sucursal Norte' }

const linkedNorte = {
  tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT' as const, customerId: 'c-n', customerName: 'Ana Sofía Treviño',
  archived: false, differingFields: ['email' as const], differingValues: { email: 'ana@norte.mx' },
}
const linkedPoniente = {
  tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE' as const, customerId: null, customerName: 'Ana S. T.',
  archived: null, differingFields: [], differingValues: {},
}
const distinctSur = {
  id: 'd-1', status: 'DISTINCT' as const, matchedBy: ['EMAIL' as const], byName: 'Ana', at: null,
  other: { tenantId: 's', name: 'Sucursal Sur', customerId: null, customerName: 'Ana Treviño Ruiz' },
}

function setMemberships(list: Array<{ id: string; name: string }>) {
  memberships.list.splice(0, memberships.list.length, ...list)
}

const historyEvent = {
  id: 'e1', at: '2026-12-12T14:20:22.000Z', op: 'DECISION', status: 'DISTINCT', reason: null, code: null, byName: 'Ana',
  source: { tenantId: 'tenant-1', name: 'Sucursal Centro', customerId: 'c-1', customerName: 'Ana Sofía' },
  target: { tenantId: 'n', name: 'Sucursal Norte', customerId: null, customerName: 'Ana Norte' },
  keys: { applied: [], excluded: [] }, warnings: [],
}
const previewNorte = {
  groupId: 'g',
  source: { values: { comments: 'Prefiere entrega por la tarde' }, redacted: [] },
  branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana', token: 't', skipReason: null, fields: { comments: { kind: 'value', value: 'Prefiere entrega por la tarde', sameAsSource: true } } }],
}

beforeEach(() => {
  setMemberships([])
  for (const fn of Object.values(linksApi)) fn.mockReset()
  linksApi.getLinked.mockResolvedValue({ groupId: null, branches: [], decisions: [] })
  linksApi.linkHistory.mockResolvedValue({ items: [], nextCursor: null })
  linksApi.getPreference.mockResolvedValue({ applyMode: 'ASK' })
  linksApi.preview.mockResolvedValue(previewNorte)
  linksApi.apply.mockResolvedValue([{ tenantId: 'n', status: 'APPLIED', applied: ['comments'], excluded: [], warnings: [] }])
  api.update.mockReset().mockResolvedValue(detail({ comments: 'Nueva nota' }))
})

const editor = () => wrapper!.findComponent({ name: 'CustomerUpsertSlideover' })
async function openEditorAndSave(values: Record<string, unknown>) {
  editor().vm.$emit('update:open', true)
  ;(wrapper!.findComponent({ name: 'RowActionsMenu' }).vm as unknown as { $emit: (e: string, k: string) => void }).$emit('select', 'edit')
  await flushPromises()
  editor().vm.$emit('edit', values)
  await flushPromises()
}

describe('CustomerDetailView T4 — single-branch user (S1 regression)', () => {
  it('no history, preference or preview request; editing saves as on main', async () => {
    setMemberships([CENTRO])
    await mountPage()
    await openEditorAndSave({ firstName: 'Ana Sofía', comments: 'Nueva nota' })
    expect(api.update).toHaveBeenCalledTimes(1)
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
    expect(q('[data-testid="customer-history-link"]')).toBeNull()
    expect(editor().props('linkedAnswers')).toBe(false)
  })
})

describe('CustomerDetailView T4 — unlinked customer', () => {
  it('saves exactly as on main: no preference read, no preview', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    await openEditorAndSave({ firstName: 'Ana Sofía', comments: 'Nueva nota' })
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(linksApi.getPreference).not.toHaveBeenCalled()
    expect(linksApi.preview).not.toHaveBeenCalled()
  })

  it('shows «Historial de sucursales» only once /linked answered and there is history', async () => {
    setMemberships([CENTRO, NORTE])
    let answer!: (value: unknown) => void
    linksApi.getLinked.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    linksApi.linkHistory.mockResolvedValue({ items: [historyEvent], nextCursor: null })
    await mountPage()
    expect(linksApi.linkHistory).not.toHaveBeenCalled()
    expect(q('[data-testid="customer-history-link"]')).toBeNull()
    answer({ groupId: null, branches: [], decisions: [] })
    await flushPromises()
    expect(linksApi.linkHistory).toHaveBeenCalledWith('c-1', null)
    q('[data-testid="customer-history-link"]')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Marcó «Es otro cliente» con Ana Norte (Sucursal Norte)')
  })

  it('no history: no link', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    expect(linksApi.linkHistory).toHaveBeenCalledTimes(1)
    expect(q('[data-testid="customer-history-link"]')).toBeNull()
  })

  it('answers only with update:Customer (L8 M1)', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    expect(editor().props('linkedAnswers')).toBe(true)
  })
})

describe('CustomerDetailView T4 — linked customer (board 05)', () => {
  const linked = {
    groupId: 'g',
    branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana', archived: false, differingFields: [], differingValues: {} }],
    decisions: [],
  }

  it('ASK: previews before saving and asks; nothing is saved until the person chooses', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue(linked)
    await mountPage()
    expect(linksApi.linkHistory).not.toHaveBeenCalled()
    await openEditorAndSave({ firstName: 'Ana Sofía', lastName: 'Treviño Garza', comments: 'Nueva nota' })
    expect(linksApi.preview).toHaveBeenCalledWith('c-1', ['comments'])
    expect(api.update).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?')
  })

  it('NEVER: saves here only, without a preview', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue(linked)
    linksApi.getPreference.mockResolvedValue({ applyMode: 'NEVER' })
    await mountPage()
    await openEditorAndSave({ firstName: 'Ana Sofía', comments: 'Nueva nota' })
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(linksApi.preview).not.toHaveBeenCalled()
  })
})

// L10 M1 (T3b part A): «Archivar» (header ⋮) and «Restaurar» (archived banner) go through
// useCustomerArchive's onDone; a linked customer of a multi-branch user is then asked about the others.
describe('CustomerDetailView — archive / restore through the linked flow (L10 M1)', () => {
  const linked = {
    groupId: 'g',
    branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana', archived: false, differingFields: [], differingValues: {} }],
    decisions: [],
  }
  const menuSelect = async (key: string) => {
    ;(wrapper!.findComponent({ name: 'RowActionsMenu' }).vm as unknown as { $emit: (e: string, k: string) => void }).$emit('select', key)
    await flushPromises()
  }
  beforeEach(() => {
    api.archive.mockReset().mockResolvedValue(detail({ archivedAt: '2026-12-13T10:00:00.000Z' } as Partial<CustomerDetail>))
    api.restore.mockReset().mockResolvedValue(detail())
  })

  it('linked: archiving asks to archive it in the other branches too', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue(linked)
    await mountPage()
    await menuSelect('archive')
    expect(api.archive).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).toHaveBeenCalledWith('c-1', ['archiveCustomer'])
    expect(document.body.textContent).toContain('¿Archivar también en otras sucursales?')
  })

  it('linked: «Restaurar» on an archived customer asks with restoreCustomer', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue(linked)
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-01T10:00:00.000Z' } as Partial<CustomerDetail>))
    await mountPage()
    q('[data-testid="customer-detail-restore"]')!.click()
    await flushPromises()
    expect(api.restore).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).toHaveBeenCalledWith('c-1', ['restoreCustomer'])
  })

  it('unlinked (multi-branch): archives here only, no preview', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    await menuSelect('archive')
    expect(api.archive).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).not.toHaveBeenCalled()
  })

  it('single-branch: archive and restore make no customer-links request', async () => {
    setMemberships([CENTRO])
    await mountPage()
    await menuSelect('archive')
    expect(api.archive).toHaveBeenCalledWith('c-1')
    q('[data-testid="customer-detail-restore"]')?.click()
    await flushPromises()
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
  })
})

// L10 L1 (T3b part A): while the edit preview of a linked customer is in flight, «Guardar» shows its
// loading state and a second «Guardar» starts nothing (one flow, one preview).
describe('CustomerDetailView — Save while the edit preview is in flight (L10 L1)', () => {
  it('a double click starts one flow; the editor is loading until the preview answers', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({
      groupId: 'g',
      branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana', archived: false, differingFields: [], differingValues: {} }],
      decisions: [],
    })
    let answer!: (value: unknown) => void
    linksApi.preview.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    await mountPage()
    editor().vm.$emit('update:open', true)
    ;(wrapper!.findComponent({ name: 'RowActionsMenu' }).vm as unknown as { $emit: (e: string, k: string) => void }).$emit('select', 'edit')
    await flushPromises()
    editor().vm.$emit('edit', { firstName: 'Ana Sofía', comments: 'Nueva nota' })
    editor().vm.$emit('edit', { firstName: 'Ana Sofía', comments: 'Nueva nota' })
    await flushPromises()
    expect(linksApi.preview).toHaveBeenCalledTimes(1)
    expect(editor().props('loading')).toBe(true)
    answer(previewNorte)
    await flushPromises()
    expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?')
  })
})

// linked-customers fix unit (L15-M1 / L14 decision): «Registrar pago» (Ventas tab) and «Cobrar todo» get
// the per-branch store credit whenever the server sends `linkedStoreCredit` (the business switch is the
// authority), whatever the cashier's memberships; without it, exactly main (null).
describe('CustomerDetailView — store credit of linked branches on both charge sheets (L15-M1)', () => {
  const LINKED = {
    totalAvailableCents: 52000,
    branches: [
      { tenantId: 'tenant-1', name: 'Sucursal Centro', balanceCents: 17000, current: true },
      { tenantId: 'n', name: 'Sucursal Norte', balanceCents: 35000, current: false },
    ],
  }
  afterEach(() => {
    route.query = {}
  })
  async function sheetsGet(linkedStoreCredit: typeof LINKED | undefined) {
    api.getById.mockResolvedValue(detail(linkedStoreCredit ? ({ storeCreditBalanceCents: 17000, linkedStoreCredit } as Partial<CustomerDetail>) : {}))
    route.query = { tab: 'ventas' }
    await mountPage()
    q('[data-testid="customer-detail-collect"]')!.click()
    await flushPromises()
    return {
      payment: wrapper!.findComponent({ name: 'CustomerSalesHistoryBody' }).props('linkedStoreCredit'),
      collection: wrapper!.findComponent({ name: 'CustomerCollectionSlideover' }).props('linkedStoreCredit'),
    }
  }

  it.each([
    ['single-branch cashier', [CENTRO]],
    ['multi-branch user', [CENTRO, NORTE]],
  ])('%s: the block reaches «Registrar pago» and «Cobrar todo»', async (_who, list) => {
    setMemberships(list)
    const sheets = await sheetsGet(LINKED)
    expect(sheets.payment).toEqual(LINKED)
    expect(sheets.collection).toEqual(LINKED)
  })

  it('no block: both sheets as on main (null), also for a multi-branch user', async () => {
    setMemberships([CENTRO, NORTE])
    const sheets = await sheetsGet(undefined)
    expect(sheets.payment).toBeNull()
    expect(sheets.collection).toBeNull()
  })
})
