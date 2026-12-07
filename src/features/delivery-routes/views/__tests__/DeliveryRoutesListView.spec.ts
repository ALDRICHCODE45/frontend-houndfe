// DeliveryRoutesListView.spec.ts — STRICT-TDD tests for the manager list
// composition surface (sdd delivery-routes S4c, design.md §4.1, §6.4, §11).
//
// Contract (REQ-DRM-001..002, REQ-DRM-014..015):
//   - Manager branch (`isManager=true`): renders the AppDataTable with the
//     manager rows, exposes the "Nueva ruta" button when `canCreate=true`.
//     On click of "Nueva ruta", opens the create slideover.
//   - Manager branch (`canCreate=false`): "Nueva ruta" button is HIDDEN
//     (never renders a disabled placeholder).
//   - Driver branch (`isManager=false`, `isDriver=true`): the view returns
//     `null` (placeholder marker `// TODO(S6b)` — until S6b lands).
//   - Loading state: `AppDataTable` shows its loading skeleton.
//   - Empty state: `AppDataTable` gets the shared `emptyState` ("Aún no hay rutas").
//   - Error state: `AppDataTable` renders the error block (with retry via
//     `normalizeApiError`); empty text is NOT rendered.
//
// We mock the inner composables + components to focus the spec on the view's
// composition surface (i.e. which slots/controls it renders given inputs).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { DELIVERY_ROUTE_COPY } from '../../copy'

// ─── Mock `useDeliveryRouteRole` so each spec controls the discriminator
const roleMock = {
  isManager: ref(false),
  isDriver: ref(false),
  canCreate: ref(false),
  canDelete: ref(false),
  canUpdate: ref(false),
  canRead: ref(true),
  canStart: ref(false),
}

vi.mock('../../composables/useDeliveryRouteRole', () => ({
  useDeliveryRouteRole: () => roleMock,
}))

// ─── Mock `useDeliveryRoutesTable` so we control list loading/empty/error
const tableMock = {
  pagination: ref({ pageIndex: 0, pageSize: 10 }),
  sorting: ref<Array<{ id: string; desc: boolean }>>([]),
  globalFilter: ref(''),
  columnPinning: ref({ left: [], right: ['actions'] }),
  columnVisibility: ref<Record<string, boolean>>({}),
  columnOrder: ref<string[]>([]),
  columnSizing: ref<Record<string, number>>({}),
  density: ref<'compact' | 'normal' | 'comfortable'>('comfortable'),
  resetLayout: vi.fn(),
  data: ref<unknown[]>([]),
  totalCount: ref(0),
  pageCount: ref(0),
  isLoading: ref(false),
  isFetching: ref(false),
  isError: ref(false),
  error: ref<unknown>(null),
  refresh: vi.fn(),
  pageSizeOptions: [10, 20, 50],
  showingFrom: ref(0),
  showingTo: ref(0),
  fullList: ref<unknown[]>([]),
  statusFilter: ref<string>('ALL'),
  statusCounts: ref<Record<string, number>>({ ALL: 0, DRAFT: 0, ACTIVE: 0, COMPLETED: 0, CANCELLED: 0 }),
}

vi.mock('../../composables/useDeliveryRoutesTable', () => ({
  useDeliveryRoutesTable: () => tableMock,
}))

// ─── Mock `useDriverActiveRoutes` so the spec controls the driver list ────────
const driverRoutesMock = {
  data: ref<unknown[]>([]),
  isLoading: ref(false),
  isFetching: ref(false),
  isError: ref(false),
  error: ref<unknown>(null),
  refetch: vi.fn(),
}

vi.mock('../../composables/useDriverActiveRoutes', () => ({
  useDriverActiveRoutes: () => driverRoutesMock,
}))

// ODD owner-decisions-permissions T4: the driver's DRAFT routes (start:DeliveryRoute) and the driver
// cash panels. The panels gate themselves by permission (their own specs); here only the wiring.
const draftRoutesMock = { data: ref<unknown[]>([]), enabledArg: null as unknown }
vi.mock('../../composables/useDriverDraftRoutes', () => ({
  useDriverDraftRoutes: (enabled: { value: boolean }) => {
    draftRoutesMock.enabledArg = enabled
    return { data: draftRoutesMock.data, isLoading: ref(false), isError: ref(false), refetch: vi.fn() }
  },
}))
vi.mock('../../components/DriverCashCard.vue', () => ({
  default: defineComponent({
    name: 'DriverCashCard',
    props: { hideWhenEmpty: { type: Boolean, default: false } },
    setup(props) {
      return () => h('div', { 'data-testid': 'driver-cash-card-stub', 'data-hide-when-empty': String(props.hideWhenEmpty) })
    },
  }),
}))
vi.mock('../../components/DriverCashCustodyPanel.vue', () => ({
  default: defineComponent({ name: 'DriverCashCustodyPanel', setup: () => () => h('div', { 'data-testid': 'driver-cash-custody-stub' }) }),
}))
const listAuthUser = vi.hoisted(() => ({ id: 'd1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', user: listAuthUser, userCan: () => false }),
}))

