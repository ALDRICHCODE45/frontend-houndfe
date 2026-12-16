/**
 * ODD move-user-customer T4 (doc 80 §2, §4.4; S5, S6; boards 05, 07): the customer page and a move —
 * «Mover a otra sucursal…» only with move:Customer and another branch; the archived origin read only
 * («Movido a Norte», no «Nueva venta», «Editar» or «Restaurar»); the destination's «Ventas en Centro».
 * Same harness as CustomerDetailView.linked.spec.ts.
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
vi.mock('../../components/CustomerPetsSection.vue', () => ({ default: stub('CustomerPetsSection', 'pets-section', ['customerId', 'activePetsCount', 'readOnly']) }))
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


const moveApi = vi.hoisted(() => ({ eligibility: vi.fn(), preview: vi.fn(), move: vi.fn(), linkedSales: vi.fn() }))
vi.mock('../../api/customer-move.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-move.api')>()
  return { ...actual, customerMoveApi: moveApi }
})
vi.mock('../../components/move/CustomerMovePanel.vue', () => ({
  default: defineComponent({
    name: 'CustomerMovePanel',
    props: ['open', 'customerId', 'customerName', 'meta', 'linkedBranches', 'portalClass'],
    emits: ['update:open', 'moved', 'copy'],
    setup: (props) => () => h('div', { 'data-testid': 'move-panel', 'data-open': String(props.open) }),
  }),
}))
vi.mock('../../components/linked/CustomerCopyToBranchesDialog.vue', () => ({
  default: defineComponent({
    name: 'CustomerCopyToBranchesDialog',
    props: ['open', 'customers', 'currentBranchName', 'preselect'],
    setup: () => () => h('div', { 'data-testid': 'copy-dialog' }),
  }),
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

const MOVE = [...ALL, 'move:Customer', 'create:Sale']
const MOVED_TO = { tenantId: 'n', tenantName: 'Sucursal Norte', customerId: 'c-n', movedAt: '2026-12-15T17:07:00.000Z', reason: 'Se registró en Centro por error', movedBy: { id: 'u-2', name: 'Laura Méndez' } }

beforeEach(() => {
  for (const fn of Object.values(moveApi)) fn.mockReset()
})

describe('CustomerDetailView — «Mover a otra sucursal…» (S6)', () => {
  it('appears after «Copiar» and before «Archivar» with move:Customer and another branch', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    await mountPage()
    expect(menuKeys()).toEqual(['edit', 'whatsapp', 'copy', 'move', 'archive', 'delete'])
    expect(q('[data-testid="move-panel"]')).toBeNull()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'move')
    await flushPromises()
    const panel = wrapper!.findComponent({ name: 'CustomerMovePanel' })
    expect(panel.props('open')).toBe(true)
    expect(panel.props('customerId')).toBe('c-1')
  })

  it('a single-branch user never sees it (the menu is exactly as before)', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO])
    await mountPage()
    expect(menuKeys()).toEqual(['edit', 'whatsapp', 'archive', 'delete'])
  })

  it('without move:Customer it is not offered', async () => {
    setMemberships([CENTRO, NORTE])
    await mountPage()
    expect(menuKeys()).not.toContain('move')
  })

  it('an archived customer is not offered the move', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-01T00:00:00.000Z', archivedBy: 'u-x' }))
    await mountPage()
    expect(menuKeys()).not.toContain('move')
  })

  it('COPY_AND_LINK: «Copiar a Norte y vincular» opens the doc 76 copy with Norte chosen', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    await mountPage()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'move')
    await flushPromises()
    wrapper!.findComponent({ name: 'CustomerMovePanel' }).vm.$emit('copy', 'n')
    await flushPromises()
    expect(wrapper!.findComponent({ name: 'CustomerMovePanel' }).props('open')).toBe(false)
    expect(wrapper!.findComponent({ name: 'CustomerCopyToBranchesDialog' }).props('preselect')).toEqual(['n'])
  })

  it('after the move: a toast in words and the page reads the customer again', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    await mountPage()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'move')
    await flushPromises()
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-15T17:07:00.000Z', movedTo: MOVED_TO }))
    wrapper!.findComponent({ name: 'CustomerMovePanel' }).vm.$emit('moved', {
      targetTenantId: 'n', targetName: 'Sucursal Norte', toCustomerId: 'c-n', quotationsMoved: 1, quotationsKept: 1, confirmedByRead: false,
    })
    await flushPromises()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ana Sofía Treviño Garza quedó en Sucursal Norte', description: '1 cotización pasó a Norte; 1 se quedó aquí.' }))
    expect(api.getById).toHaveBeenCalledTimes(2)
    expect(q('[data-testid="customer-moved-banner"]')?.textContent).toContain('1 cotización pasó a Norte; 1 se quedó aquí.')
  })
})

describe('CustomerDetailView — live fix: a move without quotations repeats nothing (dev :3003)', () => {
  it('the banner adds no quotation line when none passed or stayed', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    await mountPage()
    wrapper!.findComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'move')
    await flushPromises()
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-15T17:07:00.000Z', movedTo: MOVED_TO }))
    wrapper!.findComponent({ name: 'CustomerMovePanel' }).vm.$emit('moved', {
      targetTenantId: 'n', targetName: 'Sucursal Norte', toCustomerId: 'c-n', quotationsMoved: 0, quotationsKept: 0, confirmedByRead: false,
    })
    await flushPromises()
    const banner = q('[data-testid="customer-moved-banner"]')!.textContent ?? ''
    expect(banner).not.toContain('Aquí queda archivado y sus ventas siguen aquí.')
    expect(banner.match(/ventas siguen aquí/g)).toHaveLength(1)
  })
})

// ODD move-user-customer T4 (backend 2cd79164..d3087167): addresses, pets and unlink are not refused by
// the server for a moved customer yet, so the read-only origin must not offer them.
describe('CustomerDetailView — the moved origin offers no linked or pet writes', () => {
  const NORTE_LINK = { tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT' as const, customerId: 'c-n', customerName: 'Ana', archived: false, differingFields: [], differingValues: {} }
  it('pets read only; «Traer sus datos», «Deshacer», «Desvincular…» and «Copiar» not offered', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [NORTE_LINK], decisions: [] })
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-15T17:07:00.000Z', movedTo: MOVED_TO }))
    route.query = { tab: 'mascotas' }
    await mountPage()
    expect(wrapper!.findComponent({ name: 'CustomerPetsSection' }).props('readOnly')).toBe(true)
    // Backend 95b46574: store-credit writes on a moved customer answer 409; the card offers none.
    expect(wrapper!.findComponent({ name: 'CustomerStoreCreditCard' }).props('readOnly')).toBe(true)
    expect(wrapper!.findComponent({ name: 'CustomerLinkedBranchesBadge' }).props('canBring')).toBe(false)
    expect(wrapper!.findComponent({ name: 'CustomerLinkedLines' }).props('canUndo')).toBe(false)
    // No «Desvincular…» nor «Copiar a sucursales…» in the ⋮ either: only contact stays.
    expect(menuKeys()).toEqual(['whatsapp'])
  })
  it('pins: a customer that did not move keeps pets and linked writes', async () => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    linksApi.getLinked.mockResolvedValue({ groupId: 'g', branches: [NORTE_LINK], decisions: [] })
    route.query = { tab: 'mascotas' }
    await mountPage()
    expect(wrapper!.findComponent({ name: 'CustomerPetsSection' }).props('readOnly')).toBe(false)
    expect(wrapper!.findComponent({ name: 'CustomerStoreCreditCard' }).props('readOnly')).toBe(false)
    expect(wrapper!.findComponent({ name: 'CustomerLinkedBranchesBadge' }).props('canBring')).toBe(true)
  })
})

describe('CustomerDetailView — the archived origin of a move (board 07)', () => {
  beforeEach(() => {
    grants.set = new Set(MOVE)
    setMemberships([CENTRO, NORTE])
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-15T17:07:00.000Z', movedTo: MOVED_TO }))
  })

  it('says «Movido a Sucursal Norte» with the reason, who and when; read only and cannot sell', async () => {
    await mountPage()
    const banner = q('[data-testid="customer-moved-banner"]')!
    expect(banner.textContent).toContain('Movido a Sucursal Norte')
    expect(banner.textContent).toContain('Motivo: Se registró en Centro por error')
    expect(banner.textContent).toContain('por Laura Méndez')
    expect(banner.textContent).toContain('Ya no se le puede vender aquí')
    expect(q('[data-testid="customer-detail-archived"]')).toBeNull()
    expect(q('[data-testid="customer-detail-restore"]')).toBeNull()
    expect(q('[data-testid="customer-detail-new-sale"]')).toBeNull()
    expect(menuKeys()).toEqual(['whatsapp'])
  })

  it('«Ver en Norte» switches branch and opens the record there', async () => {
    await mountPage()
    q('[data-testid="customer-moved-open"]')!.click()
    await flushPromises()
    expect(switchTenant).toHaveBeenCalledWith('n')
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ name: 'pos-customer-detail', params: { id: 'c-n' } }))
  })

  it('without membership in Norte there is no «Ver en Norte»', async () => {
    setMemberships([CENTRO, { id: 's', name: 'Sucursal Sur' }])
    await mountPage()
    expect(q('[data-testid="customer-moved-open"]')).toBeNull()
  })

  it('an ordinary archived customer keeps its banner and «Restaurar» (unchanged)', async () => {
    api.getById.mockResolvedValue(detail({ archivedAt: '2026-12-01T00:00:00.000Z', archivedBy: 'u-x' }))
    grants.set = new Set([...MOVE])
    await mountPage()
    expect(q('[data-testid="customer-moved-banner"]')).toBeNull()
    expect(q('[data-testid="customer-detail-archived"]')).not.toBeNull()
  })
})

describe('CustomerDetailView — «Ventas en Centro» on the destination (doc 80 §4.4)', () => {
  const MOVED_FROM = { tenantId: 'tenant-0', tenantName: 'Sucursal Centro', customerId: 'c-0', movedAt: '2026-12-15T17:07:00.000Z', reason: null, movedBy: null }

  it('lists the sales that stayed there, read only, and loads more', async () => {
    api.getById.mockResolvedValue(detail({ movedFrom: MOVED_FROM }))
    moveApi.linkedSales
      .mockResolvedValueOnce({ items: [{ id: 's1', folio: 'A-202612-000141', status: 'CONFIRMED', paymentStatus: 'PAID', totalCents: 38900, at: '2026-12-09T23:20:00.000Z' }], nextCursor: 'k2', total: 2 })
      .mockResolvedValueOnce({ items: [{ id: 's2', folio: 'A-202611-000388', status: 'CONFIRMED', paymentStatus: 'PARTIAL', totalCents: 21200, at: null }], nextCursor: null, total: 2 })
    await mountPage()
    expect(moveApi.linkedSales).toHaveBeenCalledWith('c-1', 'tenant-0', null)
    const card = q('[data-testid="customer-linked-sales"]')!
    expect(card.textContent).toContain('Ventas en Sucursal Centro')
    expect(card.textContent).toContain('2 · solo lectura')
    expect(card.textContent).toContain('Venta A-202612-000141 de Sucursal Centro')
    expect(card.textContent).toContain('Pagada')
    expect(card.textContent).toContain('$389.00')
    q('[data-testid="customer-linked-sales-more"]')!.click()
    await flushPromises()
    expect(moveApi.linkedSales).toHaveBeenLastCalledWith('c-1', 'tenant-0', 'k2')
    expect(q('[data-testid="customer-linked-sales"]')!.textContent).toContain('Pago parcial')
    expect(q('[data-testid="customer-linked-sales-more"]')).toBeNull()
  })

  it('403 TENANT_INACTIVE: says the other branch is inactive, not a missing access (backend 80335f2c)', async () => {
    const { CustomerMoveRequestError } = await import('../../api/customer-move.api')
    api.getById.mockResolvedValue(detail({ movedFrom: MOVED_FROM }))
    moveApi.linkedSales.mockRejectedValue(new CustomerMoveRequestError(403, 'TENANT_INACTIVE'))
    await mountPage()
    const card = q('[data-testid="customer-linked-sales"]')!
    expect(card.textContent).toContain('Sucursal Centro está desactivada, así que sus ventas no se pueden ver.')
    expect(card.textContent).not.toContain('Necesitas acceso')
  })

  it('without access there (403) it says what is needed instead of a list', async () => {
    const { CustomerMoveRequestError } = await import('../../api/customer-move.api')
    api.getById.mockResolvedValue(detail({ movedFrom: MOVED_FROM }))
    moveApi.linkedSales.mockRejectedValue(new CustomerMoveRequestError(403, 'NOT_A_MEMBER'))
    await mountPage()
    // Backend 7cef17cf: no count on a 403; only the missing access, with «tú».
    expect(q('[data-testid="customer-linked-sales-forbidden"]')?.textContent?.trim()).toBe('Necesitas acceso a ventas de Centro.')
    expect(q('[data-testid="customer-linked-sales"]')!.textContent).not.toMatch(/\d+ · solo lectura/)
  })

  it('says where it came from and when («Movido desde Sucursal Centro · …»)', async () => {
    api.getById.mockResolvedValue(detail({ movedFrom: MOVED_FROM }))
    moveApi.linkedSales.mockResolvedValue({ items: [], nextCursor: null, total: 0 })
    await mountPage()
    expect(q('[data-testid="customer-linked-sales-from"]')?.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^Movido desde Sucursal Centro · 15 dic/)
  })

  it('a 404 (the read is not available yet, phase 4) is a calm line, never a connection error', async () => {
    const { CustomerMoveRequestError } = await import('../../api/customer-move.api')
    api.getById.mockResolvedValue(detail({ movedFrom: MOVED_FROM }))
    moveApi.linkedSales.mockRejectedValue(new CustomerMoveRequestError(404, null))
    await mountPage()
    const card = q('[data-testid="customer-linked-sales"]')!
    expect(card.textContent).toContain('Todavía no se pueden ver aquí las ventas de Centro.')
    expect(card.textContent).not.toContain('problema temporal de conexión')
  })

  it('a customer without a move trail reads nothing of the kind', async () => {
    await mountPage()
    expect(moveApi.linkedSales).not.toHaveBeenCalled()
    expect(q('[data-testid="customer-linked-sales"]')).toBeNull()
  })
})
