/**
 * linked-customers T2 (board 03 minus money, S1, S3, S5; handoff 76 §3.3, §5.4, §5.5): the customer
 * page across branches — «En N sucursales», «Mismo cliente que en …», «Distinto de … · Deshacer»,
 * «Varía por sucursal», «Desvincular…», the jump banner — and the single-branch regression: one
 * membership = no /linked request and the same page as before. Same harness as
 * CustomerDetailView.spec.ts.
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
vi.mock('../../components/CustomerSalesHistoryBody.vue', () => ({ default: stub('CustomerSalesHistoryBody', 'sales-body', ['history', 'showMetrics']) }))
vi.mock('../../components/CustomerSalesHistoryPager.vue', () => ({ default: stub('CustomerSalesHistoryPager', 'sales-pager', ['history', 'variant']) }))
vi.mock('../../components/CustomerPetsSection.vue', () => ({ default: stub('CustomerPetsSection', 'pets-section', ['customerId', 'activePetsCount']) }))
vi.mock('../../components/CustomerStatementDownload.vue', () => ({ default: stub('CustomerStatementDownload', 'statement-download', ['customerId']) }))
vi.mock('../../components/CustomerCollectionSlideover.vue', () => ({ default: stub('CustomerCollectionSlideover', 'collection-sheet', ['open', 'customerId', 'customerName']) }))
vi.mock('../../components/CustomerUpsertSlideover.vue', () => ({ default: stub('CustomerUpsertSlideover', 'customer-editor', ['open', 'mode', 'customer', 'loading', 'errors', 'globalPriceLists', 'showPets', 'linkedChecks']) }))
const linksApi = vi.hoisted(() => ({ getLinked: vi.fn(), undoDecision: vi.fn(), unlink: vi.fn(), listBranches: vi.fn(), copy: vi.fn(), decide: vi.fn(), prefill: vi.fn() }))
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

beforeEach(() => {
  setMemberships([])
  switchTenant.mockClear()
  confirmAnswer.value = true
  confirmAnswer.asked.length = 0
  for (const fn of Object.values(linksApi)) fn.mockReset()
  linksApi.getLinked.mockResolvedValue({ groupId: null, branches: [], decisions: [] })
  linksApi.undoDecision.mockResolvedValue(undefined)
  linksApi.unlink.mockResolvedValue(undefined)
})

const menuKeys = () =>
  (wrapper!.findComponent({ name: 'RowActionsMenu' }).props('actions') as Array<{ key: string }>).map((entry) => entry.key)

describe('CustomerDetailView — single-branch user (S1 regression)', () => {
  it('makes no cross-branch request and shows the page exactly as before', async () => {
    setMemberships([CENTRO])
    await mountPage()
    expect(linksApi.getLinked).not.toHaveBeenCalled()
    expect(q('[data-testid="customer-linked-badge"]')).toBeNull()
    expect(q('[data-testid="customer-linked-lines"]')).toBeNull()
    expect(menuKeys()).toEqual(['edit', 'whatsapp', 'archive', 'delete'])
    expect(wrapper!.findComponent({ name: 'CustomerUpsertSlideover' }).props('linkedChecks')).toBe(false)
  })

  it('ignores a jump query it cannot honor', async () => {
    setMemberships([CENTRO])
    route.query = { desde: 'n', desdeCliente: 'c-n' }
    await mountPage()
    expect(q('[data-testid="customer-linked-jump-notice"]')).toBeNull()
  })
})

describe('CustomerDetailView — linked customer (board 03)', () => {
  it('an unlinked customer of a multi-branch user reads /linked once and shows nothing new without decisions', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    expect(linksApi.getLinked).toHaveBeenCalledTimes(1)
    expect(linksApi.getLinked).toHaveBeenCalledWith('c-1')
    expect(q('[data-testid="customer-linked-badge"]')).toBeNull()
    expect(q('[data-testid="customer-linked-lines"]')).toBeNull()
    expect(menuKeys()).toEqual(['edit', 'whatsapp', 'copy', 'archive', 'delete'])
    expect(wrapper!.findComponent({ name: 'CustomerUpsertSlideover' }).props('linkedChecks')).toBe(true)
  })

  it('shows «En 3 sucursales», «Mismo cliente que en …» and offers «Desvincular…»', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [linkedNorte, linkedPoniente], decisions: [] })
    await mountPage()
    expect(q('[data-testid="customer-linked-badge"]')?.textContent).toContain('En 3 sucursales')
    expect(q('[data-testid="customer-linked-same"]')?.textContent).toContain('Mismo cliente que en Sucursal Norte y Sucursal Poniente')
    expect(menuKeys()).toEqual(['edit', 'whatsapp', 'copy', 'archive', 'unlink', 'delete'])
  })

  it('«Distinto de … · mismo correo» stays visible with «Deshacer», which undoes the decision', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: null, branches: [], decisions: [distinctSur] })
    await mountPage()
    const line = q('[data-testid="customer-linked-decision"]')!
    expect(line.textContent).toContain('Distinto de Ana Treviño Ruiz (Sucursal Sur) · mismo correo')
    line.querySelector<HTMLButtonElement>('[data-testid="customer-linked-undo"]')!.click()
    await flushPromises()
    expect(linksApi.undoDecision).toHaveBeenCalledWith('d-1')
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Se deshizo «Es otro cliente»' }))
    expect(linksApi.getLinked.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('without update:Customer the decision is visible but not undoable, and there is no «Desvincular…»', async () => {
    setMemberships([CENTRO, NORTE])
    grants.set.delete('update:Customer')
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [linkedNorte], decisions: [distinctSur] })
    await mountPage()
    expect(q('[data-testid="customer-linked-decision"]')?.textContent).toContain('Distinto de')
    expect(q('[data-testid="customer-linked-undo"]')).toBeNull()
    expect(menuKeys()).not.toContain('unlink')
  })

  it('«Varía por sucursal» marks a field that differs, with the value there', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [linkedNorte, linkedPoniente], decisions: [] })
    route.query = { tab: 'datos' }
    await mountPage()
    const marker = q('[data-testid="customer-linked-varies"]')!
    expect(marker.dataset.field).toBe('email')
    expect(marker.getAttribute('aria-label')).toBe('Correo electrónico: varía por sucursal. Ver valores')
    expect(qa('[data-testid="customer-linked-varies"]')).toHaveLength(1)
  })

  it('«Desvincular…» asks first, says nothing is deleted, then unlinks', async () => {
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [linkedNorte], decisions: [] })
    await mountPage()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'unlink')
    await flushPromises()
    expect(confirmAnswer.asked[0]?.title).toBe('¿Desvincular de las demás sucursales?')
    expect(confirmAnswer.asked[0]?.description).toContain('No se borra nada')
    expect(linksApi.unlink).toHaveBeenCalledWith('c-1')
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cliente desvinculado' }))
  })

  it('a cancelled «Desvincular…» changes nothing', async () => {
    setMemberships([CENTRO, NORTE])
    confirmAnswer.value = false
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [linkedNorte], decisions: [] })
    await mountPage()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'unlink')
    await flushPromises()
    expect(linksApi.unlink).not.toHaveBeenCalled()
  })

  it('after «Abrir en …» the banner says where you are and offers the way back', async () => {
    setMemberships([CENTRO, NORTE])
    route.query = { desde: 'n', desdeCliente: 'c-n' }
    await mountPage()
    const notice = q('[data-testid="customer-linked-jump-notice"]')!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.textContent).toContain('Ahora estás en Sucursal Centro')
    const back = [...notice.querySelectorAll('button')].find((button) => button.textContent?.includes('Volver a Sucursal Norte'))!
    back.click()
    await flushPromises()
    expect(switchTenant).toHaveBeenCalledWith('n')
    expect(router.replace).toHaveBeenCalledWith({ name: 'pos-customer-detail', params: { id: 'c-n' }, query: {} })
  })
})