// ─── Stub the create/update mutation composables so emitting from the
// slideover doesn't reach TanStack Query. We just record the emit.
const createMutateMock = vi.fn()
const updateMutateMock = vi.fn()
const startMutateMock = vi.fn()
const cancelMutateMock = vi.fn()
const deleteMutateMock = vi.fn()
vi.mock('../../composables/useCancelDeliveryRoute', () => ({
  useCancelDeliveryRoute: () => ({
    mutate: cancelMutateMock,
    mutateAsync: cancelMutateMock,
    isPending: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useDeleteDeliveryRoute', () => ({
  useDeleteDeliveryRoute: () => ({
    mutate: deleteMutateMock,
    mutateAsync: deleteMutateMock,
    isPending: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useCreateDeliveryRoute', () => ({
  useCreateDeliveryRoute: () => ({
    mutate: createMutateMock,
    mutateAsync: createMutateMock,
    isPending: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useUpdateDeliveryRoute', () => ({
  useUpdateDeliveryRoute: () => ({
    mutate: updateMutateMock,
    mutateAsync: updateMutateMock,
    isPending: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useStartDeliveryRoute', () => ({
  useStartDeliveryRoute: () => ({
    mutate: startMutateMock,
    mutateAsync: startMutateMock,
    isPending: ref(false),
    error: ref(null),
  }),
}))

// ─── Stub the DriverRouteCard so the spec can assert the tap wiring ──────────
const driverCardEmits: { select: string[] } = { select: [] }
vi.mock('../../components/DriverRouteCard.vue', () => ({
  default: defineComponent({
    name: 'DriverRouteCard',
    props: ['route', 'canStart'],
    emits: ['select'],
    setup(props, { emit }) {
      function fireSelect() {
        const route = props.route as { id: string }
        driverCardEmits.select.push(route.id)
        emit('select', route.id)
      }
      return () =>
        h(
          'div',
          { 'data-testid': 'driver-route-card-stub', 'data-can-start': String(props.canStart === true) },
          [
            h(
              'button',
              {
                type: 'button',
                'data-testid': 'driver-route-card-stub-select',
                'data-route-id': (props.route as { id: string }).id,
                onClick: fireSelect,
              },
              'select',
            ),
          ],
        )
    },
  }),
}))

// ─── Stub the slideover so the spec can assert which emit fired
const slideoverState = { emits: { create: [] as unknown[], edit: [] as unknown[] } }
vi.mock('../../components/DeliveryRouteUpsertSlideover.vue', () => ({
  default: defineComponent({
    name: 'DeliveryRouteUpsertSlideover',
    inheritAttrs: false,
    props: {
      open: { type: Boolean, default: false },
      mode: { type: String, default: 'create' },
      routeId: { type: String, default: '' },
      initialNotes: { type: String, default: '' },
      initialDriverUserId: { type: String, default: null },
      createConflict: { type: Boolean, default: false },
      conflictSaleIds: { type: Array as () => string[], default: () => [] },
      conflictAttempt: { type: Number, default: 0 },
    },
    emits: ['update:open', 'update:createConflict', 'create', 'edit'],
    setup(props, { emit }) {
      function fireCreate() {
        const payload = { saleIds: ['s1'], driverUserId: 'd1', notes: undefined }
        slideoverState.emits.create.push(payload)
        emit('create', payload)
      }
      function fireEdit() {
        const payload = { driverUserId: 'd1', notes: 'hello' }
        slideoverState.emits.edit.push(payload)
        emit('edit', payload)
      }
      function clearConflict() {
        emit('update:createConflict', false)
      }
      return () =>
        h(
          'div',
          { 'data-testid': 'slideover-stub' },
          [
            h('span', { 'data-testid': 'slideover-stub-open' }, String(props.open)),
            h('span', { 'data-testid': 'slideover-stub-mode' }, String(props.mode)),
            h('span', { 'data-testid': 'slideover-stub-route-id' }, String(props.routeId)),
            h('span', { 'data-testid': 'slideover-stub-initial-notes' }, String(props.initialNotes)),
            h('span', { 'data-testid': 'slideover-stub-conflict' }, String(props.createConflict)),
            h('span', { 'data-testid': 'slideover-stub-conflict-ids' }, (props.conflictSaleIds as string[]).join(',')),
            h('span', { 'data-testid': 'slideover-stub-conflict-attempt' }, String(props.conflictAttempt)),
            h(
              'button',
              { type: 'button', 'data-testid': 'slideover-fire-create', onClick: fireCreate },
              'fire-create',
            ),
            h(
              'button',
              { type: 'button', 'data-testid': 'slideover-fire-edit', onClick: fireEdit },
              'fire-edit',
            ),
            h(
              'button',
              { type: 'button', 'data-testid': 'slideover-clear-conflict', onClick: clearConflict },
              'clear-conflict',
            ),
          ],
        )
    },
  }),
}))

// ─── Stub AppDataTable so we can assert its props directly without rendering
const dataTableProps: Array<Record<string, unknown>> = []
// The real AppDataTable renders rows OR cards; the stub renders cards only on request.
const stubView = { mobile: false }
vi.mock('@/core/shared/components/DataTable', () => ({
  AppDataTable: defineComponent({
    name: 'AppDataTable',
    props: [
      'columns',
      'data',
      'loading',
      'fetching',
      'error',
      'errorMessage',
      'pageCount',
      'totalCount',
      'showingFrom',
      'showingTo',
      'pageSizeOptions',
      'displayMode',
      'searchPlaceholder',
      'showAddButton',
      'addButtonText',
      'addButtonIcon',
      'enableColumnVisibility',
      'empty',
      'emptyState',
      'filtered',
      'noMatchTitle',
      'activeFilterCount',
      'rowOpen',
      'mobileRender',
      'portalClass',
      'paginationPortalClass',
      'columnPinning',
      'columnVisibility',
      'columnOrder',
      'columnSizing',
      'density',
      'persistLayout',
    ],
    emits: ['add', 'refresh', 'empty-action', 'clear-filters', 'reset-columns'],
    setup(props, { emit, slots }) {
      dataTableProps.push({ ...props })
      function fireAdd() {
        emit('add')
      }
      function fireRefresh() {
        emit('refresh')
      }
      return () => {
        // Render the `actions-cell` slot once per row so the view's kebab wiring
        // is exercised (the slot receives the TanStack-style `{ row }` shape).
        const rows = Array.isArray(props.data) ? (props.data as Array<Record<string, unknown>>) : []
        const rowNodes = rows.map((item, index) =>
          h(
            'div',
            { 'data-testid': 'app-data-table-row', key: String((item as { id?: unknown }).id ?? index) },
            [
              ...(stubView.mobile
                ? [h('div', { 'data-testid': 'app-data-table-stub-card' }, [slots['mobile-card']?.({ row: item })])]
                : [
                    slots['name-cell']?.({ row: { original: item }, index }),
                    slots['status-cell']?.({ row: { original: item }, index }),
                    slots['actions-cell']?.({ row: { original: item }, index }),
                  ]),
            ],
          ),
        )
        return h(
          'div',
          { 'data-testid': 'app-data-table-stub' },
          [
            h('span', { 'data-testid': 'app-data-table-stub-loading' }, String(props.loading)),
            h('span', { 'data-testid': 'app-data-table-stub-error' }, String(props.error)),
            h('span', { 'data-testid': 'app-data-table-stub-empty' }, String(props.empty ?? '')),
            h('span', { 'data-testid': 'app-data-table-stub-show-add' }, String(props.showAddButton)),
            h(
              'button',
              { type: 'button', 'data-testid': 'app-data-table-stub-add', onClick: fireAdd },
              'add',
            ),
            h(
              'button',
              { type: 'button', 'data-testid': 'app-data-table-stub-refresh', onClick: fireRefresh },
              'refresh',
            ),
            h('button', { type: 'button', 'data-testid': 'app-data-table-stub-empty-action', onClick: () => emit('empty-action') }, 'empty-action'),
            h('button', { type: 'button', 'data-testid': 'app-data-table-stub-clear', onClick: () => emit('clear-filters') }, 'clear'),
            h('div', { 'data-testid': 'app-data-table-stub-filters' }, [slots.filters?.()]),
            ...rowNodes,
          ],
        )
      }
    },
  }),
  SortableHeader: defineComponent({ name: 'SortableHeader', render: () => null }),
  createSimpleHeader: (label: string) => () => label,
}))

// ─── Stub the shared ConfirmModal primitive — record open state + emits ─
const confirmModalState: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  confirmColor: string
  loading: boolean
} = { open: false, title: '', description: '', confirmLabel: '', cancelLabel: '', confirmColor: 'primary', loading: false }
const confirmEmits = { confirm: 0, cancel: 0 }
function resetConfirmModalState() {
  confirmModalState.open = false
  confirmModalState.title = ''
  confirmModalState.description = ''
  confirmModalState.confirmLabel = ''
  confirmModalState.cancelLabel = ''
  confirmModalState.confirmColor = 'primary'
  confirmModalState.loading = false
  confirmEmits.confirm = 0
  confirmEmits.cancel = 0
}
vi.mock('@/core/shared/components/ConfirmModal.vue', () => ({
  default: defineComponent({
    name: 'ConfirmModal',
    props: {
      open: { type: Boolean, default: false },
      title: { type: String, default: '' },
      description: { type: String, default: '' },
      confirmLabel: { type: String, default: 'Confirmar' },
      cancelLabel: { type: String, default: 'Cancelar' },
      confirmColor: { type: String, default: 'primary' },
      loading: { type: Boolean, default: false },
    },
    emits: ['update:open', 'confirm', 'cancel'],
    setup(props, { emit }) {
      return () => {
        confirmModalState.open = props.open
        confirmModalState.title = props.title ?? ''
        confirmModalState.description = props.description ?? ''
        confirmModalState.confirmLabel = props.confirmLabel ?? ''
        confirmModalState.cancelLabel = props.cancelLabel ?? ''
        confirmModalState.confirmColor = (props.confirmColor as string) ?? 'primary'
        confirmModalState.loading = props.loading
        return h('div', { 'data-testid': 'list-confirm-modal-stub' }, [
          h('span', { 'data-testid': 'list-confirm-modal-title' }, props.title ?? ''),
          h('span', { 'data-testid': 'list-confirm-modal-description' }, props.description ?? ''),
          h('span', { 'data-testid': 'list-confirm-modal-confirm-color' }, (props.confirmColor as string) ?? 'primary'),
          h('span', { 'data-testid': 'list-confirm-modal-loading' }, String(props.loading)),
          h(
            'button',
            { type: 'button', 'data-testid': 'list-confirm-modal-confirm', onClick: () => emit('confirm') },
            'confirm',
          ),
          h(
            'button',
            { type: 'button', 'data-testid': 'list-confirm-modal-cancel', onClick: () => emit('update:open', false) },
            'cancel',
          ),
        ])
      }
    },
  }),
}))

// ─── Stub the shared Estado filter so the spec can drive its v-model ─────────
vi.mock('@/core/shared/components/DataTable/ToolbarSelectFilter.vue', () => ({
  default: defineComponent({
    name: 'ToolbarSelectFilter',
    props: ['modelValue', 'items', 'label', 'portalClass', 'testId'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h(
          'div',
          { 'data-testid': 'status-filter-stub', 'data-label': props.label as string },
          (props.items as Array<{ label: string; value: string }>).map((item) =>
            h(
              'button',
              {
                type: 'button',
                'data-testid': `status-option-${item.value}`,
                'aria-pressed': String(props.modelValue === item.value),
                onClick: () => emit('update:modelValue', item.value),
              },
              item.label,
            ),
          ),
        )
    },
  }),
}))

// useToast stub.
vi.stubGlobal('useToast', () => ({ add: vi.fn() }))

// ─── Stub vue-router so the driver tap target can navigate without a router ──
const routerPushMock = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
  useRoute: () => ({ params: {} }),
}))

import DeliveryRoutesListView from '../DeliveryRoutesListView.vue'

// ─── Stub the Nuxt UI dropdown + button so the actions-cell kebab is testable
// without the Nuxt UI runtime. The UDropdownMenu stub renders every section
// item as a plain button that fires the item's `onSelect` directly.
const UDropdownMenuStub = defineComponent({
  name: 'UDropdownMenu',
  props: ['items', 'content'],
  setup(props) {
    return () => {
      const items = ((props.items as unknown[]) ?? [])
        .flat()
        .filter((item) => (item as { label?: string }).label) as Array<{ label: string; onSelect: () => void }>
      return h('div', { 'data-testid': 'row-actions-menu' }, [
        h('button', { type: 'button', 'data-testid': 'row-actions-trigger' }, '⋯'),
        ...items.map((item) =>
          h(
            'button',
            { type: 'button', 'data-testid': 'row-action-item', key: item.label, onClick: () => item.onSelect() },
            item.label,
          ),
        ),
      ])
    }
  },
})

const UButtonStub = defineComponent({
  name: 'UButton',
  props: ['icon', 'color', 'variant', 'label', 'loading'],
  setup(props) {
    return () => h('span', { 'data-testid': 'row-actions-button-stub' }, props.label ?? '⋯')
  },
})

function mountView() {
  return mount(DeliveryRoutesListView, {
    global: {
      stubs: {
        // Nuxt UI auto-imports register under BOTH the U* name and the
        // unprefixed alias (see AdminPaymentDetailsView.spec.ts) — stub both
        // so the actions-cell kebab resolves to the test stub.
        UDropdownMenu: UDropdownMenuStub,
        DropdownMenu: UDropdownMenuStub,
        UButton: UButtonStub,
        Button: UButtonStub,
      },
    },
  })
}

type RoleFlagOverrides = Partial<
  Record<'isManager' | 'isDriver' | 'canCreate' | 'canDelete' | 'canUpdate' | 'canRead' | 'canStart', { value: boolean }>
>

function resetRoleFlags(overrides: RoleFlagOverrides = {}) {
  roleMock.canStart.value = overrides.canStart?.value ?? false
  roleMock.isManager.value = overrides.isManager?.value ?? false
  roleMock.isDriver.value = overrides.isDriver?.value ?? false
  // isManager = canCreate || canDelete; the manager fixtures are route managers (create:DeliveryRoute)
  // unless a spec says otherwise (handoff 48 §1: management needs create).
  roleMock.canCreate.value = overrides.canCreate?.value ?? (overrides.isManager?.value ?? false)
  roleMock.canDelete.value = overrides.canDelete?.value ?? false
  roleMock.canUpdate.value = overrides.canUpdate?.value ?? false
  roleMock.canRead.value = overrides.canRead?.value ?? true
}

function resetTableState(overrides: Partial<{
  data: unknown[]
  isLoading: boolean
  isError: boolean
  error: unknown
  totalCount: number
}> = {}) {
  tableMock.data.value = overrides.data ?? []
  tableMock.isLoading.value = overrides.isLoading ?? false
  tableMock.isError.value = overrides.isError ?? false
  tableMock.error.value = overrides.error ?? null
  tableMock.totalCount.value = overrides.totalCount ?? 0
}

function resetDriverState(overrides: Partial<{
  data: unknown[]
  isLoading: boolean
  isError: boolean
  error: unknown
}> = {}) {
  driverRoutesMock.data.value = overrides.data ?? []
  driverRoutesMock.isLoading.value = overrides.isLoading ?? false
  driverRoutesMock.isError.value = overrides.isError ?? false
  driverRoutesMock.error.value = overrides.error ?? null
}

/** Minimal DeliveryRouteResponseDto-shaped fixture for the manager table. */
function makeRoute(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'route-42',
    status: 'DRAFT',
    driver: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    notes: null,
    stops: [],
    timeline: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  dataTableProps.length = 0
  stubView.mobile = false
  slideoverState.emits.create.length = 0
  slideoverState.emits.edit.length = 0
  resetConfirmModalState()
  resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
  resetTableState()
  draftRoutesMock.data.value = []
  draftRoutesMock.enabledArg = null
})

describe('DeliveryRoutesListView — manager branch (design.md §6.4, §11, REQ-DRM-014)', () => {
  it('binds the persisted column layout (premium tables T9) and resets it from «Restablecer columnas»', async () => {
    tableMock.columnOrder.value = ['driver', 'name']
    tableMock.columnSizing.value = { driver: 200 }
    tableMock.density.value = 'compact'
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.persistLayout).toBe(true)
    expect(lastProps.columnOrder).toEqual(['driver', 'name'])
    expect(lastProps.columnSizing).toEqual({ driver: 200 })
    expect(lastProps.density).toBe('compact')
    expect(lastProps.columnPinning).toEqual({ left: [], right: ['actions'] })
    expect(lastProps.columnVisibility).toEqual({})
    wrapper.findComponent({ name: 'AppDataTable' }).vm.$emit('reset-columns')
    expect(tableMock.resetLayout).toHaveBeenCalledTimes(1)
    tableMock.columnOrder.value = []
    tableMock.columnSizing.value = {}
    tableMock.density.value = 'comfortable'
  })

  it('gives every column a human label for the «Columnas» panel', () => {
    mountView()
    const columns = dataTableProps[dataTableProps.length - 1]!.columns as Array<{ id: string; header: unknown }>
    expect(columns.map((column) => column.header)).toEqual([
      'Ruta', 'Estado', 'Repartidor', 'Progreso', 'Clientes', 'Creada', 'Inicio', 'Acciones',
    ])
    expect(columns[columns.length - 1]!.id).toBe('actions')
  })

  it('renders the AppDataTable with the manager columns + empty copy', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="app-data-table-stub"]').exists()).toBe(true)
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.empty).toBe(DELIVERY_ROUTE_COPY.empty.manager)
  })

  it('wires the shared list states: empty state with the create action, row-open and cards on mobile', async () => {
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.emptyState).toEqual({
      title: 'Aún no hay rutas',
      description: DELIVERY_ROUTE_COPY.empty.managerDescription,
      actionLabel: DELIVERY_ROUTE_COPY.actions.create,
      actionIcon: 'i-lucide-route',
    })
    expect(lastProps.mobileRender).toBe('cards')
    expect(lastProps.displayMode).toBe('auto')
    expect(typeof lastProps.rowOpen).toBe('function')
    await wrapper.find('[data-testid="app-data-table-stub-empty-action"]').trigger('click')
    expect(wrapper.find('[data-testid="slideover-stub-open"]').text()).toBe('true')
  })

  it('drops the create action from the empty state without permission', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: false }, canDelete: { value: true } })
    mountView()
    await flushPromises()
    const emptyState = dataTableProps[dataTableProps.length - 1]!.emptyState as Record<string, unknown>
    expect(emptyState.title).toBe('Aún no hay rutas')
    expect(emptyState.actionLabel).toBeUndefined()
  })

  it('exposes the "Nueva ruta" button when canCreate=true (REQ-DRM-002)', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.showAddButton).toBe(true)
    expect(String(lastProps.addButtonText)).toBe(DELIVERY_ROUTE_COPY.actions.create)
  })

  it('hides the "Nueva ruta" button when canCreate=false (REQ-DRM-002)', async () => {
    resetRoleFlags({
      isManager: { value: true }, // create OR delete ⇒ manager
      canCreate: { value: false },
      canDelete: { value: true }, // manager via delete path
    })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.showAddButton).toBe(false)
  })

  it('opens the create slideover when the AppDataTable emits "add"', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    const stub = wrapper.find('[data-testid="app-data-table-stub-add"]')
    expect(stub.exists()).toBe(true)
    await stub.trigger('click')
    await nextTick()
    // Slideover open=true should now be reflected on the stub.
    expect(wrapper.find('[data-testid="slideover-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="slideover-stub-open"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="slideover-stub-mode"]').text()).toBe('create')
  })

  it('forwards the create payload to useCreateDeliveryRoute.mutate', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    // Open slideover
    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()
    expect(createMutateMock).toHaveBeenCalledTimes(1)
    expect(createMutateMock.mock.calls[0]?.[0]).toEqual({
      saleIds: ['s1'],
      driverUserId: 'd1',
      notes: undefined,
    })
  })

  it('renders the loading skeleton on the AppDataTable when isLoading=true', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], isLoading: true, totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="app-data-table-stub-loading"]').text()).toBe('true')
  })

  it('renders the empty state when isLoading=false and totalCount=0 (REQ-DRM-014)', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.loading).toBe(false)
    expect(lastProps.filtered).toBe(false)
    expect(String(lastProps.empty)).toBe(DELIVERY_ROUTE_COPY.empty.manager)
  })

  it('renders the error block on AppDataTable when isError=true (REQ-DRM-014)', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], isError: true, error: { message: 'red rota' }, totalCount: 0 })
    const wrapper = mountView()
    await flushPromises()
    const lastProps = dataTableProps[dataTableProps.length - 1]!
    expect(lastProps.error).toBe(true)
    expect(lastProps.errorMessage).toBe('No se pudieron cargar las rutas de entrega')
  })

  // ─── T3 S2 — create conflict stays open + surfaces the conflict inline ─────
  it('keeps the create slideover open and forwards conflictSaleIds on a 409 conflict', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    createMutateMock.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error: 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE',
          conflictSaleIds: ['s1'],
        },
      },
    })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="slideover-stub-open"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="slideover-stub-conflict-ids"]').text()).toContain('s1')
  })

  it('does NOT flag a conflict for a non-conflict create failure (TRIANGULATE)', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    createMutateMock.mockRejectedValueOnce({
      response: { status: 422, data: { error: 'DELIVERY_ROUTE_STOP_SALE_NOT_ELIGIBLE' } },
    })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('false')
  })

  it('clears the conflict state when the create slideover is reopened', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    createMutateMock.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error: 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE',
          conflictSaleIds: ['s1'],
        },
      },
    })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('true')

    // Close then reopen via the table's add button → conflict state resets.
    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('false')
  })

  // Fix 4 — explicit attempt signal + controlled update:createConflict wiring.
  it('reblocks repeated empty-id 409 conflicts and honors update:createConflict from the slideover', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
    resetTableState({ data: [], totalCount: 0 })
    const emptyConflict = {
      response: {
        status: 409,
        data: {
          error: 'DELIVERY_ROUTE_STOP_SALE_ALREADY_ON_ACTIVE_ROUTE',
          conflictSaleIds: [],
        },
      },
    }
    createMutateMock.mockRejectedValueOnce(emptyConflict).mockRejectedValueOnce(emptyConflict)
    const wrapper = mountView()
    await flushPromises()

    await wrapper.find('[data-testid="app-data-table-stub-add"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="slideover-stub-conflict-attempt"]').text()).toBe('1')

    // The slideover signals the conflict was reconciled → the view clears the boolean.
    await wrapper.find('[data-testid="slideover-clear-conflict"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('false')

    // A second EMPTY-id 409 reblocks with a NEW attempt (independent of array identity).
    await wrapper.find('[data-testid="slideover-fire-create"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="slideover-stub-conflict"]').text()).toBe('true')
    expect(wrapper.find('[data-testid="slideover-stub-conflict-attempt"]').text()).toBe('2')
  })
})

    describe('DeliveryRoutesListView — manager row menu (same gates as the detail view)', () => {
      const { view, edit, start, cancel, delete: remove } = DELIVERY_ROUTE_COPY.actions
      // Items that open a confirmation end in an ellipsis.
      const startItem = `${start}…`
      const cancelItem = `${cancel}…`
      const removeItem = `${remove}…`
      const itemLabels = (wrapper: ReturnType<typeof mountView>) =>
        wrapper.findAll('[data-testid="row-action-item"]').map((item) => item.text())
      async function select(wrapper: ReturnType<typeof mountView>, label: string) {
        const item = wrapper
          .findAll('[data-testid="row-action-item"]')
          .find((candidate) => candidate.text() === label)
        expect(item, `menu item ${label}`).toBeDefined()
        await item!.trigger('click')
        await flushPromises()
      }

      beforeEach(() => {
        resetConfirmModalState()
        resetRoleFlags({ isManager: { value: true }, canUpdate: { value: true }, canDelete: { value: true } })
        resetTableState({ data: [makeRoute({ stops: [{ id: 's1' }] })] })
      })

      it('offers view, edit, start and cancel for a DRAFT route with stops', async () => {
        const wrapper = mountView()
        await flushPromises()
        expect(itemLabels(wrapper)).toEqual([view, edit, startItem, cancelItem])
      })

      // Handoff 48 §1 (D-4): edit/start/cancel/delete need create:DeliveryRoute.
      it('without create:DeliveryRoute the row offers no management action', async () => {
        resetRoleFlags({ isManager: { value: true }, canCreate: { value: false }, canUpdate: { value: true }, canDelete: { value: true } })
        const wrapper = mountView()
        await flushPromises()
        expect(itemLabels(wrapper)).toEqual([])
      })

      it('offers delete only for an empty DRAFT route', async () => {
        resetTableState({ data: [makeRoute()] })
        const wrapper = mountView()
        await flushPromises()
        expect(itemLabels(wrapper)).toEqual([view, edit, cancelItem, removeItem])
      })

      it('offers only view and cancel for an ACTIVE route', async () => {
        resetTableState({ data: [makeRoute({ status: 'ACTIVE', stops: [{ id: 's1' }] })] })
        const wrapper = mountView()
        await flushPromises()
        expect(itemLabels(wrapper)).toEqual([view, cancelItem])
      })

      it('draws no ⋮ when "Ver detalle" would be the only item (it repeats the row click)', async () => {
        resetTableState({ data: [makeRoute({ status: 'COMPLETED' })] })
        let wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="row-actions-menu"]').exists()).toBe(false)
        wrapper.unmount()

        resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
        resetTableState({ data: [makeRoute({ stops: [{ id: 's1' }] })] })
        wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="row-actions-menu"]').exists()).toBe(false)
      })

      it('"Ver detalle" navigates to the route detail', async () => {
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, view)
        expect(routerPushMock).toHaveBeenCalledWith('/pos/rutas-de-entrega/route-42')
      })

      it('opens ConfirmModal with the confirm.start copy; the mutation fires only after confirm', async () => {
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, startItem)
        expect(confirmModalState.open).toBe(true)
        expect(confirmModalState.title).toBe(DELIVERY_ROUTE_COPY.confirm.start.title)
        expect(confirmModalState.description).toBe(DELIVERY_ROUTE_COPY.confirm.start.body)
        expect(confirmModalState.confirmLabel).toBe(DELIVERY_ROUTE_COPY.confirm.start.confirmLabel)
        expect(confirmModalState.cancelLabel).toBe(DELIVERY_ROUTE_COPY.confirm.start.cancelLabel)
        expect(confirmModalState.confirmColor).toBe('primary')
        expect(startMutateMock).not.toHaveBeenCalled()
        await wrapper.find('[data-testid="list-confirm-modal-confirm"]').trigger('click')
        await flushPromises()
        expect(startMutateMock).toHaveBeenCalledTimes(1)
        expect(startMutateMock).toHaveBeenCalledWith('route-42')
      })

      it('closing the modal without confirming fires no mutation (TRIANGULATE)', async () => {
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, startItem)
        await wrapper.find('[data-testid="list-confirm-modal-cancel"]').trigger('click')
        await flushPromises()
        expect(startMutateMock).not.toHaveBeenCalled()
        expect(confirmModalState.open).toBe(false)
      })

      it('cancel uses the confirm.cancel copy with warning color and fires only after confirm', async () => {
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, cancelItem)
        expect(confirmModalState.title).toBe(DELIVERY_ROUTE_COPY.confirm.cancel.title)
        expect(confirmModalState.description).toBe(DELIVERY_ROUTE_COPY.confirm.cancel.body)
        expect(confirmModalState.confirmColor).toBe('warning')
        expect(cancelMutateMock).not.toHaveBeenCalled()
        await wrapper.find('[data-testid="list-confirm-modal-confirm"]').trigger('click')
        await flushPromises()
        expect(cancelMutateMock).toHaveBeenCalledWith('route-42')
      })

      it('delete uses the confirm.delete copy with error color, fires after confirm and stays on the list', async () => {
        resetTableState({ data: [makeRoute()] })
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, removeItem)
        expect(confirmModalState.title).toBe(DELIVERY_ROUTE_COPY.confirm.delete.title)
        expect(confirmModalState.confirmColor).toBe('error')
        await wrapper.find('[data-testid="list-confirm-modal-confirm"]').trigger('click')
        await flushPromises()
        expect(deleteMutateMock).toHaveBeenCalledWith('route-42')
        expect(routerPushMock).not.toHaveBeenCalled()
      })

      it('edit opens the slideover in edit mode for that route and forwards the payload', async () => {
        resetTableState({
          data: [
            makeRoute({
              stops: [{ id: 's1' }],
              notes: 'Tarde',
              driver: { id: 'd1', name: 'Ana', email: 'a@x.mx' },
            }),
          ],
        })
        const wrapper = mountView()
        await flushPromises()
        await select(wrapper, edit)
        const slideovers = wrapper.findAll('[data-testid="slideover-stub"]')
        const editSlideover = slideovers.find(
          (node) => node.find('[data-testid="slideover-stub-mode"]').text() === 'edit',
        )
        expect(editSlideover).toBeDefined()
        expect(editSlideover!.find('[data-testid="slideover-stub-open"]').text()).toBe('true')
        expect(editSlideover!.find('[data-testid="slideover-stub-route-id"]').text()).toBe('route-42')
        expect(editSlideover!.find('[data-testid="slideover-stub-initial-notes"]').text()).toBe('Tarde')
        await editSlideover!.find('[data-testid="slideover-fire-edit"]').trigger('click')
        await flushPromises()
        expect(updateMutateMock).toHaveBeenCalledWith({
          id: 'route-42',
          payload: { driverUserId: 'd1', notes: 'hello' },
        })
      })

      it('never renders the row menu on the driver branch (manager-only surface)', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="row-actions-menu"]').exists()).toBe(false)
      })
    })

    describe('DeliveryRoutesListView — canonical workspace, Estado filter, navigation and cards', () => {
      beforeEach(() => {
        routerPushMock.mockClear()
        resetRoleFlags({ isManager: { value: true }, canCreate: { value: true } })
        resetTableState({
          data: [
            makeRoute({
              timeline: [{ type: 'ROUTE_CREATED', at: '2026-10-13T15:00:00', actor: null }],
              driver: { id: 'd1', name: 'Juan Pérez', email: 'j@x.mx' },
              stops: [{ id: 's1' }],
            }),
          ],
        })
        tableMock.statusFilter.value = 'ALL'
        tableMock.globalFilter.value = ''
        tableMock.statusCounts.value = { ALL: 5, DRAFT: 2, ACTIVE: 1, COMPLETED: 1, CANCELLED: 1 }
      })

      it('puts the page heading outside the table surface, without a subtitle', async () => {
        const wrapper = mountView()
        await flushPromises()
        const title = wrapper.find('h1.hf-page-title')
        expect(title.text()).toBe(DELIVERY_ROUTE_COPY.list.title)
        expect(wrapper.find('.hf-page-subtitle').exists()).toBe(false)
        const surface = wrapper.find('.hf-table-surface')
        expect(surface.exists()).toBe(true)
        expect(surface.find('h1').exists()).toBe(false)
        expect(surface.find('[data-testid="app-data-table-stub"]').exists()).toBe(true)
      })

      it('themes the toolbar and pagination portals with the owned marker', async () => {
        mountView()
        await flushPromises()
        const lastProps = dataTableProps[dataTableProps.length - 1]!
        expect(lastProps.portalClass).toBe('hf-theme hf-ui delivery-routes-list-portal')
        expect(lastProps.paginationPortalClass).toBe('hf-theme hf-ui delivery-routes-list-portal')
      })

      it('offers the Estado filter with one option per status and its count', async () => {
        const wrapper = mountView()
        await flushPromises()
        const filter = wrapper.get('[data-testid="status-filter-stub"]')
        expect(filter.attributes('data-label')).toBe('Estado')
        const options = filter.findAll('button')
        expect(options.map((option) => option.attributes('data-testid'))).toEqual([
          'status-option-ALL',
          'status-option-DRAFT',
          'status-option-ACTIVE',
          'status-option-COMPLETED',
          'status-option-CANCELLED',
        ])
        expect(options[0]!.text()).toBe('Todas (5)')
        expect(options[1]!.text()).toBe('Borrador (2)')
        expect(options[0]!.attributes('aria-pressed')).toBe('true')
      })

      it('choosing a status sets the table status filter and resets to the first page', async () => {
        tableMock.pagination.value = { pageIndex: 3, pageSize: 10 }
        const wrapper = mountView()
        await flushPromises()
        await wrapper.find('[data-testid="status-option-ACTIVE"]').trigger('click')
        expect(tableMock.statusFilter.value).toBe('ACTIVE')
        expect(tableMock.pagination.value.pageIndex).toBe(0)
      })

      it('reports a filtered (no-match) list with the search term, and clears everything', async () => {
        tableMock.globalFilter.value = 'zzz'
        tableMock.statusFilter.value = 'ACTIVE'
        tableMock.pagination.value = { pageIndex: 2, pageSize: 10 }
        const wrapper = mountView()
        await flushPromises()
        const props = dataTableProps[dataTableProps.length - 1]!
        expect(props.filtered).toBe(true)
        expect(props.noMatchTitle).toBe('Ningún resultado para «zzz»')
        expect(props.activeFilterCount).toBe(1)
        await wrapper.find('[data-testid="app-data-table-stub-clear"]').trigger('click')
        expect(tableMock.globalFilter.value).toBe('')
        expect(tableMock.statusFilter.value).toBe('ALL')
        expect(tableMock.pagination.value.pageIndex).toBe(0)
      })

      it('shows the route by its day and opens the detail from it, never showing the id', async () => {
        const wrapper = mountView()
        await flushPromises()
        const link = wrapper.find('[data-testid="route-name-link"]')
        expect(link.text()).toBe('Ruta del 13 oct')
        expect(wrapper.text()).not.toContain('route-42')
        await link.trigger('click')
        expect(routerPushMock).toHaveBeenCalledWith('/pos/rutas-de-entrega/route-42')
      })

      it('opens the detail from the whole row through row-open', async () => {
        mountView()
        await flushPromises()
        const rowOpen = dataTableProps[dataTableProps.length - 1]!.rowOpen as (route: unknown) => void
        rowOpen(makeRoute({ id: 'route-7' }))
        expect(routerPushMock).toHaveBeenCalledWith('/pos/rutas-de-entrega/route-7')
      })

      it('renders the status as a StatusBadge with the mapped tone', async () => {
        resetTableState({
          data: [makeRoute({ status: 'ACTIVE', stops: [{ id: 's1' }] }), makeRoute({ id: 'r2', status: 'CANCELLED' })],
        })
        const wrapper = mountView()
        await flushPromises()
        const badges = wrapper.findAll('[data-testid="route-status"]')
        expect(badges.map((badge) => badge.attributes('data-tone'))).toEqual(['info', 'neutral'])
        expect(badges.map((badge) => badge.text())).toEqual(['Activa', 'Cancelada'])
      })

      it('marks a draft that cannot start with an inline aviso instead of tinting the badge', async () => {
        resetTableState({ data: [makeRoute()] })
        const wrapper = mountView()
        await flushPromises()
        const aviso = wrapper.get('[data-testid="route-aviso"]')
        expect(aviso.text()).toContain('2 avisos')
        expect(aviso.text()).toContain('Sin paradas, Sin repartidor')
        expect(wrapper.get('[data-testid="route-status"]').attributes('data-tone')).toBe('neutral')
      })

      it('shows no aviso for a draft ready to start or for a started route', async () => {
        resetTableState({
          data: [
            makeRoute({ stops: [{ id: 's1' }], driver: { id: 'd1', name: 'Ana', email: 'a@x.mx' } }),
            makeRoute({ id: 'r2', status: 'ACTIVE' }),
          ],
        })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="route-aviso"]').exists()).toBe(false)
      })

      it('renders the mobile card with driver, status, progress and the short date, and opens from it', async () => {
        stubView.mobile = true
        resetTableState({
          data: [
            makeRoute({
              status: 'ACTIVE',
              timeline: [{ type: 'ROUTE_CREATED', at: '2026-10-13T15:00:00', actor: null }],
              driver: { id: 'd1', name: 'Juan Pérez', email: 'j@x.mx' },
              stops: [
                { id: 's1', status: 'COMPLETED', customer: { id: 'c1', name: 'Cliente Uno', email: null } },
                { id: 's2', status: 'PENDING', customer: null },
              ],
            }),
          ],
        })
        const wrapper = mountView()
        await flushPromises()
        const card = wrapper.get('[data-testid="delivery-route-card"]')
        expect(card.text()).toContain('Ruta del 13 oct')
        expect(card.text()).toContain('Juan Pérez')
        expect(card.text()).toContain('Cliente Uno')
        expect(card.text()).toContain('1/2 paradas')
        expect(card.text()).toContain('13 oct')
        expect(card.text()).not.toContain('route-42')
        await card.get('[data-testid="delivery-route-card-open"]').trigger('click')
        expect(routerPushMock).toHaveBeenCalledWith('/pos/rutas-de-entrega/route-42')
      })

      it('names the row in the ⋮ trigger and removes the card grid and the view toggle', async () => {
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[role="tab"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="delivery-route-card-grid"]').exists()).toBe(false)
      })
    })

    describe('DeliveryRoutesListView — driver branch (S6b, design §4.2, §11, REQ-DRC-001)', () => {
      beforeEach(() => {
        routerPushMock.mockClear()
      })

      it('renders the DriverRouteCard list when isDriver=true and the list has rows', async () => {
        resetRoleFlags({
          isManager: { value: false },
          isDriver: { value: true },
          canRead: { value: true },
        })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({
          data: [
            { id: 'route-1', status: 'ACTIVE', driver: { id: 'd1', name: 'Ana', email: 'a@x' }, stops: [] },
            { id: 'route-2', status: 'ACTIVE', driver: { id: 'd1', name: 'Ana', email: 'a@x' }, stops: [] },
          ],
        })
        const wrapper = mountView()
        await flushPromises()
        const cards = wrapper.findAll('[data-testid="driver-route-card-stub"]')
        expect(cards.length).toBe(2)
        expect(wrapper.find('[data-testid="app-data-table-stub"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="slideover-stub"]').exists()).toBe(false)
      })

      it('summarizes the driver workload under the header', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        resetTableState({ data: [], totalCount: 0 })
        const pending = { id: 's1', saleId: 'x', saleFolio: null, sortOrder: 0, status: 'PENDING', checkedInAt: null, completedAt: null, customer: null, shippingAddress: null }
        resetDriverState({
          data: [
            { id: 'route-1', status: 'ACTIVE', driver: null, stops: [pending], timeline: [] },
            { id: 'route-2', status: 'ACTIVE', driver: null, stops: [], timeline: [] },
          ],
        })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="driver-list-summary"]').text()).toBe('2 rutas · 1 parada pendiente')
      })

      it('navigates to /pos/rutas-de-entrega/:id when a card is tapped (driver tap target wiring)', async () => {
        resetRoleFlags({
          isManager: { value: false },
          isDriver: { value: true },
          canRead: { value: true },
        })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({
          data: [{ id: 'route-xyz', status: 'ACTIVE', driver: null, stops: [] }],
        })
        const wrapper = mountView()
        await flushPromises()
        await wrapper.find('[data-testid="driver-route-card-stub-select"]').trigger('click')
        await flushPromises()
        expect(routerPushMock).toHaveBeenCalledTimes(1)
        expect(routerPushMock.mock.calls[0]?.[0]).toBe('/pos/rutas-de-entrega/route-xyz')
      })

      it('renders the empty state when the driver has no active routes', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({ data: [] })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="driver-list-empty"]').exists()).toBe(true)
        expect(wrapper.text()).toContain(DELIVERY_ROUTE_COPY.empty.driverTitle)
      })

      it('renders the loading skeleton when isLoading=true', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({ isLoading: true })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="driver-list-loading"]').exists()).toBe(true)
      })

      it('renders the error block + retry button when the driver list fails', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({ isError: true, error: { message: 'falló la red' } })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="driver-list-error"]').exists()).toBe(true)
        expect(wrapper.text()).toMatch(/falló la red|operación|reintenta/i)
      })

      it('HIDES the manager surface (AppDataTable + slideover + add button) on the driver branch', async () => {
        resetRoleFlags({ isManager: { value: false }, isDriver: { value: true }, canRead: { value: true } })
        resetTableState({ data: [], totalCount: 0 })
        resetDriverState({ data: [] })
        const wrapper = mountView()
        await flushPromises()
        expect(wrapper.find('[data-testid="app-data-table-stub"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="slideover-stub"]').exists()).toBe(false)
      })
    })

