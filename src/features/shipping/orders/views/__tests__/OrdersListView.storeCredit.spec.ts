/**
 * bot-cancellations-refunds T11 gap 2 (doc 74 §7, «Diferencias (T4)» 5, 8): «Cobrar saldo» from «Pedidos»
 * hands the debt payment the customer's «Saldo a favor» from what the list already has (the row's
 * customer), with no extra request. Doc 74 «Diferencias (T4)» 8 lists the balance on GET /sales/:id,
 * not on GET /sales rows, so today the row carries none and the tile stays hidden (balance 0).
 *
 * linked-customers (handoff 76 §9.4, §9.7): only with the business switch «Saldo a favor compartido» ON does
 * «Cobrar saldo» read GET /customers/:id first; OFF (the default), unknown, or unreadable: as on main.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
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

// The business switch «Saldo a favor compartido» (GET /business-settings/linked-customers, handoff 76 §9.4).
// Every GET goes through `http.get`, routed by URL: the switch, then GET /customers/:id.
const SETTINGS_PATH = '/business-settings/linked-customers'
const routes = {
  settings: (): Promise<unknown> => Promise.resolve({ data: { sharedStoreCredit: false, sharedCredit: false } }),
  customer: (_url: string): Promise<unknown> => Promise.reject(new Error('not stubbed')),
}
function switchOn() {
  routes.settings = () => Promise.resolve({ data: { sharedStoreCredit: true, sharedCredit: false } })
}
const settingsCalls = () => http.get.mock.calls.filter(([url]) => url === SETTINGS_PATH).length
const customerCalls = () => http.get.mock.calls.filter(([url]) => String(url).startsWith('/customers/')).length

const mounted: VueWrapper[] = []
function mountList(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const wrapper = mount(OrdersListView, {
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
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
  routes.settings = () => Promise.resolve({ data: { sharedStoreCredit: false, sharedCredit: false } })
  routes.customer = () => Promise.reject(new Error('not stubbed'))
  http.get.mockImplementation((url: string) => (url === SETTINGS_PATH ? routes.settings() : routes.customer(url)))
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

// Switch «Saldo a favor compartido» OFF (the default): exactly as on main — the sheet opens at once with
// what the row has, and «Cobrar saldo» sends no customer read.
describe('OrdersListView — «Cobrar saldo» and store credit', () => {
  it('a GET /sales row without the balance (the T4 contract) passes 0 and sends no extra request', async () => {
    state.data.value = [pickupRow]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-sale')).toBe('sale-1')
    expect(debt.attributes('data-balance')).toBe('0')
    expect(customerCalls()).toBe(0)
  })

  it('a row whose customer carries storeCreditBalanceCents hands it over', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-balance')).toBe('12500')
    expect(customerCalls()).toBe(0)
  })

  it('a malformed balance reads 0', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: -1 } }]
    const wrapper = mountList()
    await flushPromises()
    expect((await openCollect(wrapper)).attributes('data-balance')).toBe('0')
  })

  it('opens the sheet in the same tick as the click, with no wait', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    await wrapper.get(`tbody tr ${ROW_MENU}`).trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) => node.textContent?.trim() === 'Cobrar saldo')!.click()
    await wrapper.vm.$nextTick()
    const debt = wrapper.get('[data-testid="debt-modal-stub"]')
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-balance')).toBe('12500')
    expect(customerCalls()).toBe(0)
  })

  it('a failed or forbidden switch read behaves as on main', async () => {
    routes.settings = () => Promise.reject(Object.assign(new Error('forbidden'), { response: { status: 403 } }))
    routes.customer = () => Promise.resolve({ data: { id: 'c-1', firstName: 'Jorge', storeCreditBalanceCents: 99900 } })
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-balance')).toBe('12500')
    expect(debt.attributes('data-linked')).toBe('null')
    expect(customerCalls()).toBe(0)
  })

  it('a switch still unknown (its read has not settled) behaves as on main: no wait for it', async () => {
    routes.settings = () => new Promise(() => undefined)
    routes.customer = () => Promise.resolve({ data: { id: 'c-1', firstName: 'Jorge', storeCreditBalanceCents: 99900 } })
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-balance')).toBe('12500')
    expect(customerCalls()).toBe(0)
  })

  it('without read:Customer the switch is not read and the sheet opens as on main', async () => {
    authMock.userCan.mockImplementation((action: string, subject?: string) => !(action === 'read' && subject === 'Customer'))
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Jorge Gutiérrez', storeCreditBalanceCents: 12500 } }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-balance')).toBe('12500')
    expect(settingsCalls()).toBe(0)
    expect(customerCalls()).toBe(0)
  })

  it('reads the switch once per session, not per «Cobrar saldo» click (nor per visit)', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    state.data.value = [pickupRow]
    const first = mountList(queryClient)
    await flushPromises()
    await openCollect(first)
    await openCollect(first)
    first.unmount()
    mounted.splice(mounted.indexOf(first), 1)
    const second = mountList(queryClient)
    await flushPromises()
    await openCollect(second)
    expect(settingsCalls()).toBe(1)
    expect(customerCalls()).toBe(0)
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
    expect(customerCalls()).toBe(0)
  })

  it('a malformed block is ignored (null)', async () => {
    state.data.value = [{ ...pickupRow, customer: { id: 'c-1', name: 'Prueba LC', linkedStoreCredit: { branches: 'x' } } as never }]
    const wrapper = mountList()
    await flushPromises()
    expect((await openCollect(wrapper)).attributes('data-linked')).toBe('null')
  })
})

// linked-customers final live check (L20 gap, handoff 76 §9.7): GET /sales rows carry the customer's balance
// here but never `linkedStoreCredit`, so «Cobrar saldo» from «Pedidos» offered only this branch's store credit
// ($350.00) while the same order's detail offered every branch ($520.00). With the switch «Saldo a favor
// compartido» ON, the list reads the customer (GET /customers/:id, the same block the customer page and the
// sale detail use) before opening the sheet. With it OFF there is nothing of other branches to offer.
describe('OrdersListView — switch ON: «Cobrar saldo» reads the customer for store credit of linked branches', () => {
  const LINKED_RAW = {
    totalAvailableCents: 52000,
    branches: [
      { tenantId: 'tenant-1', name: 'Sucursal Centro', balanceCents: 35000, current: true },
      { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: false },
    ],
  }
  const rowWithBalance = { ...pickupRow, customer: { id: 'c-1', name: 'Prueba LC', storeCreditBalanceCents: 35000 } }

  beforeEach(() => switchOn())

  it('hands the per-branch store credit of GET /customers/:id to the sheet', async () => {
    routes.customer = () => Promise.resolve({ data: { id: 'c-1', firstName: 'Prueba LC', storeCreditBalanceCents: 35000, linkedStoreCredit: LINKED_RAW } })
    state.data.value = [rowWithBalance]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(http.get).toHaveBeenCalledWith('/customers/c-1')
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-linked')).toBe('tenant-1:35000,norte:17000')
    expect(debt.attributes('data-balance')).toBe('35000')
  })

  it('uses the fresh balance of the customer over the row', async () => {
    routes.customer = () => Promise.resolve({ data: { id: 'c-1', firstName: 'Prueba LC', storeCreditBalanceCents: 20000 } })
    state.data.value = [rowWithBalance]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-balance')).toBe('20000')
    expect(debt.attributes('data-linked')).toBe('null')
  })

  it('opens the sheet only after the read settles, so this branch\'s tender never shows first', async () => {
    let resolve!: (value: unknown) => void
    routes.customer = () => new Promise((done) => { resolve = done })
    state.data.value = [rowWithBalance]
    const wrapper = mountList()
    await flushPromises()
    await wrapper.get(`tbody tr ${ROW_MENU}`).trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) => node.textContent?.trim() === 'Cobrar saldo')!.click()
    await flushPromises()
    expect(wrapper.find('[data-testid="debt-modal-stub"]').exists()).toBe(false)
    resolve({ data: { id: 'c-1', firstName: 'Prueba LC', storeCreditBalanceCents: 35000, linkedStoreCredit: LINKED_RAW } })
    await flushPromises()
    const debt = wrapper.get('[data-testid="debt-modal-stub"]')
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-linked')).toBe('tenant-1:35000,norte:17000')
  })

  it('a failed read falls back to what the row has (as before)', async () => {
    routes.customer = () => Promise.reject(Object.assign(new Error('forbidden'), { response: { status: 403 } }))
    state.data.value = [rowWithBalance]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-balance')).toBe('35000')
    expect(debt.attributes('data-linked')).toBe('null')
  })

  it('a row without customer opens at once and asks nothing', async () => {
    state.data.value = [{ ...pickupRow, customer: null }]
    const wrapper = mountList()
    await flushPromises()
    const debt = await openCollect(wrapper)
    expect(debt.attributes('data-open')).toBe('true')
    expect(customerCalls()).toBe(0)
  })

  it('keeps the switch after idle minutes: the prefetched entry is never garbage-collected (verify L21 M1)', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    state.data.value = [rowWithBalance]
    mountList(queryClient)
    await flushPromises()
    const entry = queryClient.getQueryCache().find({ queryKey: ['business-settings'], exact: false })
    expect(entry?.options.gcTime).toBe(Infinity)
  })

  it('reads the switch once across several «Cobrar saldo» clicks (the customer, each time)', async () => {
    routes.customer = () => Promise.resolve({ data: { id: 'c-1', firstName: 'Prueba LC', storeCreditBalanceCents: 35000, linkedStoreCredit: LINKED_RAW } })
    state.data.value = [rowWithBalance]
    const wrapper = mountList()
    await flushPromises()
    await openCollect(wrapper)
    await openCollect(wrapper)
    await openCollect(wrapper)
    expect(settingsCalls()).toBe(1)
    expect(customerCalls()).toBe(3)
  })
})
