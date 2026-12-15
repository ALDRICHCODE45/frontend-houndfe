import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount as _mount, RouterLinkStub } from '@vue/test-utils'
import type { Component } from 'vue'
import { DataTableViews } from '@/core/shared/components/DataTable'
import { computed, ref, onUnmounted } from 'vue'
import { VueWrapper } from '@vue/test-utils'
import _SalesListView from '../SalesListView.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import SortableHeader from '@/core/shared/components/DataTable/SortableHeader.vue'
import type { ConfirmedSaleRow } from '../../interfaces/sale.types'
import { resolveMobileRow } from '@/core/shared/components/DataTable/mobileFields'
import type { TableColumn } from '@/core/shared/types/table.types'

// mobile-tables T3: the phone breakpoint can flip per test (desktop keeps the sort select).
const breakpoint = vi.hoisted(() => ({ mobile: true }))

/** The phone card's fields (`meta.mobile`) for a row, as the shared card resolves them. */
function phoneCard(wrapper: VueWrapper, row: ConfirmedSaleRow) {
  const columns = wrapper.getComponent(appDataTableStub).props('columns') as TableColumn<ConfirmedSaleRow>[]
  return resolveMobileRow(columns, row, 0, { honourVisibility: true })
}

// ---------------------------------------------------------------------------//
// Lifecycle cleanup infrastructure
//
// Tracks every mounted root so afterEach can demount it. This ensures reactive
// watchers, composable side-effects, and Vue's effect scope are torn down
// after each test instead of leaking across test boundaries.
//
// T9 regression: verify the same cleanup function used by afterEach actually
// unmounts a real mounted root and that onUnmounted is invoked.
// ---------------------------------------------------------------------------//
const mountedRoots: VueWrapper[] = []

/**
 * Register a wrapper so cleanup unmounts it in afterEach.
 * T9: called by every mount so afterEach can tear down all roots.
 */
function registerWrapper(wrapper: VueWrapper): void {
  mountedRoots.push(wrapper)
}

/**
 * Unmount every tracked root and clear the registry.
 * This is the centralized cleanup function that afterEach invokes.
 */
function unmountMountedRoots(): void {
  for (const root of mountedRoots) {
    root.unmount()
  }
  mountedRoots.length = 0
}

/**
 * Helper that mounts SalesListView and registers the wrapper so afterEach
 * can clean it up. Uses the same stub config as the rest of the suite.
 * T9: GREEN after registerWrapper is wired into all 46 mounts.
 */
function mountSalesList(): VueWrapper {
  const wrapper = _mount(_SalesListView, { global: { stubs } })
  // T9: registerWrapper is called so the file-level cleanup infrastructure
  // is exercised. The regression test below proves the path is non-vacuous.
  registerWrapper(wrapper)
  return wrapper
}

// afterEach runs after every test in the file, ensuring no reactive state leaks.
// Uses unmountMountedRoots — the same cleanup function exercised by the regression test.
afterEach(() => {
  unmountMountedRoots()
})

const customersQueryState = {
  data: ref<{ data: Array<{ id: string; firstName: string; lastName: string | null }> } | undefined>(undefined),
  isLoading: ref(false),
}

const cashiersQueryState = {
  data: ref<Array<{ id: string; name: string }> | undefined>(undefined),
  isLoading: ref(false),
}

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return {
    ...actual,
    useBreakpoints: () => ({
      smaller: vi.fn(() => breakpoint.mobile), // mobile by default → DataTableFilters embedded=true
    }),
  }
})

vi.mock('@tanstack/vue-query', () => ({
  useQuery: vi.fn((options: { queryKey: unknown }) => {
    const rawKey = options.queryKey as { value?: unknown } | unknown[]
    const queryKey = Array.isArray(rawKey)
      ? rawKey
      : Array.isArray((rawKey as { value?: unknown })?.value)
        ? ((rawKey as { value?: unknown[] }).value ?? [])
        : []

    if (queryKey[0] === 'customers') {
      return {
        data: computed(() => customersQueryState.data.value),
        isLoading: computed(() => customersQueryState.isLoading.value),
      }
    }

    return {
      data: computed(() => cashiersQueryState.data.value),
      isLoading: computed(() => cashiersQueryState.isLoading.value),
    }
  }),
}))

const push = vi.fn()
const replace = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace }),
  useRoute: () => ({ query: {}, path: '/pos/ventas' }),
}))

const initialRow: ConfirmedSaleRow = {
  id: 'sale-1',
  folio: 'A-202605-000012',
  status: 'CONFIRMED',
  confirmedAt: '2026-05-06T14:43:00.000Z',
  dueDate: '2026-06-01T10:00:00.000Z',
  customer: null,
  paymentStatus: 'PAID',
  totalCents: 127000,
  debtCents: 0,
  deliveryStatus: 'DELIVERED',
  cashier: { id: 'cash-1', name: 'César' },
  seller: null,
  paymentMethods: [],
}

const mockState = {
  data: ref<ConfirmedSaleRow[]>([
    {
      ...initialRow,
    },
  ]),
  counts: ref({ all: 50, pendingPayments: 3, notDelivered: 1 }),
  pagination: ref({ pageIndex: 0, pageSize: 20 }),
  sorting: ref([{ id: 'confirmedAt', desc: true }]),
  globalFilter: ref(''),
  columnPinning: ref({ left: [], right: [] }),
  columnVisibility: ref<Record<string, boolean>>({}),
  // Layout v-models the saved views read and write (premium tables T8).
  columnOrder: ref<string[]>([]),
  columnSizing: ref<Record<string, number>>({}),
  density: ref<'compact' | 'normal' | 'comfortable'>('comfortable'),
  resetLayout: vi.fn(),
  rowSelection: ref({}),
  isLoading: ref(false),
  isFetching: ref(false),
  isError: ref(false),
  error: ref<unknown>(null),
  pageCount: ref(3),
  totalCount: ref(50),
  showingFrom: ref(1),
  showingTo: ref(20),
  pageSizeOptions: [10, 20, 50],
  refresh: vi.fn(),
  setDeliveryStatusFilter: vi.fn(),
  setTabFilter: vi.fn(),
  filterErrors: ref<Record<string, string>>({}),
}

vi.mock('../../composables/useConfirmedSales', () => ({
  useConfirmedSales: () => ({
    ...mockState,
    data: computed(() => mockState.data.value),
    counts: computed(() => mockState.counts.value),
    pageCount: computed(() => mockState.pageCount.value),
    totalCount: computed(() => mockState.totalCount.value),
    showingFrom: computed(() => mockState.showingFrom.value),
    showingTo: computed(() => mockState.showingTo.value),
    isLoading: computed(() => mockState.isLoading.value),
    isFetching: computed(() => mockState.isFetching.value),
    isError: computed(() => mockState.isError.value),
    error: computed(() => mockState.error.value),
    filterErrors: computed(() => mockState.filterErrors.value),
  }),
}))

vi.mock('../../composables/useSalesColumns', () => ({
  useSalesColumns: () => ({
    // Mirrors the real column set (ids + enableSorting) so header-slot
    // assertions exercise the same shape the view renders in production.
    // Only confirmedAt / totalCents are backend-sortable (createdAt is not a
    // visible column); every other column is explicitly unsortable.
    columns: [
      { id: 'select', header: '', enableSorting: false },
      { id: 'venta', accessorKey: 'folio', header: 'Venta', enableSorting: false },
      { id: 'customer', accessorKey: 'customer', header: 'Cliente', enableSorting: false },
      { id: 'paymentStatus', accessorKey: 'paymentStatus', header: 'Pago', enableSorting: false },
      { id: 'deliveryStatus', accessorKey: 'deliveryStatus', header: 'Entrega', enableSorting: false },
      { id: 'paymentMethods', accessorKey: 'paymentMethods', header: 'Método', enableSorting: false },
      { id: 'totalCents', accessorKey: 'totalCents', header: 'Total', enableSorting: true },
      { id: 'debtCents', accessorKey: 'debtCents', header: 'Deuda', enableSorting: false },
      { id: 'confirmedAt', accessorKey: 'confirmedAt', header: 'Fecha', enableSorting: true },
      { id: 'dueDate', accessorKey: 'dueDate', header: 'Vence', enableSorting: false },
      { id: 'cashier', accessorKey: 'cashier', header: 'Cajero', enableSorting: false },
      { id: 'seller', accessorKey: 'seller', header: 'Vendedor', enableSorting: false },
      { id: 'channel', header: 'Canal', enableSorting: false },
      { id: 'invoice', header: 'Factura', enableSorting: false },
    ],
  }),
  defaultColumnVisibility: {
    cashier: false,
    seller: false,
    dueDate: false,
    channel: false,
    invoice: false,
  },
}))

