/**
 * T4b (S6, S11): the «Pedidos» list (design 04) against the real view and the real AppDataTable.
 * Only the data source (useOrdersList), auth and router are mocked.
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

const push = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useRoute: () => ({ query: {}, path: '/pos/pedidos' }),
}))

const authMock = { userCan: vi.fn((_action: string, _subject?: string) => true), currentTenantId: 'tenant-1' }
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => authMock }))

// The business switch «Saldo a favor compartido» stays OFF (the default): «Cobrar saldo» opens as on main.
// OrdersListView.storeCredit.spec.ts covers the switch ON.
vi.mock('@/features/system/linked-customers-settings/api/linkedMoneySettings.api', () => ({
  linkedMoneySettingsApi: { get: vi.fn(async () => ({ sharedStoreCredit: false, sharedCredit: false, updatedAt: null, updatedBy: null })), put: vi.fn() },
}))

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
      plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]],
      stubs: {
        DataTableToolbar: { template: '<div data-testid="toolbar"><slot name="filters" /></div>' },
        DataTablePagination: { template: '<div data-testid="pagination" />' },
        DataTableFilters: true,
        OrderHandoverDialog: { props: ['open', 'saleId', 'openDebtCents', 'title'], template: '<div data-testid="handover-dialog-stub" :data-open="String(open)" :data-sale="saleId" :data-debt="openDebtCents" :data-title="title" />' },
        OrderRowLabelHost: { props: ['open', 'saleId', 'action'], template: '<div data-testid="label-host-stub" :data-open="String(open)" :data-sale="saleId" :data-action="action" />' },
        DebtPaymentModal: { props: ['open', 'saleId', 'debtCents'], template: '<div data-testid="debt-modal-stub" :data-open="String(open)" :data-sale="saleId" :data-debt="debtCents" />' },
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

describe('OrdersListView — page', () => {
  it('titles the page and offers the saved views the backend supports now', async () => {
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Pedidos')
    const tabs = wrapper.findAll('[role="tab"]').map((tab) => tab.text())
    expect(tabs).toEqual(['Todos', 'Sin guía', 'En camino', 'Por conciliar', 'Recoger vencidos', 'Por cobrar'])
  })

  it('switching a view hands its id to the list query', async () => {
    const wrapper = mountList()
    await flushPromises()
    expect(listArgs.view?.value).toBe('todos')
    const tab = wrapper.findAll('[role="tab"]').find((t) => t.text() === 'Recoger vencidos')!
    await tab.trigger('click')
    await flushPromises()
    expect(listArgs.view?.value).toBe('recoger-vencidos')
  })

  it('shows the no-permission state without read:Sale', async () => {
    authMock.userCan.mockImplementation((action: string, subject?: string) => !(action === 'read' && subject === 'Sale'))
    const wrapper = mountList()
    await flushPromises()
    const empty = wrapper.get('.hf-empty-state')
    expect(empty.attributes('data-kind')).toBe('forbidden')
    expect(empty.text()).toContain('No tienes acceso a Pedidos')
  })
})

describe('OrdersListView — states', () => {
  it('first use: «Aún no hay pedidos» with a way to the sale', async () => {
    const wrapper = mountList()
    await flushPromises()
    const empty = wrapper.get('.hf-empty-state')
    expect(empty.text()).toContain('Aún no hay pedidos')
    await wrapper.get('[data-testid="empty-state-action"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/pos/ventas/nueva')
  })

  it('error: a human title, never the server message', async () => {
    state.isError.value = true
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.text()).toContain('No se pudieron cargar los pedidos')
  })

  it('no match: names the search', async () => {
    state.globalFilter.value = '7714'
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.get('.hf-empty-state').attributes('data-kind')).toBe('no-match')
  })
})

describe('OrdersListView — rows', () => {
  it('shows customer, folio, method, pickup/guide, status and balance', async () => {
    state.data.value = [pickupRow, carrierRow]
    const wrapper = mountList()
    await flushPromises()

    const rows = wrapper.findAll('tbody tr')
    const pickup = rows[0]!.text()
    expect(pickup).toContain('Jorge Gutiérrez')
    expect(pickup).toContain('#31')
    expect(pickup).toContain('Recoger en tienda')
    expect(pickup).toContain('Recoger antes de 28 nov')
    expect(pickup).toContain('Vencido hace 3 días')
    expect(pickup).toContain('$1,526.00')

    const carrier = rows[1]!.text()
    expect(carrier).toContain('Paquetería')
    expect(carrier).toContain('Sin guía')
    expect(carrier).toContain('$0.00')
  })

  it('opens the sale detail on row click', async () => {
    state.data.value = [pickupRow]
    const wrapper = mountList()
    await flushPromises()
    await wrapper.get('[data-testid="order-link-sale-1"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/pos/ventas/sale-1')
  })

  it('renders a ⋮ menu only for rows with actions the POS can run', async () => {
    const counterLike = { ...carrierRow, id: 'sale-9', order: { ...carrierRow.order!, actions: ['cancel_shipment'] } }
    state.data.value = [pickupRow, carrierRow, counterLike]
    const wrapper = mountList()
    await flushPromises()
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.findAll(ROW_MENU)).toHaveLength(1)
    expect(rows[1]!.findAll(ROW_MENU)).toHaveLength(1)
    // cancel_shipment is slice 6: no menu at all.
    expect(rows[2]!.findAll(ROW_MENU)).toHaveLength(0)
  })

  it('«Entregar…» opens the handover dialog and «Cobrar saldo» the existing payment sheet', async () => {
    state.data.value = [pickupRow]
    const wrapper = mountList()
    await flushPromises()

    await wrapper.get(`tbody tr ${ROW_MENU}`).trigger('click')
    await flushPromises()
    const items = [...document.body.querySelectorAll('[role="menuitem"]')]
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Entregar…', 'Cobrar saldo'])

    ;(items[0] as HTMLElement).click()
    await flushPromises()
    const dialog = wrapper.get('[data-testid="handover-dialog-stub"]')
    expect(dialog.attributes('data-open')).toBe('true')
    expect(dialog.attributes('data-sale')).toBe('sale-1')
    expect(dialog.attributes('data-debt')).toBe('152600')
    // Live audit L7: the dialog names the sale by its full folio, as the sale detail does.
    expect(dialog.attributes('data-title')).toBe('Venta A-202611-000031 · Jorge Gutiérrez')

    await wrapper.get(`tbody tr ${ROW_MENU}`).trigger('click')
    await flushPromises()
    ;([...document.body.querySelectorAll('[role="menuitem"]')][1] as HTMLElement).click()
    await flushPromises()
    const debt = wrapper.get('[data-testid="debt-modal-stub"]')
    expect(debt.attributes('data-open')).toBe('true')
    expect(debt.attributes('data-sale')).toBe('sale-1')
    expect(debt.attributes('data-debt')).toBe('152600')
  })
})

// ─── T5 (S4, S11): shipments in the list (handoff 37 §6) ───────────────────────

const activeRow: OrderListRow = {
  ...carrierRow,
  id: 'sale-3',
  customer: { id: 'c-3', name: 'Ricardo Sánchez Vega' },
  order: {
    deliveryMethod: 'CARRIER', pickupBy: null, openDebtCents: 0,
    shipment: { id: 'shp-3', status: 'PURCHASED', provider: 'SKYDROPX', carrier: 'FedEx', trackingNumber: '771433890122', lastEvent: { status: 'PURCHASED', description: 'Guía generada', occurredAt: '2026-12-01T16:00:00.000Z' } },
    actions: ['reprint_label'],
  },
}
const unknownRow: OrderListRow = {
  ...carrierRow,
  id: 'sale-4',
  customer: { id: 'c-4', name: 'Clínica Veterinaria Patitas' },
  order: {
    deliveryMethod: 'CARRIER', pickupBy: null, openDebtCents: 0,
    shipment: { id: 'shp-4', status: 'PURCHASE_UNKNOWN', provider: 'SKYDROPX', carrier: 'DHL', trackingNumber: null, lastEvent: null },
    actions: ['reconcile'],
  },
}

async function openMenu(wrapper: VueWrapper, rowIndex: number) {
  await wrapper.findAll('tbody tr')[rowIndex]!.get(ROW_MENU).trigger('click')
  await flushPromises()
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
}

describe('OrdersListView — shipments', () => {
  it('shows carrier + tracking, the last event and the guide status per row', async () => {
    state.data.value = [activeRow, unknownRow, carrierRow]
    const wrapper = mountList()
    await flushPromises()
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.text()).toContain('FedEx')
    expect(rows[0]!.text()).toContain('Skydropx · 771433890122')
    expect(rows[0]!.text()).toContain('Guía generada')
    expect(rows[0]!.text()).toContain('Guía activa')
    expect(rows[1]!.text()).toContain('Resultado incierto')
    expect(rows[2]!.text()).toContain('Sin guía')
  })

  it('«Generar guía…» opens the label host for that sale', async () => {
    state.data.value = [carrierRow]
    const wrapper = mountList()
    await flushPromises()
    const items = await openMenu(wrapper, 0)
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Generar guía…'])
    items[0]!.click()
    await flushPromises()
    const host = wrapper.get('[data-testid="label-host-stub"]')
    expect(host.attributes('data-open')).toBe('true')
    expect(host.attributes('data-sale')).toBe('sale-2')
    expect(host.attributes('data-action')).toBe('buy_label')
  })

  it('«Conciliar…» opens the label host in reconcile mode', async () => {
    state.data.value = [unknownRow]
    const wrapper = mountList()
    await flushPromises()
    const items = await openMenu(wrapper, 0)
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Conciliar…'])
    items[0]!.click()
    await flushPromises()
    expect(wrapper.get('[data-testid="label-host-stub"]').attributes('data-action')).toBe('reconcile')
  })

  it('«Reimprimir guía» downloads the label in its bought format', async () => {
    docs.downloadLabel.mockResolvedValue({ ok: true })
    state.data.value = [activeRow]
    const wrapper = mountList()
    await flushPromises()
    const items = await openMenu(wrapper, 0)
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Reimprimir guía'])
    items[0]!.click()
    await flushPromises()
    expect(docs.downloadLabel).toHaveBeenCalledWith('shp-3')
  })
})

// ─── T6 (S4, S11): tracking in the list (handoff 38 §1, §4) ─────────────────────

const movingRow: OrderListRow = {
  ...carrierRow,
  id: 'sale-5',
  deliveryStatus: 'SHIPPED',
  customer: { id: 'c-5', name: 'Ana Belén Torres' },
  order: {
    deliveryMethod: 'CARRIER', pickupBy: null, openDebtCents: 0,
    shipment: { id: 'shp-5', status: 'OUT_FOR_DELIVERY', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', trackingNumber: '3015882044', lastEvent: { status: 'OUT_FOR_DELIVERY', description: 'En reparto', occurredAt: '2026-12-01T15:00:00.000Z' } },
    actions: ['reprint_label', 'refresh_tracking'],
  },
}
const incidentRow: OrderListRow = {
  ...movingRow,
  id: 'sale-6',
  order: {
    ...movingRow.order!,
    shipment: { ...movingRow.order!.shipment!, id: 'shp-6', status: 'EXCEPTION', lastEvent: { status: 'EXCEPTION', description: 'Domicilio no encontrado', occurredAt: '2026-12-01T17:30:00.000Z' } },
  },
}
const deliveredRow: OrderListRow = {
  ...movingRow,
  id: 'sale-7',
  deliveryStatus: 'DELIVERED',
  order: {
    ...movingRow.order!,
    shipment: { ...movingRow.order!.shipment!, id: 'shp-7', status: 'DELIVERED', lastEvent: { status: 'DELIVERED', description: 'Entregado a Ana', occurredAt: '2026-11-29T20:05:00.000Z' } },
    actions: ['reprint_label'],
  },
}

describe('OrdersListView — tracking', () => {
  it('the last event column shows the status label and the relative time', async () => {
    state.data.value = [movingRow, incidentRow, deliveredRow]
    const wrapper = mountList()
    await flushPromises()
    const cells = wrapper.findAll('[data-testid="order-last-event"]')
    expect(cells[0]!.text()).toContain('En ruta de entrega')
    expect(cells[0]!.text()).toContain('hace 3 h')
    expect(cells[1]!.text()).toContain('Incidencia')
    expect(cells[1]!.text()).toContain('Domicilio no encontrado')
    expect(cells[1]!.text()).toContain('hace 30 min')
    expect(cells[2]!.text()).toContain('Entregado')
    expect(cells[2]!.text()).toContain('hace 1 día')
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.text()).toContain('En ruta de entrega')
    expect(rows[2]!.get('[data-testid="order-status"]').text()).toContain('Entregado')
  })

  it('«Actualizar rastreo» in the row menu refreshes that shipment and confirms', async () => {
    tracking.refresh.mockResolvedValue({ kind: 'refreshed', shipment: { id: 'shp-5' } })
    state.data.value = [movingRow]
    const wrapper = mountList()
    await flushPromises()
    const items = await openMenu(wrapper, 0)
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Reimprimir guía', 'Actualizar rastreo'])
    items[1]!.click()
    await flushPromises()
    expect(tracking.refresh).toHaveBeenCalledWith('shp-5', 'sale-5')
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rastreo actualizado', color: 'success' }))
  })

  it('a 429 or an error is told in Spanish; during the countdown the item is disabled', async () => {
    tracking.refresh.mockResolvedValue({ kind: 'error', code: 'SHIPMENT_NOT_TRACKABLE', message: 'Esta guía ya terminó su recorrido: no hay más rastreo que consultar. Actualizamos el pedido.' })
    state.data.value = [movingRow]
    const wrapper = mountList()
    await flushPromises()
    let items = await openMenu(wrapper, 0)
    items[1]!.click()
    await flushPromises()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo actualizar el rastreo', description: expect.stringContaining('ya terminó'), color: 'error' }))

    tracking.seconds = 25
    state.data.value = [{ ...movingRow }]
    await flushPromises()
    items = await openMenu(wrapper, 0)
    const refresh = items.find((item) => item.textContent?.includes('Podrás actualizar en 25 s'))
    expect(refresh).toBeDefined()
    expect(refresh!.getAttribute('aria-disabled') ?? refresh!.getAttribute('data-disabled')).not.toBeNull()
  })

  it('regression: rows without shipment keep «—» in the last event column', async () => {
    state.data.value = [pickupRow, carrierRow]
    const wrapper = mountList()
    await flushPromises()
    expect(wrapper.findAll('[data-testid="order-last-event"]')).toHaveLength(0)
  })
})

// reserved-stock T2 (handoff 70 §8.3): «Falta stock» on the row.
describe('OrdersListView — stock shortage', () => {
  it('marks a row with «Falta stock» only when hasStockShortage', async () => {
    state.data.value = [{ ...pickupRow, hasStockShortage: true }, carrierRow]
    const wrapper = mountList()
    await flushPromises()
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.get('[data-testid="order-stock-shortage"]').text()).toContain('Falta stock')
    expect(rows[1]!.find('[data-testid="order-stock-shortage"]').exists()).toBe(false)
  })
})
