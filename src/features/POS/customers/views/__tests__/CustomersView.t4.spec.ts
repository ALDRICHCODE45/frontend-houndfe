/**
 * linked-customers T4 (L8 M1, M2, L6; board 05, 06): the customers list after T4 — answers sent only
 * after a successful create (never after a failed one), answers offered only with update:Customer,
 * no empty phone figure cell for users without metrics, the «Posibles duplicados» entry and the
 * «¿Aplicar también en…?» dialog for multi-branch users; nothing of it for a single-branch user.
 * Harness of CustomersView.linked.spec.ts, with mutations that really run.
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
    create: (...args: unknown[]) => createCustomer(...args),
    archive: (...args: unknown[]) => archiveCustomer(...args),
    restore: (...args: unknown[]) => restoreCustomer(...args),
  },
}))
const createCustomer = vi.fn()
const archiveCustomer = vi.fn()
const restoreCustomer = vi.fn()

const authMock = {
  userCan: vi.fn((_a: string, _s: string) => true),
  currentTenantId: 'tenant-1',
  memberships: [] as Array<{ id: string; name: string }>,
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => authMock }))

// The mutations run for real (mutationFn → onSuccess / onError), so the step after a save is tested.
vi.mock('@tanstack/vue-query', () => ({
  useQuery: () => ({ data: ref(undefined), isLoading: ref(false) }),
  useMutation: (options: { mutationFn: (v: unknown) => Promise<unknown>; onSuccess?: (r: unknown, v: unknown) => unknown; onError?: (e: unknown, v: unknown) => unknown }) => {
    const run = async (variables: unknown) => {
      try {
        const result = await options.mutationFn(variables)
        await options.onSuccess?.(result, variables)
        return result
      } catch (error) {
        await options.onError?.(error, variables)
        throw error
      }
    }
    return { mutate: (v: unknown) => void run(v).catch(() => undefined), mutateAsync: run, isPending: ref(false) }
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn(), refetchQueries: vi.fn(), fetchQuery: vi.fn(), setQueryData: vi.fn() }),
}))
vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: { getGlobalPriceLists: vi.fn().mockResolvedValue([]) },
}))

const route = reactive({ path: '/pos/customers', query: {} as Record<string, string> })
const RouterLinkStub = { name: 'RouterLink', props: ['to'], template: '<a :data-to="JSON.stringify(to)" v-bind="$attrs"><slot /></a>' }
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
  default: { name: 'CustomerUpsertSlideover', template: '<div />', props: ['open', 'mode', 'loading', 'errors', 'customer', 'globalPriceLists', 'showPets', 'linkedChecks', 'linkedAnswers'] },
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
const linksApi = vi.hoisted(() => ({ getLinked: vi.fn(), listBranches: vi.fn(), duplicateCheck: vi.fn(), copy: vi.fn(), decide: vi.fn(), preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({ ...(await importOriginal<object>()), customerLinksApi: linksApi }))
vi.mock('../../components/linked/CustomerLinkedApplyDialog.vue', () => ({
  default: { name: 'CustomerLinkedApplyDialog', template: '<div data-testid="apply-dialog" />', props: ['flow'] },
}))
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
        <div v-if="$slots['mobile-status']" data-testid="mobile-status-slot" />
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


const CENTRO = { id: 'tenant-1', name: 'Sucursal Centro' }
const NORTE = { id: 'n', name: 'Sucursal Norte' }
const forms = (wrapper: ReturnType<typeof mount>) => wrapper.findAllComponents({ name: 'CustomerUpsertSlideover' })
const mountView = () => mount(CustomersView, { global: { stubs: { RouterLink: RouterLinkStub } } })

const match = { tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto', matchedBy: ['PHONE'], access: 'EDIT', decision: null, matchToken: 't', linkable: true, linkReason: null }

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  route.query = {}
  mockState.data.value = []
  mockState.response.value = undefined
  mockState.isError.value = false
  authMock.userCan.mockImplementation(() => true)
  authMock.memberships = [CENTRO, NORTE]
  listCustomerListingOptions.mockResolvedValue([])
  for (const fn of Object.values(linksApi)) fn.mockReset()
  linksApi.decide.mockResolvedValue({ status: 'PENDING', groupId: null, decisionId: 'd' })
  createCustomer.mockReset()
})

describe('CustomersView T4 — answers after create (L8 M2)', () => {
  it('sends the answers with the new customer id after a successful create', async () => {
    createCustomer.mockResolvedValue({ id: 'new-1', fullName: 'Roberto Pérez' })
    const wrapper = mountView()
    await flushPromises()
    // Open «Crear cliente» the way the toolbar does.
    wrapper.getComponent({ name: 'AppDataTable' }).vm.$emit('add')
    await flushPromises()
    forms(wrapper)[0]!.vm.$emit('create', { firstName: 'Roberto', phoneCountryCode: '+52', phone: '5512345678', email: 'r@mail.mx' }, [{ match, answer: 'LATER' }])
    await flushPromises()
    expect(createCustomer).toHaveBeenCalledTimes(1)
    expect(linksApi.decide).toHaveBeenCalledWith({ customerId: 'new-1', other: { tenantId: 'n', customerId: 'c-n' }, answer: 'LATER' })
  })

  it('never sends them when the create failed', async () => {
    createCustomer.mockRejectedValue({ response: { status: 500 } })
    const wrapper = mountView()
    await flushPromises()
    wrapper.getComponent({ name: 'AppDataTable' }).vm.$emit('add')
    await flushPromises()
    forms(wrapper)[0]!.vm.$emit('create', { firstName: 'Roberto' }, [{ match, answer: 'SAME' }])
    await flushPromises()
    expect(createCustomer).toHaveBeenCalledTimes(1)
    expect(linksApi.decide).not.toHaveBeenCalled()
  })
})

describe('CustomersView T4 — permissions (L8 M1)', () => {
  it('answers are offered only with update:Customer; create:Customer alone checks without answering', async () => {
    authMock.userCan.mockImplementation((action: string) => action !== 'update')
    const wrapper = mountView()
    await flushPromises()
    expect(forms(wrapper).map((form) => [form.props('linkedChecks'), form.props('linkedAnswers')])).toEqual([[true, false], [true, false]])
  })

  it('with update:Customer the forms answer', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(forms(wrapper).map((form) => form.props('linkedAnswers'))).toEqual([true, true])
  })
})

describe('CustomersView T4 — phones without metrics (L8 L6)', () => {
  it('no linked row on the page: the phone status zone is main\'s (no slot, so no empty figure cell)', async () => {
    mockState.data.value = [row({ id: 'c-1', metrics: undefined, linkedBranchCount: 0 })]
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="mobile-status-slot"]').exists()).toBe(false)
  })

  it('a linked row on the page brings the badge zone', async () => {
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 1 })]
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="mobile-status-slot"]').exists()).toBe(true)
  })
})

describe('CustomersView T4 — entries', () => {
  it('multi-branch: «Posibles duplicados» in the header and the apply dialog mounted', async () => {
    const wrapper = mountView()
    await flushPromises()
    const link = wrapper.get('[data-testid="customers-duplicates-link"]')
    expect(link.text()).toContain('Posibles duplicados')
    await link.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'pos-customer-duplicates' })
    expect(wrapper.find('[data-testid="apply-dialog"]').exists()).toBe(true)
  })

  it('single-branch: nothing new and no cross-branch request', async () => {
    authMock.memberships = [CENTRO]
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 2 })]
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="customers-duplicates-link"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="apply-dialog"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="mobile-status-slot"]').exists()).toBe(false)
    expect(forms(wrapper).map((form) => form.props('linkedAnswers'))).toEqual([false, false])
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
  })
})

// L10 M1 (T3b part A): «Archivar» / «Restaurar» from the row menu go through useCustomerArchive's onDone,
// which asks «¿Archivar también en otras sucursales?» for a linked customer of a multi-branch user.
describe('CustomersView — archive / restore through the linked flow (L10 M1)', () => {
  const selectRowAction = async (wrapper: ReturnType<typeof mount>, key: string) => {
    wrapper.findAllComponents({ name: 'RowActionsMenu' })[0]!.vm.$emit('select', key)
    await flushPromises()
  }

  beforeEach(() => {
    archiveCustomer.mockReset().mockResolvedValue({ id: 'c-1', fullName: 'Ana Treviño', archivedAt: '2026-12-13T10:00:00.000Z' })
    restoreCustomer.mockReset().mockResolvedValue({ id: 'c-1', fullName: 'Ana Treviño', archivedAt: null })
    linksApi.getPreference.mockResolvedValue({ mode: 'ASK' })
    linksApi.preview.mockResolvedValue({ groupId: null, source: { values: {}, redacted: [] }, branches: [] })
  })

  it('multi-branch, linked row: archiving asks to archive it in the other branches too', async () => {
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 1 })]
    const wrapper = mountView()
    await flushPromises()
    await selectRowAction(wrapper, 'archive')
    expect(archiveCustomer).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).toHaveBeenCalledWith('c-1', ['archiveCustomer'])
  })

  it('multi-branch, linked row: restoring asks with restoreCustomer', async () => {
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 1, archivedAt: '2026-12-01T10:00:00.000Z' })]
    const wrapper = mountView()
    await flushPromises()
    await selectRowAction(wrapper, 'restore')
    expect(restoreCustomer).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).toHaveBeenCalledWith('c-1', ['restoreCustomer'])
  })

  it('multi-branch, unlinked row: archives here only, no preview', async () => {
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 0 })]
    const wrapper = mountView()
    await flushPromises()
    await selectRowAction(wrapper, 'archive')
    expect(archiveCustomer).toHaveBeenCalledWith('c-1')
    expect(linksApi.preview).not.toHaveBeenCalled()
  })

  it('single-branch: archive and restore make no customer-links request', async () => {
    authMock.memberships = [CENTRO]
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 1 })]
    const wrapper = mountView()
    await flushPromises()
    await selectRowAction(wrapper, 'archive')
    expect(archiveCustomer).toHaveBeenCalledWith('c-1')
    mockState.data.value = [row({ id: 'c-1', linkedBranchCount: 1, archivedAt: '2026-12-01T10:00:00.000Z' })]
    await flushPromises()
    await selectRowAction(wrapper, 'restore')
    expect(restoreCustomer).toHaveBeenCalledWith('c-1')
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
  })
})