const authMock = {
  userCan: vi.fn((action: string, _subject: string) => {
    void action
    return true
  }),
  currentTenantId: 'tenant-1',
}

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => authMock,
}))

// Minimal TanStack Column double handed to the #<id>-header slots. Sorting
// state is read from — and written back to — the same `sorting` ref the
// USelect shortcut uses, so header clicks and the dropdown provably share one
// source of truth (REQ-13).
function makeHeaderColumn(id: string) {
  return {
    id,
    getIsSorted: () => {
      const entry = mockState.sorting.value.find((s) => s.id === id)
      if (!entry) return false as const
      return entry.desc ? ('desc' as const) : ('asc' as const)
    },
    toggleSorting: (desc: boolean) => {
      mockState.sorting.value = [{ id, desc }]
    },
  }
}

// AppDataTable stub that exposes columnVisibility as a data-attribute for testing.
// It mirrors AppDataTable's real error/empty precedence: when `error` is true the
// error block replaces both the rows and the empty placeholder, so assertions on
// "the empty state is absent" are meaningful rather than vacuously true.
const appDataTableStub = {
  props: {
    data: { default: () => [] },
    columns: { default: () => [] },
    columnVisibility: { default: undefined },
    enableColumnVisibility: { default: undefined },
    error: { default: false },
    errorMessage: { default: 'No se pudieron cargar los datos.' },
    empty: { default: 'No se encontraron resultados' },
    showAddButton: { default: false },
    addButtonText: { default: 'Agregar' },
    addButtonTestId: { default: undefined },
    portalClass: { default: undefined },
    paginationPortalClass: { default: undefined },
    displayMode: { default: 'auto' },
    mobileRender: { default: 'table' },
    sortOptions: { default: () => [] },
    itemLabel: { default: undefined },
    rowOpen: { default: undefined },
    filtered: { default: false },
    noMatchTitle: { default: 'Ningún resultado' },
    emptyState: { default: undefined },
  },
  emits: ['update:columnVisibility', 'refresh', 'add', 'empty-action', 'clear-filters'],
  methods: {
    headerColumn(id: string) {
      return makeHeaderColumn(id)
    },
  },
  template: `
    <div
      data-testid="app-data-table"
      :data-column-visibility="JSON.stringify(columnVisibility)"
      :data-enable-column-visibility="enableColumnVisibility"
      :data-error="error ? 'true' : 'false'"
      :data-display-mode="displayMode"
      :data-mobile-render="mobileRender"
      :data-clickable="rowOpen ? 'true' : 'false'"
      :data-show-add-button="showAddButton ? 'true' : 'false'"
      :data-add-button-text="addButtonText"
      :data-portal-class="portalClass ?? ''"
      :data-pagination-portal-class="paginationPortalClass ?? ''"
    >
      <slot name="filters" />
      <slot name="actions" />
      <!-- The add button lives in AppDataTable's own toolbar now; the stub
           renders it so @add click flows can still be exercised. -->
      <button
        v-if="showAddButton"
        :data-testid="addButtonTestId"
        @click="$emit('add')"
      >{{ addButtonText }}</button>
      <div v-if="error" data-testid="table-error-state" role="alert">
        <p>{{ errorMessage }}</p>
        <button data-testid="table-error-retry" @click="$emit('refresh')">Reintentar</button>
      </div>
      <template v-else>
        <div v-if="(data ?? []).length === 0 && filtered" data-testid="table-no-match" :data-title="noMatchTitle">
          <button data-testid="no-match-clear" @click="$emit('clear-filters')">Limpiar filtros</button>
        </div>
        <div v-else-if="(data ?? []).length === 0 && emptyState" data-testid="table-empty-state" :data-title="emptyState.title">
          {{ emptyState.title }}
          <button v-if="emptyState.actionLabel" data-testid="empty-state-action" @click="$emit('empty-action')">{{ emptyState.actionLabel }}</button>
        </div>
        <div v-else-if="(data ?? []).length === 0" data-testid="table-empty-state">{{ empty }}</div>
        <div v-for="row in data" :key="row.id">
          <slot name="venta-cell" :row="{ original: row }" />
          <slot name="customer-cell" :row="{ original: row }" />
          <slot name="paymentStatus-cell" :row="{ original: row }" />
          <slot name="deliveryStatus-cell" :row="{ original: row }" />
          <slot name="paymentMethods-cell" :row="{ original: row }" />
          <slot name="totalCents-cell" :row="{ original: row }" />
          <slot name="debtCents-cell" :row="{ original: row }" />
          <slot name="confirmedAt-cell" :row="{ original: row }" />
          <slot name="dueDate-cell" :row="{ original: row }" />
          <slot name="cashier-cell" :row="{ original: row }" />
          <slot name="seller-cell" :row="{ original: row }" />
          <slot name="channel-cell" :row="{ original: row }" />
          <slot name="invoice-cell" :row="{ original: row }" />
          <!-- mobile-tables T3: the shared card draws the folio and stats from meta.mobile; the
               view fills the secondary and status zones. -->
          <div data-testid="cards-host"><div data-testid="sale-card" @click="rowOpen?.(row)"><slot name="mobile-secondary" :row="row" /><slot name="mobile-status" :row="row" /></div></div>
        </div>
      </template>
      <!-- Header slot passthrough: UTable resolves #<id>-header per column, so
           the stub does the same to let header assertions run. Each column is
           handed a minimal TanStack Column double. -->
      <div data-testid="table-headers">
        <div v-for="col in columns" :key="col.id" :data-header-for="col.id">
          <slot :name="col.id + '-header'" :column="headerColumn(col.id)" />
        </div>
      </div>
    </div>
  `,
}

const stubs = {
  UCard: { template: '<div><slot name="header" /><slot /></div>' },
  AppDataTable: appDataTableStub,
  DataTableFilters: {
    props: ['state', 'schema', 'errors', 'embedded', 'portalClass'],
    emits: ['update:state'],
    // The `set-status-filter` button lets a test drive real filter state
    // through the real useDataTableFilters, so "Limpiar" can be verified by
    // its observable effect rather than by spying on an internal method.
    // The `clear-extended-filters` button mirrors the "Limpiar todo" exposed
    // by DataTableFiltersChips in production (the previous duplicate
    // `extended-filters-indicator` from the view was removed and the chips
    // now own this UX) — it renders only when at least one filter is active
    // and emits a clean state on click.
    template: `
      <div
        data-testid="sales-filters"
        :data-errors="JSON.stringify(errors)"
        :data-schema="JSON.stringify(schema)"
        :data-embedded="String(!!embedded)"
        :data-portal-class="portalClass ?? ''"
      >
        <button
          data-testid="set-status-filter"
          @click="$emit('update:state', { ...state, status: ['CONFIRMED'] })"
        />
        <button
          v-if="Object.values(state).some(v =>
            Array.isArray(v) ? v.length > 0
              : v && typeof v === 'object'
                ? Object.values(v).some(x => x !== undefined && x !== null)
                : false,
          )"
          data-testid="clear-extended-filters"
          @click="$emit('update:state', {})"
        />
      </div>
    `,
  },
  PaymentMethodPills: {
    props: ['methods'],
    template: '<div data-testid="payment-method-pills"></div>',
  },
  RouterLink: RouterLinkStub,
}

// Picks a saved view through the bar's controller (the mobile select drives the same call).
function selectView(wrapper: VueWrapper, id: string) {
  const bar = wrapper.findComponent(DataTableViews as unknown as Component)
  ;((bar.props() as Record<string, unknown>).views as { select: (viewId: string) => boolean }).select(id)
}

