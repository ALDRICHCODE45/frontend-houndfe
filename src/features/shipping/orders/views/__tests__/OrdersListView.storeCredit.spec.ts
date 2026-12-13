/**
 * bot-cancellations-refunds T11 gap 2 (doc 74 §7, «Diferencias (T4)» 5, 8): «Cobrar saldo» from «Pedidos»
 * hands the debt payment the customer's «Saldo a favor» from what the list already has (the row's
 * customer), with no extra request. Doc 74 «Diferencias (T4)» 8 lists the balance on GET /sales/:id,
 * not on GET /sales rows, so today the row carries none and the tile stays hidden (balance 0).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, ref } from 'vue'
import OrdersListView from '../OrdersListView.vue'
import type { OrderListRow } from '../../interfaces/orders.types'

vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-01T18:00:00Z'))

const isMobile = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isMobile }) }
})

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http }))

const push = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useRoute: () => ({ query: {}, path: '/pos/pedidos' }),
}))

const authMock = { userCan: vi.fn((_action: string, _subject?: string) => true), currentTenantId: 'tenant-1' }
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => authMock }))

const pickupRow: OrderListRow = {
  id: 'sale-1',
  folio: 'A-202611-000031',
  status: 'CONFIRMED',
  paymentStatus: 'PARTIAL',
  deliveryStatus: 'PENDING',
  totalCents: 200000,
  debtCents: 152600,
  confirmedAt: '2026-11-21T17:00:00.000Z',
  customer: { id: 'c-1', name: 'Jorge Gutiérrez' },
  order: { deliveryMethod: 'STORE_PICKUP', pickupBy: '2026-11-28', openDebtCents: 152600, shipment: null, actions: ['handover', 'collect_balance'] },
}

const carrierRow: OrderListRow = {
  id: 'sale-2',
  folio: 'A-202612-000048',
  status: 'CONFIRMED',
  paymentStatus: 'PAID',
  deliveryStatus: 'PENDING',
  totalCents: 210280,
  debtCents: 0,
  confirmedAt: '2026-12-01T18:46:00.000Z',
  customer: { id: 'c-2', name: 'Mariana López Ortega' },
  // A later slice's action (cancel_shipment, slice 6) must never reach the menu.
  order: { deliveryMethod: 'CARRIER', pickupBy: null, openDebtCents: 0, shipment: null, actions: ['buy_label', 'cancel_shipment'] },
}

const state = {
  data: ref<OrderListRow[]>([]),
  isLoading: ref(false),
  isError: ref(false),
  globalFilter: ref(''),
  refresh: vi.fn(),
}

const listArgs = vi.hoisted(() => ({ view: null as null | { value: string } }))
vi.mock('../../composables/useOrdersList', () => ({
  useOrdersList: (_filters: unknown, view: { value: string }) => {
    listArgs.view = view
    return {
      pagination: ref({ pageIndex: 0, pageSize: 20 }),
      sorting: ref([{ id: 'confirmedAt', desc: true }]),
      globalFilter: state.globalFilter,
      rowSelection: ref({}),
      columnPinning: ref({ left: [], right: [] }),
      columnVisibility: ref<Record<string, boolean>>({}),
      columnOrder: ref<string[]>([]),
      columnSizing: ref<Record<string, number>>({}),
      density: ref('comfortable'),
      resetLayout: vi.fn(),
      data: computed(() => state.data.value),
      totalCount: computed(() => state.data.value.length),
      pageCount: computed(() => (state.data.value.length ? 1 : 0)),
      isLoading: computed(() => state.isLoading.value),
      isFetching: computed(() => false),
      isError: computed(() => state.isError.value),
      refresh: state.refresh,
      pageSizeOptions: [10, 20, 50],
      showingFrom: computed(() => 1),
      showingTo: computed(() => state.data.value.length),
      filterErrors: computed(() => ({})),
    }
  },
}))

const docs = vi.hoisted(() => ({ downloadLabel: vi.fn(), downloadPolicy: vi.fn() }))
vi.mock('../../composables/useShipmentDocuments', async () => {
  const { ref } = await import('vue')
  return { useShipmentDocuments: () => ({ ...docs, downloading: ref(null) }) }
})
const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()),
  useToast: () => ({ add: toastAdd }),
}))
const tracking = vi.hoisted(() => ({ refresh: vi.fn(), seconds: 0 }))
vi.mock('../../composables/useTrackingRefresh', () => ({
  useTrackingRefresh: () => ({
    refresh: tracking.refresh,
    secondsLeft: () => tracking.seconds,
    cooldownText: () => (tracking.seconds > 0 ? `Podrás actualizar en ${tracking.seconds} s` : null),
    isRefreshing: () => false,
    refreshedAt: () => null,
  }),
}))

const ROW_MENU = 'button[aria-haspopup="menu"]:not([aria-label^="Opciones de la columna"])'

const mounted: VueWrapper[] = []
function mountList() {
  const wrapper = mount(OrdersListView, {
    attachTo: document.body,
    global: {
      stubs: {
        DataTableToolbar: { template: '<div data-testid="toolbar"><slot name="filters" /></div>' },
        DataTablePagination: { template: '<div data-testid="pagination" />' },
        DataTableFilters: true,
        OrderHandoverDialog: { props: ['open', 'saleId', 'openDebtCents', 'title'], template: '<div data-testid="handover-dialog-stub" :data-open="String(open)" :data-sale="saleId" :data-debt="openDebtCents" :data-title="title" />' },
        OrderRowLabelHost: { props: ['open', 'saleId', 'action'], template: '<div data-testid="label-host-stub" :data-open="String(open)" :data-sale="saleId" :data-action="action" />' },
        DebtPaymentModal: {
          props: ['open', 'saleId', 'debtCents', 'storeCreditBalanceCents', 'linkedStoreCredit'],
          template: '<div data-testid="debt-modal-stub" :data-open="String(open)" :data-sale="saleId" :data-balance="String(storeCreditBalanceCents)" :data-linked="linkedStoreCredit === undefined ? \'undefined\' : linkedStoreCredit === null ? \'null\' : linkedStoreCredit.branches.map((b) => b.tenantId + \':\' + b.balanceCents).join(\',\')" />',
        },
      },
    },
  })
  mounted.push(wrapper)
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  isMobile.value = false
  authMock.userCan.mockReturnValue(true)
  state.data.value = []
  state.isLoading.value = false
  state.isError.value = false
  state.globalFilter.value = ''
  tracking.seconds = 0
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})


async function openCollect(wrapper: VueWrapper) {
  await wrapper.get(`tbody tr ${ROW_MENU}`).trigger('click')
  await flushPromises()
  const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) => node.textContent?.trim() === 'Cobrar saldo')!
  item.click()
  await flushPromises()
  return wrapper.get('[data-testid="debt-modal-stub"]')
}

describe('OrdersListView — «Cobrar saldo» and store credit', () => {
  it('a GET /sales row without the balance (the T4 contract) passes 0 and sends no extra request', async () => {
    state.data.value = [pickupRow]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-sale')).toBe('sale-1')
    expect(debt.attributes('data-balance')).toBe('0')
    expect(http.get).not.toHaveBeenCalled()
  })

  it('a row whose customer carries storeCreditBalanceCents hands it over', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-balance')).toBe('12500')
  })

  it('a malformed balance reads 0', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: -1 } }]
    const wrapper = mountList()
    await flushPromises()
    expect((await openCollect(wrapper)).attributes('data-balance')).toBe('0')
  })
})

// linked-customers fix unit (fix 7, handoff 76 §9.7; L14 decision): «Cobrar saldo» from «Pedidos» uses the
// per-branch store credit when the row's customer carries `linkedStoreCredit` (§9.7 lists it on the sale
// detail and drafts, not on GET /sales rows, so today a row rarely has it). Without it: as on main.
describe('OrdersListView — «Cobrar saldo» with store credit of linked branches', () => {
  const LINKED = {
    totalAvailableCents: 52000,
    branches: [
      { tenantId: 'tenant-1', name: 'Sucursal Norte', balanceCents: 17000, current: true },
      { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
    ],
  }

  it('a row whose customer carries linkedStoreCredit hands the branches to the sheet (also for a single-branch user)', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Prueba LC', storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED } as never }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-linked')).toBe('tenant-1:17000,centro:35000')
    expect(debt.attributes('data-balance')).toBe('17000')
  })

  it('without the block the sheet gets null (main\'s tender) and nothing extra is asked', async () => {
    state.data.value = [pickupRow]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-linked')).toBe('null')
    expect(http.get).not.toHaveBeenCalled()
  })

  it('a malformed block is ignored (null)', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Prueba LC', linkedStoreCredit: { branches: 'x' } } as never }]
    const wrapper = mountList()
    await flushPromises()
    expect((await openCollect(wrapper)).attributes('data-linked')).toBe('null')
  })
})