// ODD owner-decisions-permissions T4 (handoff 59 §1 row 3, handoff 63).
describe('DeliveryRoutesListView — start:DeliveryRoute and driver cash (owner decisions T4)', () => {
  const ownDraft = () => makeRoute({
    id: 'draft-1',
    driver: { id: 'd1', name: 'Yo', email: 'y@x' },
    stops: [{ id: 's1', saleId: 'sale-1', saleFolio: 'F-1', sortOrder: 0, status: 'PENDING', checkedInAt: null, completedAt: null, customer: null, shippingAddress: null }],
  })

  it('a driver with start lists the own DRAFT routes «Por iniciar»; a tap opens the route', async () => {
    resetRoleFlags({ isDriver: { value: true }, canStart: { value: true } })
    resetDriverState()
    draftRoutesMock.data.value = [ownDraft()]
    const wrapper = mountView()
    await flushPromises()
    expect((draftRoutesMock.enabledArg as { value: boolean }).value).toBe(true)
    const drafts = wrapper.get('[data-testid="driver-list-drafts"]')
    expect(drafts.text()).toContain('Por iniciar')
    await drafts.get('[data-testid="driver-route-card-stub-select"]').trigger('click')
    expect(routerPushMock).toHaveBeenCalledWith('/pos/rutas-de-entrega/draft-1')
  })

  // T7 (L11): the card says «Iniciar ruta» only when canStartDeliveryRoute allows it.
  it('tells each card whether the route can be started (own DRAFT with start; never an ACTIVE route)', async () => {
    resetRoleFlags({ isDriver: { value: true }, canStart: { value: true } })
    resetDriverState({ data: [makeRoute({ id: 'active-1', status: 'ACTIVE', driver: { id: 'd1', name: 'Yo', email: 'y@x' }, stops: ownDraft().stops })] })
    draftRoutesMock.data.value = [ownDraft()]
    const wrapper = mountView()
    await flushPromises()
    const drafts = wrapper.get('[data-testid="driver-list-drafts"]')
    expect(drafts.get('[data-testid="driver-route-card-stub"]').attributes('data-can-start')).toBe('true')
    const activeCard = wrapper.findAll('[data-testid="driver-route-card-stub"]')
      .find((card) => card.find('[data-route-id="active-1"]').exists())!
    expect(activeCard.attributes('data-can-start')).toBe('false')
  })

  it('a driver without start never asks for DRAFT routes nor lists them', async () => {
    resetRoleFlags({ isDriver: { value: true } })
    resetDriverState()
    draftRoutesMock.data.value = [ownDraft()]
    const wrapper = mountView()
    await flushPromises()
    expect((draftRoutesMock.enabledArg as { value: boolean }).value).toBe(false)
    expect(wrapper.find('[data-testid="driver-list-drafts"]').exists()).toBe(false)
  })

  it('lists only DRAFT routes the driver can start (own, with stops)', async () => {
    resetRoleFlags({ isDriver: { value: true }, canStart: { value: true } })
    resetDriverState()
    draftRoutesMock.data.value = [makeRoute({ id: 'foreign', driver: { id: 'other', name: 'Otro', email: 'o@x' }, stops: ownDraft().stops }), makeRoute({ id: 'empty', driver: { id: 'd1', name: 'Yo', email: 'y@x' } })]
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-list-drafts"]').exists()).toBe(false)
  })

  it('the driver branch shows «Efectivo en tus manos»', async () => {
    resetRoleFlags({ isDriver: { value: true } })
    resetDriverState()
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.get('[data-testid="driver-cash-card-stub"]').attributes('data-hide-when-empty')).toBe('false')
    expect(wrapper.find('[data-testid="driver-cash-custody-stub"]').exists()).toBe(false)
  })

  it('the manager area shows the custody list and the own cash card only when something is pending', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-cash-custody-stub"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="driver-cash-card-stub"]').attributes('data-hide-when-empty')).toBe('true')
  })

  it('the row menu offers «Iniciar» to create-without-update only on the own route with start', async () => {
    resetRoleFlags({ isManager: { value: true }, canCreate: { value: true }, canUpdate: { value: false }, canStart: { value: true } })
    resetTableState({ data: [ownDraft()], totalCount: 1 })
    const wrapper = mountView()
    await flushPromises()
    const labels = wrapper.findAll('[data-testid="row-action-item"]').map((item) => item.text())
    expect(labels).toContain(`${DELIVERY_ROUTE_COPY.actions.start}…`)
  })
})