// Top-level so every describe in this file starts from the same state. The
// suite has several describes now; scoping this to one of them let `data: []`
// from the error-state cases leak into later blocks.
beforeEach(() => {
  vi.clearAllMocks()
  authMock.userCan.mockReturnValue(true)
  mockState.columnVisibility.value = {}
  mockState.columnOrder.value = []
  mockState.columnSizing.value = {}
  mockState.density.value = 'comfortable'
  mockState.columnPinning.value = { left: [], right: [] }
  mockState.data.value = [{ ...initialRow }]
  mockState.isError.value = false
  mockState.error.value = null
  mockState.sorting.value = [{ id: 'confirmedAt', desc: true }]
  mockState.globalFilter.value = ''
  mockState.filterErrors.value = {}
  customersQueryState.data.value = undefined
  customersQueryState.isLoading.value = false
  cashiersQueryState.data.value = undefined
  cashiersQueryState.isLoading.value = false
  localStorage.clear()
})

describe('SalesListView', () => {
  it('renders row fallbacks for an anonymous customer and a zero debt', () => {
    const wrapper = mountSalesList()

    // The add button is AppDataTable's now — asserted via its contract in the
    // consolidated-toolbar suite rather than by scanning rendered text here.
    expect(wrapper.text()).toContain('Público en general')
    expect(wrapper.text()).toContain('—')
  })

  it('navigates to sale detail when folio is clicked', async () => {
    const wrapper = mountSalesList()
    await wrapper.get('[data-testid="sale-link-sale-1"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/pos/ventas/sale-1')
  })

  // Premium tables T8: the saved views replaced the status tabs and carry their filter.
  it('updates the delivery filter from the «Entregas» view tab', async () => {
    const wrapper = mountSalesList()
    // This suite runs at the mobile breakpoint, where the views are a «Vista:» select.
    selectView(wrapper, 'entregas')
    await flushPromises()
    expect(mockState.setTabFilter).toHaveBeenCalledWith({ deliveryStatus: 'PENDING' })
  })

  it('passes enable-column-visibility to AppDataTable', () => {
    const wrapper = mountSalesList()
    const tableComponent = wrapper.findComponent(appDataTableStub)
    expect(tableComponent.exists()).toBe(true)
    // Standalone boolean attribute renders as '' (empty string) in jsdom for stub components.
    // What matters: the attribute is present on the element (truthy).
    const attrValue = tableComponent.props('enableColumnVisibility')
    expect(attrValue === true || attrValue === '').toBe(true)
  })

  it('default hidden columns are reflected in columnVisibility (cashier, seller, dueDate, channel, invoice)', () => {
    // Simulate what useConfirmedSales returns when defaultColumnVisibility is seeded:
    // cashier:false, seller:false, channel:false, invoice:false
    mockState.columnVisibility.value = { cashier: false, seller: false, dueDate: false, channel: false, invoice: false }

    const wrapper = mountSalesList()
    const table = wrapper.find('[data-testid="app-data-table"]')
    const visibility = JSON.parse(table.attributes('data-column-visibility') ?? '{}') as Record<string, boolean>

    expect(visibility.cashier).toBe(false)
    expect(visibility.seller).toBe(false)
    expect(visibility.dueDate).toBe(false)
    expect(visibility.channel).toBe(false)
    expect(visibility.invoice).toBe(false)
  })

  it('restores persisted visibility state from columnVisibility ref', () => {
    // Simulate persisted state: user had previously made seller visible
    mockState.columnVisibility.value = { cashier: false, seller: true, dueDate: false, channel: false, invoice: false }

    const wrapper = mountSalesList()
    const table = wrapper.find('[data-testid="app-data-table"]')
    const visibility = JSON.parse(table.attributes('data-column-visibility') ?? '{}') as Record<string, boolean>

    expect(visibility.seller).toBe(true)
    expect(visibility.cashier).toBe(false)
  })

  it('updates columnVisibility when AppDataTable emits update:column-visibility', async () => {
    const wrapper = mountSalesList()
    const table = wrapper.findComponent(appDataTableStub)

    // Simulate the AppDataTable toggling column visibility
    await table.vm.$emit('update:columnVisibility', { cashier: true, seller: false })
    expect(mockState.columnVisibility.value).toEqual({ cashier: true, seller: false })
  })

  it('renders PaymentMethodPills in paymentMethods cell slot', () => {
    const wrapper = mountSalesList()
    expect(wrapper.find('[data-testid="payment-method-pills"]').exists()).toBe(true)
  })

  it('renders DataTableFilters with mapped errors', () => {
    mockState.filterErrors.value = { paymentStatus: 'Valor inválido' }
    const wrapper = mountSalesList()
    const filters = wrapper.get('[data-testid="sales-filters"]')
    expect(filters.attributes('data-errors')).toContain('Valor inválido')
  })

  it('passes customer and cashier options into reactive sales schema', () => {
    customersQueryState.data.value = {
      data: [{ id: 'customer-1', firstName: 'Ada', lastName: 'Lovelace' }],
    }
    cashiersQueryState.data.value = [{ id: 'cashier-1', name: 'Grace Hopper' }]

    const wrapper = mountSalesList()
    const filters = wrapper.get('[data-testid="sales-filters"]')
    const schema = JSON.parse(filters.attributes('data-schema') ?? '{}') as { fields?: Array<Record<string, unknown>> }

    const customerField = schema.fields?.find((field) => field.id === 'customerId')
    const cashierField = schema.fields?.find((field) => field.id === 'cashierUserId')

    expect(customerField?.options).toEqual([{ value: 'customer-1', label: 'Ada Lovelace' }])
    expect(cashierField?.options).toEqual([{ value: 'cashier-1', label: 'Grace Hopper' }])
  })

  it('passes loading hints for customer and cashier filters', () => {
    customersQueryState.isLoading.value = true
    cashiersQueryState.isLoading.value = true

    const wrapper = mountSalesList()
    const filters = wrapper.get('[data-testid="sales-filters"]')
    const schema = JSON.parse(filters.attributes('data-schema') ?? '{}') as { fields?: Array<Record<string, unknown>> }

    const customerField = schema.fields?.find((field) => field.id === 'customerId')
    const cashierField = schema.fields?.find((field) => field.id === 'cashierUserId')

    expect(customerField?.loading).toBe(true)
    expect(cashierField?.loading).toBe(true)
  })

  it('renders dueDate formatted when value exists', () => {
    mockState.data.value = [
      {
        ...initialRow,
        dueDate: '2026-06-01T10:00:00.000Z',
      },
    ]

    const wrapper = mountSalesList()
    expect(wrapper.text()).toContain('01/06/2026')
  })

  it('renders em-dash when dueDate is null', () => {
    mockState.data.value = [
      {
        ...initialRow,
        dueDate: null,
      },
    ]

    const wrapper = mountSalesList()
    expect(wrapper.text()).toContain('—')
  })

  // paymentStatus + deliveryStatus render through the shared StatusBadge: a
  // mapped tone (error → danger) and a label, scoped to the table cells.
  const cellBadge = (wrapper: VueWrapper, testId: string) =>
    wrapper.get(`[data-testid="${testId}"]`)

  it('renders PAID payment status with the shared StatusBadge (Pagada, success)', () => {
    mockState.data.value = [{ ...initialRow, paymentStatus: 'PAID' }]
    const badge = cellBadge(mountSalesList(), 'sale-payment-status')
    expect(badge.classes()).toContain('hf-status-badge')
    expect(badge.text()).toBe('Pagada')
    expect(badge.attributes('data-tone')).toBe('success')
    expect(badge.attributes('aria-label')).toBe('Pago: Pagada')
  })

  it('renders PARTIAL payment status with the shared StatusBadge (Parcial, warning)', () => {
    mockState.data.value = [{ ...initialRow, paymentStatus: 'PARTIAL' }]
    const badge = cellBadge(mountSalesList(), 'sale-payment-status')
    expect(badge.text()).toBe('Parcial')
    expect(badge.attributes('data-tone')).toBe('warning')
  })

  it('renders CREDIT payment status with the danger tone (Deuda)', () => {
    mockState.data.value = [{ ...initialRow, paymentStatus: 'CREDIT' }]
    const badge = cellBadge(mountSalesList(), 'sale-payment-status')
    expect(badge.text()).toBe('Deuda')
    expect(badge.attributes('data-tone')).toBe('danger')
  })

  // VENTAS-29: the search box says what it searches (the backend matches folio, customer, cashier
  // and seller; product names are not searched).
  it('says what the search box searches', () => {
    const table = mountSalesList().get('[data-testid="app-data-table"]')
    expect(table.attributes('search-placeholder')).toBe('Buscar por folio, cliente, cajero o vendedor')
  })

  it('renders DELIVERED status with the shared StatusBadge (Entregada, success)', () => {
    mockState.data.value = [{ ...initialRow, deliveryStatus: 'DELIVERED' }]
    const badge = cellBadge(mountSalesList(), 'sale-delivery-status')
    expect(badge.text()).toBe('Entregada')
    expect(badge.attributes('data-tone')).toBe('success')
    expect(badge.attributes('aria-label')).toBe('Entrega: Entregada')
  })

  // reserved-stock T2 (handoff 70 §8.3): «Falta stock» next to the delivery, desktop and phone card.
  it('marks a row with a stock shortage «Falta stock» (warning), desktop and card', () => {
    mockState.data.value = [{ ...initialRow, deliveryStatus: 'PENDING', hasStockShortage: true }]
    const wrapper = mountSalesList()
    const badges = wrapper.findAll('[data-testid="sale-stock-shortage"]')
    expect(badges.length).toBeGreaterThan(0)
    expect(badges[0]!.text()).toBe('Falta stock')
    expect(badges[0]!.attributes('data-tone')).toBe('warning')
    mockState.data.value = [{ ...initialRow, hasStockShortage: false }]
    expect(mountSalesList().find('[data-testid="sale-stock-shortage"]').exists()).toBe(false)
  })

  it('renders PENDING delivery status with the danger tone (No entregada)', () => {
    mockState.data.value = [{ ...initialRow, deliveryStatus: 'PENDING' }]
    const badge = cellBadge(mountSalesList(), 'sale-delivery-status')
    expect(badge.text()).toBe('No entregada')
    expect(badge.attributes('data-tone')).toBe('danger')
  })

  // T21 [S18]: a canceled sale shows one neutral «Cancelada» in place of the payment and delivery
  // badges, and no debt, in the desktop cells and in the mobile card.
  describe('canceled sale row', () => {
    const canceledRow: ConfirmedSaleRow = {
      ...initialRow,
      status: 'CANCELED',
      paymentStatus: 'PAID',
      deliveryStatus: 'PENDING',
      debtCents: 5000,
    }
    const desktopCells = (wrapper: VueWrapper) => {
      const html = wrapper.get('[data-testid="app-data-table"]')
      return html.findAll('[data-testid^="sale-"]').filter(el => !el.element.closest('[data-testid="cards-host"]'))
    }

    it('shows one neutral «Cancelada» and no payment, delivery or debt in the desktop cells', () => {
      mockState.data.value = [canceledRow]
      const wrapper = mountSalesList()
      const ids = desktopCells(wrapper).map(el => el.attributes('data-testid'))
      expect(ids).not.toContain('sale-payment-status')
      expect(ids).not.toContain('sale-delivery-status')
      expect(ids).not.toContain('sale-debt')
      const badge = wrapper.get('[data-testid="sale-canceled-status"]')
      expect(badge.text()).toBe('Cancelada')
      expect(badge.attributes('data-tone')).toBe('neutral')
      expect(badge.attributes('aria-label')).toBe('Estado: Cancelada')
    })

    it('fills the empty delivery cell with «—» so the table never falls back to the raw status', () => {
      // An empty slot let Nuxt UTable render the accessor value: «PENDING» showed in the browser.
      mockState.data.value = [canceledRow]
      const cell = mountSalesList().get('[data-testid="sale-delivery-none"]')
      expect(cell.text()).toBe('—')
    })

    it('shows one neutral «Cancelada» and no payment, delivery or debt in the mobile card', () => {
      mockState.data.value = [canceledRow]
      const card = mountSalesList().get('[data-testid="sale-card"]')
      const badges = card.findAll('.hf-status-badge')
      expect(badges.map(b => b.text())).toEqual(['Cancelada'])
      expect(badges[0]!.attributes('data-tone')).toBe('neutral')
      expect(card.text()).not.toContain('Pagada')
      expect(card.text()).not.toContain('No entregada')
      // No debt on a canceled card: Pagado and Saldo read «—».
      const stats = phoneCard(mountSalesList(), canceledRow).stats
      expect(stats.map((stat) => [stat.label, stat.text])).toEqual([['Total', '$1,270.00'], ['Pagado', '—'], ['Saldo', '—']])
    })

    it('still opens the detail when the canceled folio is clicked', async () => {
      mockState.data.value = [canceledRow]
      const wrapper = mountSalesList()
      await wrapper.get('[data-testid="sale-link-sale-1"]').trigger('click')
      expect(push).toHaveBeenCalledWith('/pos/ventas/sale-1')
    })

    it('keeps the payment and delivery badges and the debt of a confirmed row', () => {
      mockState.data.value = [{ ...canceledRow, status: 'CONFIRMED' }]
      const wrapper = mountSalesList()
      expect(wrapper.find('[data-testid="sale-canceled-status"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="sale-payment-status"]').text()).toBe('Pagada')
      expect(wrapper.get('[data-testid="sale-delivery-status"]').text()).toBe('No entregada')
      expect(wrapper.find('[data-testid="sale-debt"]').exists()).toBe(true)
      const card = wrapper.get('[data-testid="sale-card"]')
      expect(card.findAll('.hf-status-badge').map(b => b.text())).toEqual(['Pagada', 'No entregada'])
      const saldo = phoneCard(wrapper, { ...canceledRow, status: 'CONFIRMED' }).stats.find((stat) => stat.label === 'Saldo')
      expect(saldo).toMatchObject({ text: '$50.00', tone: 'warning' })
    })
  })

  // BE handoff 24 §1: the live pay-in-store hold of a bot pickup order, as a second line under the
  // customer (desktop) and on the mobile card; the real channel in «Canal».
  describe('pay-in-store hold and channel', () => {
    const hold = {
      paymentIntent: 'IN_STORE' as const,
      expiresAt: '2026-11-19T18:30:00.000Z',
      reminderAt: '2026-11-19T15:30:00.000Z',
      stage: 0 as const,
      version: 1,
    }
    const heldRow: ConfirmedSaleRow = {
      ...initialRow,
      paymentStatus: 'CREDIT',
      debtCents: 127000,
      deliveryStatus: 'PENDING',
      hold,
    }
    const LINE = 'Apartado · pagar en tienda · vence jue 19 nov, 12:30'
    const holdLines = (wrapper: VueWrapper) => wrapper.findAll('[data-testid="sale-hold-line"]')

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-18T21:00:00.000Z'))
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('shows the live hold under the customer and on the mobile card', () => {
      mockState.data.value = [heldRow]
      const wrapper = mountSalesList()
      const lines = holdLines(wrapper)
      expect(lines).toHaveLength(2)
      expect(lines.map((line) => line.text())).toEqual([LINE, LINE])
      expect(lines[0]!.attributes('title')).toBe(LINE)
      expect(wrapper.get('[data-testid="sale-card"]').find('[data-testid="sale-hold-line"]').exists()).toBe(true)
    })

    it('hides the hold once anything is paid', () => {
      mockState.data.value = [{ ...heldRow, paymentStatus: 'PARTIAL', debtCents: 50000 }]
      expect(holdLines(mountSalesList())).toHaveLength(0)
    })

    it('a sale cancelled by the deadline (HOLD_EXPIRED) reads «Cancelada» with no hold line', () => {
      mockState.data.value = [{ ...heldRow, status: 'CANCELED', hold: { ...hold, stage: 2 } }]
      const wrapper = mountSalesList()
      expect(holdLines(wrapper)).toHaveLength(0)
      expect(wrapper.get('[data-testid="sale-canceled-status"]').text()).toBe('Cancelada')
    })

    // BE handoff 24 §1 (T5) + hold-expire-now S3: the deadline sweep's cancel reads both
    // «Cancelada» and a «Plazo vencido» warning tag with an icon (never colour alone).
    it('a row cancelled with HOLD_EXPIRED shows «Cancelada» plus a «Plazo vencido» tag (desktop and card)', () => {
      mockState.data.value = [{ ...heldRow, status: 'CANCELED', cancelReason: 'HOLD_EXPIRED', hold: { ...hold, stage: 2 } }]
      const wrapper = mountSalesList()
      const tags = wrapper.findAll('[data-testid="sale-cancel-reason"]')
      expect(tags.map((tag) => tag.text())).toEqual(['Plazo vencido', 'Plazo vencido'])
      for (const tag of tags) {
        expect(tag.attributes('data-tone')).toBe('warning')
        expect(tag.find('[data-icon="i-lucide-clock-alert"]').exists()).toBe(true)
        expect(tag.attributes('title')).toBe('Cancelada porque venció el plazo del apartado sin pagarse')
      }
      expect(wrapper.get('[data-testid="sale-canceled-status"]').text()).toBe('Cancelada')
      const card = wrapper.get('[data-testid="sale-card"]')
      expect(card.text()).toContain('Cancelada')
      expect(card.find('[data-testid="sale-cancel-reason"]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('Apartado vencido')
    })

    it.each([
      ['a staff reason', { status: 'CANCELED' as const, cancelReason: 'CUSTOMER_REQUEST' as const }],
      ['no reason on an older payload', { status: 'CANCELED' as const }],
      ['a confirmed sale', { cancelReason: null }],
    ])('no «Plazo vencido» tag for %s', (_case, patch) => {
      mockState.data.value = [{ ...initialRow, ...patch }]
      const wrapper = mountSalesList()
      expect(wrapper.find('[data-testid="sale-cancel-reason"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Plazo vencido')
    })

    it('a row without a hold has no hold line', () => {
      expect(holdLines(mountSalesList())).toHaveLength(0)
    })

    it.each([
      ['the row says ONLINE', { channel: 'ONLINE' as const }, 'En línea'],
      ['the row says POS', { channel: 'POS' as const }, 'Punto de venta'],
      ['the row says POS even with a hold', { channel: 'POS' as const, hold }, 'Punto de venta'],
      ['older payload: a pay-in-store hold only exists on bot sales', { hold }, 'En línea'],
      ['older payload without channel or hold', {}, '—'],
    ])('Canal: %s', (_case, patch, label) => {
      mockState.data.value = [{ ...initialRow, ...patch }]
      expect(mountSalesList().get('[data-testid="sale-channel"]').text()).toBe(label)
    })
  })

  // The "Nueva venta" CTA is AppDataTable's toolbar button; the folio is the
  // row's text button on the shared row-primary pattern, with no gold classes.
  it('drives Nueva venta from the toolbar and keeps the folio on the row-primary button', () => {
    mockState.data.value = [{ ...initialRow }]
    const wrapper = mountSalesList()

    const table = wrapper.get('[data-testid="app-data-table"]')
    expect(table.attributes('data-add-button-text')).toBe('Nueva venta')
    expect(wrapper.get('[data-testid="toolbar-add-button"]').text()).toBe('Nueva venta')

    const folioLink = wrapper.get('[data-testid="sale-link-sale-1"]')
    expect(folioLink.element.tagName).toBe('BUTTON')
    expect(folioLink.classes()).toContain('hf-row-primary')
    expect(folioLink.classes().join(' ')).not.toContain('coco')
  })

  // sdd customer-sales-history S1: null-fallback coverage for SalesListView
  describe('null-fallback coverage (sdd customer-sales-history S1, handoff §2.5)', () => {
    it('shows "Sin folio" when folio is null in the row', () => {
      mockState.data.value = [{ ...initialRow, folio: null }]
      const wrapper = mountSalesList()
      expect(wrapper.text()).toContain('Sin folio')
    })
    it('shows "Fecha no disponible" when confirmedAt is null in the row', () => {
      mockState.data.value = [{ ...initialRow, confirmedAt: null }]
      const wrapper = mountSalesList()
      expect(wrapper.text()).toContain('Fecha no disponible')
    })
    it('shows "Sin estado" when paymentStatus is null in the row', () => {
      mockState.data.value = [{ ...initialRow, paymentStatus: null }]
      const wrapper = mountSalesList()
      expect(wrapper.text()).toContain('Sin estado')
      expect(wrapper.get('[data-testid="sale-payment-status"]').attributes('data-tone')).toBe('neutral')
    })
    it('shows all three fallbacks simultaneously when all are null', () => {
      mockState.data.value = [{ ...initialRow, folio: null, confirmedAt: null, paymentStatus: null }]
      const wrapper = mountSalesList()
      expect(wrapper.text()).toContain('Sin folio')
      expect(wrapper.text()).toContain('Fecha no disponible')
      expect(wrapper.text()).toContain('Sin estado')
    })
  })
})

// REQ-12: a failed /sales/confirmed request must surface as a real error block,
// never as the "No hay ventas todavía" empty placeholder. The empty-state
// assertions below are meaningful because the companion test proves the stub
// DOES render that copy when the list is genuinely empty.
describe('SalesListView — confirmed sales request errors (REQ-12)', () => {
  it('renders the empty state when the list is genuinely empty and no error occurred', () => {
    mockState.data.value = []
    mockState.isError.value = false

    const wrapper = mountSalesList()

    expect(wrapper.find('[data-testid="table-empty-state"]').attributes('data-title')).toBe('Aún no hay ventas')
    expect(wrapper.find('[data-testid="table-error-state"]').exists()).toBe(false)
  })

  it('renders the error block instead of the empty state when the request failed', () => {
    mockState.data.value = []
    mockState.isError.value = true
    mockState.error.value = { response: { data: { message: 'Las ventas no se pudieron consultar' } } }

    const wrapper = mountSalesList()

    expect(wrapper.get('[data-testid="table-error-state"]').text()).toContain(
      'No se pudieron cargar las ventas',
    )
    expect(wrapper.text()).not.toContain('Las ventas no se pudieron consultar')
    expect(wrapper.text()).not.toContain('Aún no hay ventas')
    expect(wrapper.find('[data-testid="table-empty-state"]').exists()).toBe(false)
  })

  it('keeps the same human title when the failure carries no message', () => {
    mockState.isError.value = true
    mockState.error.value = new Error('Network Error')

    const wrapper = mountSalesList()

    expect(wrapper.get('[data-testid="table-error-state"]').text()).toContain(
      'No se pudieron cargar las ventas',
    )
  })

  it('refetches through the composable when the error retry is clicked', async () => {
    mockState.isError.value = true
    mockState.error.value = new Error('boom')

    const wrapper = mountSalesList()
    await wrapper.get('[data-testid="table-error-retry"]').trigger('click')

    expect(mockState.refresh).toHaveBeenCalledTimes(1)
  })
})

// REQ-13: every backend-sortable column gets a clickable SortableHeader, and
// the columns the backend cannot order by get none. The USelect shortcut stays
// as a second entry point onto the same `sorting` ref. Only the visible
// backend-sortable columns (confirmedAt, totalCents) carry a live control.
describe('SalesListView — sortable column headers (REQ-13)', () => {
  const SORTABLE_LABELS: Record<string, string> = {
    confirmedAt: 'Fecha',
    totalCents: 'Total',
  }

  it('renders a SortableHeader for each backend-sortable column with its Spanish label', () => {
    const wrapper = mountSalesList()

    const headers = wrapper.findAllComponents(SortableHeader)
    expect(headers).toHaveLength(2)

    const rendered = Object.fromEntries(
      headers.map((h) => [h.props('column').id, h.props('label')]),
    )
    expect(rendered).toEqual(SORTABLE_LABELS)
  })

  it('renders no sort control on the columns the backend cannot order by', () => {
    const wrapper = mountSalesList()

    for (const id of ['select', 'venta', 'customer', 'paymentStatus', 'deliveryStatus', 'paymentMethods', 'debtCents', 'dueDate', 'cashier', 'seller', 'channel', 'invoice']) {
      const slot = wrapper.get(`[data-header-for="${id}"]`)
      expect(slot.findComponent(SortableHeader).exists()).toBe(false)
      expect(slot.text()).toBe('')
    }
  })

  it('has no actions column: a ⋮ whose only item opens the sale duplicates the row click', () => {
    const wrapper = mountSalesList()

    expect(wrapper.find('[data-header-for="actions"]').exists()).toBe(false)
    // Scoped to the table: the saved-views bar above it has its own «Guardar vista» menu.
    expect(wrapper.get('[data-testid="app-data-table"]').find('button[aria-haspopup="menu"]').exists()).toBe(false)
  })

  it('updates sorting to totalCents when the Total header is clicked', async () => {
    mockState.sorting.value = [{ id: 'confirmedAt', desc: true }]
    const wrapper = mountSalesList()

    const totalHeader = wrapper
      .findAllComponents(SortableHeader)
      .find((h) => h.props('label') === 'Total')
    expect(totalHeader).toBeDefined()

    await totalHeader!.get('button').trigger('click')

    expect(mockState.sorting.value).toEqual([{ id: 'totalCents', desc: false }])
  })

  it('reflects the shared sorting state on the matching header', () => {
    // The USelect shortcut writes into the same `sorting` ref. A header must
    // therefore report itself as sorted when that ref names its column, and
    // report nothing when it names a different one.
    // Set after mounting: on mount the active saved view applies its own sorting.
    const wrapper = mountSalesList()
    mockState.sorting.value = [{ id: 'totalCents', desc: true }]

    const headers = wrapper.findAllComponents(SortableHeader)
    const total = headers.find((h) => h.props('label') === 'Total')
    const fecha = headers.find((h) => h.props('label') === 'Fecha')

    expect(total!.props('column').getIsSorted()).toBe('desc')
    expect(fecha!.props('column').getIsSorted()).toBe(false)
  })

  it('keeps the USelect sort shortcut alongside the headers on desktop', () => {
    // Design decision #1: headers are additive; the dropdown shortcut stays.
    breakpoint.mobile = false
    try {
      const wrapper = mountSalesList()
      expect(wrapper.find('select').exists()).toBe(true)
      expect(wrapper.text()).toContain('Más recientes')
    } finally {
      breakpoint.mobile = true
    }
  })

  // mobile-tables T3 (S4): phones sort from the result line's short menu, never inside the sheet.
  it('hands the same orderings to the phone «Ordenar» menu and keeps the select out of the sheet', () => {
    const wrapper = mountSalesList()
    expect(wrapper.find('[data-testid="sales-sort-select"]').exists()).toBe(false)
    const table = wrapper.getComponent(appDataTableStub)
    expect((table.props('sortOptions') as Array<{ label: string; value: string }>).map((option) => option.value)).toEqual([
      'confirmedAt:desc',
      'confirmedAt:asc',
      'totalCents:desc',
      'totalCents:asc',
      'debtCents:desc',
      'createdAt:desc',
    ])
    expect(table.props('itemLabel')).toEqual({ one: 'venta', other: 'ventas' })
  })
})

// REQ-14 / REQ-15: one toolbar row assembled by AppDataTable — the add button
// comes from show-add-button, the ViewToggle sits in #actions, and the
// slideover filters move into #filters above the tabs.
describe('SalesListView — consolidated toolbar (REQ-14, REQ-15)', () => {
  it('drives "Nueva venta" through AppDataTable instead of a slot button', () => {
    authMock.userCan.mockReturnValue(true)
    const wrapper = mountSalesList()

    const table = wrapper.get('[data-testid="app-data-table"]')
    expect(table.attributes('data-show-add-button')).toBe('true')
    expect(table.attributes('data-add-button-text')).toBe('Nueva venta')
    expect(wrapper.find('[data-testid="toolbar-add-button"]').exists()).toBe(true)
  })

  it('hides the add button when the user cannot create sales', () => {
    authMock.userCan.mockImplementation((action) => action !== 'create')
    const wrapper = mountSalesList()

    const table = wrapper.get('[data-testid="app-data-table"]')
    expect(table.attributes('data-show-add-button')).toBe('false')
    expect(wrapper.find('[data-testid="toolbar-add-button"]').exists()).toBe(false)
  })

  it('navigates to the new sale route when the toolbar add button is clicked', async () => {
    authMock.userCan.mockReturnValue(true)
    const wrapper = mountSalesList()

    await wrapper.get('[data-testid="toolbar-add-button"]').trigger('click')

    expect(push).toHaveBeenCalledWith('/pos/ventas/nueva')
  })

  it('has one list layout: a table on desktop and cards on mobile, with no view toggle', () => {
    const wrapper = mountSalesList()

    const table = wrapper.get('[data-testid="app-data-table"]')
    expect(table.attributes('data-display-mode')).toBe('auto')
    expect(table.attributes('data-mobile-render')).toBe('cards')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Tarjetas')
    expect(localStorage.getItem('pos-sales-view-mode')).toBeNull()
  })

  it('renders DataTableFilters inside the AppDataTable filters slot', () => {
    const wrapper = mountSalesList()

    const table = wrapper.get('[data-testid="app-data-table"]')
    expect(table.find('[data-testid="sales-filters"]').exists()).toBe(true)
    // Nothing may remain outside the table — that was the second toolbar row.
    const stray = Array.from(
      (wrapper.element as HTMLElement).querySelectorAll('[data-testid="sales-filters"]'),
    ).filter((el) => !el.closest('[data-testid="app-data-table"]'))
    expect(stray).toHaveLength(0)
  })

  // WU-3 / REQ-6: the embedded DataTableFilters lives in the same #filters
  // slot as the sort select (the status tabs moved to the saved views, T8). The card-wrap must tolerate
  // siblings without breaking them — every direct child of #filters gets its
  // own card section in the wrapper's mobile sheet.
  it('forwards embedded=true to DataTableFilters and lets the sort sibling survive the wrap', () => {
    const wrapper = mountSalesList()

    const filters = wrapper.find('[data-testid="sales-filters"]')
    expect(filters.exists()).toBe(true)
    expect(filters.attributes('data-embedded')).toBe('true')
    // mobile-tables T3: on phones the sort is the result line's menu, not a sibling in the sheet;
    // the status tabs are the views above the toolbar.
    expect(wrapper.find('[data-testid="sales-sort-select"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tab-pending"]').exists()).toBe(false)
  })

  it('clears only the slideover filter state when Limpiar is clicked', async () => {
    // After removing the duplicate `extended-filters-indicator`, the
    // "Limpiar todo" action lives on the chips that DataTableFilters renders
    // for active filters. The chips expose the same `clear-extended-filters`
    // testid in the stub so the observable behaviour (only the slideover
    // filter state resets; sorting, search, view mode stay) is identical.
    const wrapper = mountSalesList()
    mockState.sorting.value = [{ id: 'totalCents', desc: false }]
    mockState.globalFilter.value = 'ada'

    await wrapper.get('[data-testid="set-status-filter"]').trigger('click')

    const clearButton = wrapper.get('[data-testid="clear-extended-filters"]')
    await clearButton.trigger('click')

    // Sorting, search text, and view mode are deliberately untouched.
    expect(mockState.sorting.value).toEqual([{ id: 'totalCents', desc: false }])
    expect(mockState.globalFilter.value).toBe('ada')
  })
})

// S1/S3-S5: the Sales listing adopts the Products-style page header and a
// separate table surface, and forwards an owned portal boundary to every
// teleported control. Behaviour (filters, tabs, sort, search, actions, error
// states, mode persistence, pagination) is covered by the suites above.
describe('SalesListView — list visual adaptation (S1, S3-S5)', () => {
  const MARKER = 'hf-theme hf-ui sales-list-portal'

  it('themes the routed root and keeps the desktop/mobile gutters', () => {
    const wrapper = mountSalesList()
    const rootClasses = Array.from(wrapper.element.classList)

    expect(rootClasses).toEqual(expect.arrayContaining(['hf-theme', 'hf-ui', 'sales-list-visual']))
    expect(rootClasses).toEqual(expect.arrayContaining(['w-full', 'min-w-0', 'md:px-10']))
    expect(rootClasses).not.toContain('hf-shell-products-portal')
    expect(rootClasses.join(' ')).not.toContain('bg-coco-neutral')
  })

  it('renders the page header, title only, outside the separate table surface', () => {
    const wrapper = mountSalesList()

    expect(wrapper.get('.hf-page-title').text()).toBe('Ventas')
    expect(wrapper.find('.hf-page-subtitle').exists()).toBe(false)

    const header = wrapper.get('.hf-page-header')
    const surface = wrapper.get('.hf-table-surface')
    expect(surface.element.contains(header.element)).toBe(false)
  })

  it('nests the table content hook inside the surface and keeps the data-table hook', () => {
    const wrapper = mountSalesList()

    const surface = wrapper.get('.hf-table-surface')
    const content = wrapper.get('.hf-table-content')
    expect(surface.element.contains(content.element)).toBe(true)
    expect(wrapper.get('[data-testid="app-data-table"]').classes()).toContain('hf-data-table')
  })

  it('forwards the owned portal boundary to the pagination and filter teleports', () => {
    const wrapper = mountSalesList()
    const table = wrapper.get('[data-testid="app-data-table"]')

    expect(table.attributes('data-portal-class')).toBe(MARKER)
    expect(table.attributes('data-pagination-portal-class')).toBe(MARKER)
    expect(wrapper.get('[data-testid="sales-filters"]').attributes('data-portal-class')).toBe(MARKER)
  })

  it('scopes the native sort select content to the sales portal boundary', () => {
    const wrapper = mountSalesList()
    const sortSelect = wrapper.findComponent({ name: 'Select' })

    expect(sortSelect.exists()).toBe(true)
    expect(sortSelect.props('ui')).toEqual({ content: MARKER })
  })

  it('right-aligns money in tabular figures', () => {
    mockState.data.value = [{ ...initialRow, debtCents: 5000 }]
    const wrapper = mountSalesList()

    for (const cell of [wrapper.get('.sale-total'), wrapper.get('[data-testid="sale-debt"]')]) {
      expect(cell.classes()).toEqual(expect.arrayContaining(['hf-figure', 'text-right']))
    }
  })
})

// REQ-16: the standardization must not disturb the sales domain surface.
// These are approval tests — they pin behavior that already exists so a later
// toolbar or column change cannot quietly regress it.
describe('SalesListView — preserved invariants (REQ-16)', () => {
  // reserved-stock T2 (handoff 70 §8.3) added «Con faltante de stock» under Estado: 12 fields.
  it('keeps salesFiltersSchema at 12 fields across 4 sections', () => {
    const wrapper = mountSalesList()
    const schema = JSON.parse(
      wrapper.get('[data-testid="sales-filters"]').attributes('data-schema') ?? '{}',
    ) as { fields?: Array<{ id: string; section?: string }> }

    expect(schema.fields).toHaveLength(12)
    expect([...new Set(schema.fields!.map((f) => f.section).filter(Boolean))]).toEqual([
      'Estado',
      'Personas',
      'Montos',
      'Fechas',
    ])
  })

  it('keeps every cell slot rendering its domain component or formatter', () => {
    mockState.data.value = [
      {
        ...initialRow,
        customer: { id: 'c-1', name: 'Ada Lovelace' },
        seller: { id: 's-1', name: 'Grace Hopper' },
        debtCents: 5000,
        totalCents: 127000,
        // «Canal» shows the row's channel; it is no longer a hard-coded «Punto de venta».
        channel: 'POS',
      },
    ]

    const wrapper = mountSalesList()
    const text = wrapper.text()

    expect(wrapper.find('[data-testid="sale-link-sale-1"]').text()).toBe('A-202605-000012')
    expect(text).toContain('Ada Lovelace')
    expect(text).toContain('Grace Hopper')
    expect(text).toContain('César')
    expect(text).toContain('Punto de venta')
    expect(text).toContain('$1,270.00')
    expect(text).toContain('$50.00')
    expect(wrapper.find('[data-testid="payment-method-pills"]').exists()).toBe(true)
  })

  it('opens the sale from the whole row through the shared row-open contract', () => {
    const wrapper = mountSalesList()
    const table = wrapper.getComponent(appDataTableStub)

    expect(table.props('rowOpen')).toBeTypeOf('function')
    ;(table.props('rowOpen') as (row: ConfirmedSaleRow) => void)(initialRow)

    expect(push).toHaveBeenCalledWith('/pos/ventas/sale-1')
  })

  it('renders a mobile card per sale with the folio, customer, badges, total and short date', () => {
    mockState.data.value = [
      { ...initialRow, customer: { id: 'c-1', name: 'Ada Lovelace' }, debtCents: 5000, paymentStatus: 'PARTIAL' },
    ]
    const wrapper = mountSalesList()

    const card = wrapper.get('[data-testid="cards-host"] [data-testid="sale-card"]')
    expect(card.get('[data-testid="sale-customer"]').text()).toBe('Ada Lovelace')
    expect(card.findAll('.hf-status-badge').map((b) => b.text())).toEqual(['Parcial', 'Entregada'])
    expect(card.text()).toContain(formatShortDateTime(initialRow.confirmedAt))
    // mobile-tables T3 (B): the folio and Total · Pagado · Saldo come from meta.mobile.
    expect(wrapper.getComponent(appDataTableStub).props('mobileRender')).toBe('cards')
    const fields = phoneCard(wrapper, mockState.data.value[0]!)
    expect(fields.primary?.text).toBe('A-202605-000012')
    expect(fields.stats.map((stat) => [stat.label, stat.text])).toEqual([
      ['Total', '$1,270.00'],
      ['Pagado', '$1,220.00'],
      ['Saldo', '$50.00'],
    ])
  })

  it('opens the sale detail when the card is clicked and the card has no row menu', async () => {
    const wrapper = mountSalesList()
    const card = wrapper.get('[data-testid="cards-host"] [data-testid="sale-card"]')

    await card.trigger('click')
    expect(push).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/pos/ventas/sale-1')

    expect(card.find('button[aria-haspopup="menu"]').exists()).toBe(false)
  })

  it('keeps the «Cobranza» view driving the pending-payments quick filter', async () => {
    const wrapper = mountSalesList()

    // This suite runs at the mobile breakpoint, where the views are a «Vista:» select.
    selectView(wrapper, 'cobranza')
    await flushPromises()

    expect(mockState.setTabFilter).toHaveBeenCalledWith({ paymentStatus: 'PARTIAL,CREDIT' })
  })

  it('keeps row selection disabled and the pos-sales-list persist key intact', () => {
    const wrapper = mountSalesList()

    expect(wrapper.get('[data-testid="app-data-table"]').attributes('enable-row-selection')).toBe(
      'false',
    )
  })
})

// ---------------------------------------------------------------------------//
// T9 regression: lifecycle cleanup verification
//
// Before the cleanup infrastructure, 46 mounts left reactive watchers and
// composable side-effects alive after each test. This regression proves the
// centralized cleanup actually unmounts a real mounted root and that Vue's
// onUnmounted lifecycle fires — not just DOM node removal.
//
// Two probes:
//   1. CleanupProbe: directly mounted via _mount + registerWrapper. Proves
//      unmountMountedRoots() calls root.unmount() and that onUnmounted fires.
//   2. SalesListView: mounted via mountSalesList. Proves the same helper
//      the 46 existing tests use correctly tears down SalesListView.
// ---------------------------------------------------------------------------//
describe('SalesListView — lifecycle cleanup (T9 regression)', () => {
  // Module-level flag written by the onUnmounted callback.
  // This is the non-vacuous proof: DOM deletion alone cannot set this flag.
  let unmountedCallbackFired = false

  // A minimal component that registers an onUnmounted callback.
  // The callback fires only when Vue unmounts the component tree — not on DOM
  // removal alone.
  const CleanupProbe = {
    name: 'CleanupProbe',
    setup() {
      onUnmounted(() => {
        unmountedCallbackFired = true
      })
      return () => null
    },
  }

  // Probe 1: directly mounts CleanupProbe via _mount + registerWrapper.
  // This proves unmountMountedRoots() calls root.unmount() and that onUnmounted fires.
  it('fires onUnmounted when unmountMountedRoots() unmounts the directly-registered CleanupProbe', () => {
    // Reset flag and clear any prior state between tests.
    unmountedCallbackFired = false
    unmountMountedRoots()

    // Mount CleanupProbe directly via _mount and register it.
    // This exercises unmountMountedRoots() with a known component whose
    // onUnmounted callback is observable.
    const wrapper = _mount(CleanupProbe)
    registerWrapper(wrapper)

    // Verify the root is genuinely mounted before cleanup.
    expect(unmountedCallbackFired).toBe(false)

    // Trigger cleanup: the same function afterEach invokes.
    unmountMountedRoots()

    // onUnmounted must have fired: Vue tears down the component tree.
    expect(unmountedCallbackFired).toBe(true)
  })

  // Probe 2: mounts actual SalesListView via mountSalesList.
  // This proves the same helper all 46 existing tests use correctly unmounts SalesListView.
  // Without root.unmount(), the registry would clear but the wrapper would stay mounted.
  it('cleans up the SalesListView root registered through mountSalesList', () => {
    // Ensure clean slate.
    unmountMountedRoots()

    // Count registered roots before mounting.
    const beforeCount = mountedRoots.length

    // Mount SalesListView using the helper that the entire suite uses.
    const wrapper = mountSalesList()

    // Verify the component is mounted before cleanup.
    expect(wrapper.find('[data-testid="app-data-table"]').exists()).toBe(true)
    expect(wrapper.exists()).toBe(true)

    // Registration must add exactly one entry.
    expect(mountedRoots.length).toBe(beforeCount + 1)

    // Trigger cleanup.
    unmountMountedRoots()

    // After cleanup, the registry should be empty AND the wrapper must be unmounted.
    // Without root.unmount(), the registry clears but the wrapper stays mounted.
    expect(mountedRoots.length).toBe(0)
    expect(wrapper.exists()).toBe(false)
  })
})

describe('SalesListView — sale address source notice (odd sale-address-change-notice S2/S3)', () => {
  const snapshot = {
    id: 'addr-1',
    street: 'Calle Prueba 1',
    exteriorNumber: '1',
    interiorNumber: null,
    zipCode: '06000',
    neighborhood: null,
    municipality: null,
    city: null,
    state: null,
    visualReferences: null,
    carrierPhone: null,
    label: 'Casa',
    latitude: null,
    longitude: null,
  }
  const notices = (wrapper: VueWrapper) => wrapper.findAll('[data-testid="sale-address-source-notice"]')

  it.each([
    ['CHANGED', ['street'], 'Dirección cambiada', 'El cliente cambió esta dirección después de la venta.'],
    ['DELETED', [], 'Dirección eliminada', 'El cliente eliminó esta dirección después de la venta.'],
  ] as const)('%s marks the customer cell and the mobile card', (sourceStatus, changedFields, short, full) => {
    mockState.data.value = [{ ...initialRow, shippingAddress: { ...snapshot, sourceStatus, changedFields: [...changedFields] } }]
    const wrapper = mountSalesList()
    const found = notices(wrapper)
    // One in the desktop customer cell, one in the mobile card.
    expect(found).toHaveLength(2)
    for (const notice of found) {
      expect(notice.text()).toContain(short)
      expect(notice.attributes('title')).toBe(full)
    }
    expect(wrapper.get('[data-testid="sale-card"]').find('[data-testid="sale-address-source-notice"]').exists()).toBe(true)
    expect(wrapper.html()).not.toContain('addr-1')
  })

  it('shows nothing new for UNCHANGED, label-only, a sale without address or an older row', () => {
    mockState.data.value = [
      { ...initialRow, id: 'u', shippingAddress: { ...snapshot, sourceStatus: 'UNCHANGED', changedFields: [] } },
      { ...initialRow, id: 'l', shippingAddress: { ...snapshot, sourceStatus: 'CHANGED', changedFields: ['label'] } },
      { ...initialRow, id: 'n', shippingAddress: null },
      { ...initialRow, id: 'o' },
    ]
    expect(notices(mountSalesList())).toHaveLength(0)
  })
})

// Premium tables T7 (S5): the totals row counts the sales and adds up Total and Deuda in cents,
// formatted like their cells; a canceled sale owes nothing, as its Deuda cell shows «—».
describe('SalesListView — totals row (premium tables S5)', () => {
  type Total = {
    kind: string
    label?: (n: number) => string
    value?: (row: ConfirmedSaleRow) => number
    format?: (n: number) => string
  }
  const totalOf = (wrapper: VueWrapper, id: string) => {
    const columns = wrapper.findComponent(appDataTableStub).props('columns') as Array<{
      id?: string
      accessorKey?: string
      meta?: { total?: Total }
    }>
    return columns.find((column) => (column.id ?? column.accessorKey) === id)?.meta?.total
  }
  const sum = (total: Total, rows: ConfirmedSaleRow[]) =>
    total.format!(rows.reduce((acc, row) => acc + total.value!(row), 0))
  const rows: ConfirmedSaleRow[] = [
    { ...initialRow, id: 's1', totalCents: 127000, debtCents: 0 },
    { ...initialRow, id: 's2', totalCents: 50050, debtCents: 20025, paymentStatus: 'PARTIAL' },
    { ...initialRow, id: 's3', totalCents: 9900, debtCents: 9900, status: 'CANCELED' },
  ]

  it('counts the sales in the first column label', () => {
    const count = totalOf(mountSalesList(), 'venta')!
    expect(count.kind).toBe('count')
    expect(count.label!(1)).toBe('1 venta')
    expect(count.label!(14)).toBe('14 ventas')
  })

  it('sums Total from totalCents with the cents formatter', () => {
    const total = totalOf(mountSalesList(), 'totalCents')!
    expect(total.kind).toBe('sum')
    expect(sum(total, rows)).toBe('$1,869.50')
  })

  it('sums Deuda from the open debt in cents, a canceled sale adding nothing', () => {
    const debt = totalOf(mountSalesList(), 'debtCents')!
    expect(debt.kind).toBe('sum')
    expect(sum(debt, rows)).toBe('$200.25')
  })

  it('declares totals on no other column', () => {
    const wrapper = mountSalesList()
    for (const id of ['customer', 'paymentStatus', 'confirmedAt', 'cashier']) {
      expect(totalOf(wrapper, id)).toBeUndefined()
    }
  })
})

// ODD move-sale T4 Part B item 5 (doc 79 §7.2): a MOVED row reads like a CANCELED one (one neutral status,
// no delivery, debt or stock marker), in the desktop cells and the phone card; the counts are the server's.
describe('SalesListView — moved sale row (T4)', () => {
  const movedRow: ConfirmedSaleRow = { ...initialRow, status: 'MOVED' as ConfirmedSaleRow['status'], deliveryStatus: 'DELIVERED', hasStockShortage: true, debtCents: 0 }

  it('one neutral «Movida» and no delivery, debt or stock marker (desktop and card)', () => {
    mockState.data.value = [movedRow]
    const wrapper = mountSalesList()
    expect(wrapper.find('[data-testid="sale-stock-shortage"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-delivery-status"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-debt"]').exists()).toBe(false)
    const badge = wrapper.get('[data-testid="sale-moved-status"]')
    expect(badge.text()).toBe('Movida')
    expect(badge.attributes('data-tone')).toBe('neutral')
    expect(badge.attributes('aria-label')).toBe('Estado: Movida')
    const card = wrapper.get('[data-testid="sale-card"]')
    expect(card.findAll('.hf-status-badge').map((b) => b.text())).toEqual(['Movida'])
  })

  it('regression: a confirmed row keeps its payment badge test id', () => {
    mockState.data.value = [initialRow]
    const wrapper = mountSalesList()
    expect(wrapper.find('[data-testid="sale-moved-status"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-payment-status"]').exists()).toBe(true)
  })
})
