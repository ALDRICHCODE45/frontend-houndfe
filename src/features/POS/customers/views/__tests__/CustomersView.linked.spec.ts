/**
 * linked-customers T2 (board 04, S1, S3; handoff 76 §3.2, §4.1): the customers list across
 * branches — «En N sucursales» on linked rows, «Copiar a sucursales…» in the row menu and the bulk
 * bar, the duplicate check opted in on the forms — and the single-branch regression: nothing new
 * and no cross-branch request. Same harness as CustomersView.listing.spec.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, reactive, ref } from 'vue'
import type { ServerTableConfig } from '@/core/shared/types/table.types'
import CustomersView from '../CustomersView.vue'
import type { CustomerListingPage, CustomerListingRow } from '../../interfaces/customer-listing.types'

let capturedConfig: ServerTableConfig<CustomerListingRow> | undefined
const mockState = {
  pagination: ref({ pageIndex: 0, pageSize: 50 }),
  sorting: ref<Array<{ id: string; desc: boolean }>>([]),
  globalFilter: ref(''),
  columnPinning: ref({ left: [] as string[], right: [] as string[] }),
  columnVisibility: ref<Record<string, boolean>>({}),
  columnOrder: ref<string[]>([]),
  columnSizing: ref<Record<string, number>>({}),
  density: ref('comfortable'),
  data: ref<CustomerListingRow[]>([]),
  response: ref<CustomerListingPage | undefined>(undefined),
  isError: ref(false),
}

vi.mock('@/core/shared/composables/useServerTable', () => ({
  useServerTable: (config: ServerTableConfig<CustomerListingRow>) => {
    capturedConfig = config
    mockState.sorting.value = [...(config.defaultSorting ?? [])]
    return {
      pagination: mockState.pagination,
      sorting: mockState.sorting,
      globalFilter: mockState.globalFilter,
      columnPinning: mockState.columnPinning,
      columnVisibility: mockState.columnVisibility,
      columnOrder: mockState.columnOrder,
      columnSizing: mockState.columnSizing,
      density: mockState.density,
      resetLayout: vi.fn(),
      data: computed(() => mockState.data.value),
      response: computed(() => mockState.response.value),
      totalCount: computed(() => mockState.data.value.length),
      pageCount: computed(() => 1),
      isLoading: computed(() => false),
      isFetching: computed(() => false),
      isError: computed(() => mockState.isError.value),
      error: computed(() => null),
      refresh: vi.fn(),
      pageSizeOptions: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
      showingFrom: computed(() => 1),
      showingTo: computed(() => 1),
    }
  },
}))

const listCustomersListing = vi.fn()
const listCustomerListingOptions = vi.fn()
vi.mock('../../api/customer.api', () => ({
  customerApi: {
    listCustomersListing: (...args: unknown[]) => listCustomersListing(...args),
    listCustomerListingOptions: (...args: unknown[]) => listCustomerListingOptions(...args),
    getById: vi.fn(),
  },
}))

const authMock = {
  userCan: vi.fn((_a: string, _s: string) => true),
  currentTenantId: 'tenant-1',
  memberships: [] as Array<{ id: string; name: string }>,
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => authMock }))

vi.mock('@tanstack/vue-query', () => ({
  useQuery: () => ({ data: ref(undefined), isLoading: ref(false) }),
  useMutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: ref(false) }),
  useQueryClient: () => ({ invalidateQueries: vi.fn(), refetchQueries: vi.fn() }),
}))
vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: { getGlobalPriceLists: vi.fn().mockResolvedValue([]) },
}))

const route = reactive({ path: '/pos/customers', query: {} as Record<string, string> })
const replace = vi.fn(async ({ query }: { query: Record<string, string> }) => {
  route.query = query
})
const push = vi.fn(async () => undefined)
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ push, replace }),
  useRoute: () => route,
}))

Object.assign(globalThis, { useToast: () => ({ add: vi.fn() }) })

vi.mock('../../components/CustomerPetsSlideover.vue', () => ({ default: { name: 'CustomerPetsSlideover', template: '<div />', props: ['open', 'customer'] } }))
vi.mock('../../components/CustomerUpsertSlideover.vue', () => ({
  default: { name: 'CustomerUpsertSlideover', template: '<div />', props: ['open', 'mode', 'loading', 'errors', 'customer', 'globalPriceLists', 'showPets', 'linkedChecks'] },
}))
vi.mock('../../components/linked/CustomerLinkedBranchesBadge.vue', () => ({
  default: { name: 'CustomerLinkedBranchesBadge', template: '<span data-testid="linked-badge">En {{ linkedBranchCount + 1 }} sucursales</span>', props: ['customerId', 'customerName', 'linkedBranchCount', 'currentBranchName'] },
}))
vi.mock('../../components/linked/CustomerCopyToBranchesDialog.vue', () => ({
  default: { name: 'CustomerCopyToBranchesDialog', template: '<div data-testid="copy-dialog" />', props: ['open', 'customers', 'currentBranchName'] },
}))
vi.mock('../../components/linked/CustomerLinkDecisionsDialog.vue', () => ({
  default: { name: 'CustomerLinkDecisionsDialog', template: '<div />', props: ['open', 'customerName', 'branchName', 'outcomes', 'summary'] },
}))
const linksApi = vi.hoisted(() => ({ getLinked: vi.fn(), listBranches: vi.fn(), duplicateCheck: vi.fn(), copy: vi.fn(), decide: vi.fn() }))
vi.mock('../../api/customer-links.api', () => ({ customerLinksApi: linksApi, decisionErrorMessage: () => '' }))
vi.mock('@/core/shared/components/ConfirmModal.vue', () => ({ default: { name: 'ConfirmModal', template: '<div />', props: ['open'] } }))

vi.mock('@/core/shared/components/DataTable/AppDataTable.vue', () => ({
  default: {
    name: 'AppDataTable',
    props: ['columns', 'data', 'totals', 'sorting', 'error', 'errorMessage', 'filtered', 'activeFilterCount', 'rowOpen', 'bulkActions', 'enableRowSelection'],
    emits: ['update:sorting', 'clear-filters'],
    template: `
      <div data-testid="app-data-table">
        <div data-testid="filters-slot"><slot name="filters" /></div>
        <div v-for="row in data" :key="row.id" data-testid="table-row">
          <div v-for="column in columns" :key="column.id ?? column.accessorKey" :data-testid="'cell-' + (column.id ?? column.accessorKey)">
            <slot :name="(column.id ?? column.accessorKey) + '-cell'" :row="{ original: row }" />
          </div>
          <slot name="mobile-card" :row="row" />
        </div>
      </div>`,
  },
}))
// customers-bulk-actions: the stub table renders every column slot with a plain row; the real
// selection mark needs a TanStack row, so it is stubbed here.
vi.mock('@/core/shared/components/DataTable/SelectColumn.vue', () => ({
  default: { name: 'SelectColumn', props: ['table', 'row', 'mode', 'label', 'headerLabel'], template: '<span />' },
}))
vi.mock('@/core/shared/components/DataTable/DataTableViews.vue', () => ({
  default: { name: 'DataTableViews', props: ['views', 'counts', 'controls', 'tabIdPrefix', 'portalClass'], template: '<div data-testid="views" />' },
}))
vi.mock('@/core/shared/data-table-filters/components/DataTableFilters.vue', () => ({
  default: {
    name: 'DataTableFilters',
    props: ['state', 'schema', 'errors', 'embedded', 'portalClass'],
    emits: ['update:state'],
    template: '<div data-testid="filters" />',
  },
}))

function row(overrides: Partial<CustomerListingRow> = {}): CustomerListingRow {
  return {
    id: 'c-1',
    firstName: 'Ana',
    lastName: 'Treviño',
    fullName: 'Ana Treviño',
    businessName: null,
    phoneCountryCode: '52',
    phone: '8123456789',
    email: 'ana@example.com',
    globalPriceListId: 'pl-1',
    globalPriceListName: 'Mayoreo',
    rfc: 'TEGA800101XXX',
    fiscalRegime: '612',
    isTrusted: true,
    createdAt: '2026-03-02T17:04:11.000Z',
    archivedAt: null,
    primaryAddress: { id: 'a-1', neighborhood: 'Mitras Centro', municipality: 'Monterrey', city: 'Monterrey', state: 'Nuevo León', zipCode: '64460' },
    activePetsCount: 2,
    petSpecies: ['DOG', 'CAT'],
    matchedPetName: null,
    metrics: {
      openDebtCents: 128400,
      overdueDebtCents: 50000,
      overdueCount: 1,
      oldestOverdueDueDate: '2026-11-01',
      salesCount: 23,
      totalSoldCents: 1846050,
      averageTicketCents: null,
      lastPurchaseAt: '2026-11-22T18:00:00.000Z',
    },
    ...overrides,
  }
}

const onlyCustomer = (action: string, subject: string) => subject === 'Customer'

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  capturedConfig = undefined
  route.query = {}
  mockState.data.value = []
  mockState.response.value = undefined
  mockState.isError.value = false
  mockState.globalFilter.value = ''
  mockState.pagination.value = { pageIndex: 0, pageSize: 50 }
  authMock.userCan.mockImplementation(() => true)
  listCustomerListingOptions.mockResolvedValue([])
})


const CENTRO = { id: 'tenant-1', name: 'Sucursal Centro' }
const NORTE = { id: 'n', name: 'Sucursal Norte' }

beforeEach(() => {
  authMock.memberships = []
  for (const fn of Object.values(linksApi)) fn.mockReset()
})

const rowMenus = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAllComponents({ name: 'RowActionsMenu' }).map((menu) => (menu.props('actions') as Array<{ key: string }>).map((entry) => entry.key))
const table = (wrapper: ReturnType<typeof mount>) => wrapper.getComponent({ name: 'AppDataTable' })
const forms = (wrapper: ReturnType<typeof mount>) => wrapper.findAllComponents({ name: 'CustomerUpsertSlideover' })

describe('CustomersView — single-branch user (S1 regression)', () => {
  it('shows no badge, no «Copiar a sucursales…», no duplicate check, and asks nothing across branches', async () => {
    authMock.memberships = [CENTRO]
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 2 }), row({ id: 'c-2', fullName: 'Beto', linkedBranchCount: 0 })]
    const wrapper = mount(CustomersView)
    await flushPromises()
    expect(wrapper.find('[data-testid="linked-badge"]').exists()).toBe(false)
    expect(rowMenus(wrapper).flat()).not.toContain('copy')
    expect(forms(wrapper).map((form) => form.props('linkedChecks'))).toEqual([false, false])
    expect((table(wrapper).props('bulkActions') as Array<{ id: string }>).map((entry) => entry.id)).not.toContain('copy')
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
  })

  it('without memberships loaded it behaves as single-branch', async () => {
    mockState.data.value = [row({ linkedBranchCount: 3 })]
    const wrapper = mount(CustomersView)
    await flushPromises()
    expect(wrapper.find('[data-testid="linked-badge"]').exists()).toBe(false)
  })
})

describe('CustomersView — multi-branch user', () => {
  it('«En N sucursales» only on linked rows', async () => {
    authMock.memberships = [CENTRO, NORTE]
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 2 }), row({ id: 'c-2', fullName: 'Beto', linkedBranchCount: 0 })]
    const wrapper = mount(CustomersView)
    await flushPromises()
    const badges = wrapper.findAll('[data-testid="linked-badge"]')
    expect(badges).toHaveLength(1)
    expect(badges[0]!.text()).toBe('En 3 sucursales')
    expect(wrapper.getComponent({ name: 'CustomerLinkedBranchesBadge' }).props('currentBranchName')).toBe('Sucursal Centro')
  })

  it('offers «Copiar a sucursales…» in each row menu and in the bulk bar, and opts the forms into the check', async () => {
    authMock.memberships = [CENTRO, NORTE]
    mockState.data.value = [row({ id: 'c-1', fullName: 'Ana Treviño' })]
    const wrapper = mount(CustomersView)
    await flushPromises()
    expect(rowMenus(wrapper)[0]).toContain('copy')
    expect((table(wrapper).props('bulkActions') as Array<{ id: string }>).map((entry) => entry.id)).toContain('copy')
    expect(forms(wrapper).map((form) => form.props('linkedChecks'))).toEqual([true, true])
    wrapper.getComponent({ name: 'RowActionsMenu' }).vm.$emit('select', 'copy')
    await flushPromises()
    const dialog = wrapper.getComponent({ name: 'CustomerCopyToBranchesDialog' })
    expect(dialog.props('customers')).toEqual([{ id: 'c-1', fullName: 'Ana Treviño' }])
    expect(dialog.props('currentBranchName')).toBe('Sucursal Centro')
  })

  it('without create or update:Customer the forms do not check (no permission for §5.1)', async () => {
    authMock.memberships = [CENTRO, NORTE]
    authMock.userCan.mockImplementation((action: string) => action === 'read')
    const wrapper = mount(CustomersView)
    await flushPromises()
    expect(forms(wrapper).map((form) => form.props('linkedChecks'))).toEqual([false, false])
  })
})

// ODD move-user-customer T4 (backend in progress after 80335f2c): a row moved to another branch is read
// only here — no «Editar», «Copiar a sucursales…», «Restaurar»/«Archivar» or «Eliminar…».
describe('CustomersView — moved rows', () => {
  it('hides the write actions on a row with movedTo; the other rows keep theirs', async () => {
    authMock.memberships = [CENTRO, NORTE]
    mockState.data.value = [
      row({ id: 'c-1', archivedAt: '2026-12-15T00:00:00Z', movedToBranch: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } }),
      row({ id: 'c-2', archivedAt: '2026-12-15T00:00:00Z' }),
    ]
    const wrapper = mount(CustomersView)
    await flushPromises()
    const [movedRow, archivedRow] = rowMenus(wrapper)
    for (const key of ['edit', 'copy', 'restore', 'archive', 'delete']) expect(movedRow).not.toContain(key)
    expect(movedRow).toContain('pets')
    expect(archivedRow).toEqual(expect.arrayContaining(['edit', 'copy', 'restore', 'delete']))
  })
})
