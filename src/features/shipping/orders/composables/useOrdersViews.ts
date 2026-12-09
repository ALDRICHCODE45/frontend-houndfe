import { computed, type Ref } from 'vue'
import type {
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  SortingState,
  VisibilityState,
} from '@tanstack/vue-table'
import type { TableDensity } from '@/core/shared/components/DataTable'
import { useTableViews, type TableViewDefinition } from '@/core/shared/composables/useTableViews'
import type { ServerTableParams } from '@/core/shared/types/table.types'
import type { OrdersListParams } from '../interfaces/orders.types'

/**
 * Saved views of «Pedidos» (design 04). «En camino» lists carrier orders in SHIPPED: the backend sets
 * SHIPPED only while the current label is IN_TRANSIT, OUT_FOR_DELIVERY or EXCEPTION (odd L20), so
 * incidents show here too. «Por conciliar» reads the shipment status (handoff 37 §6) and also lists PURCHASING, so a purchase that died mid-way (which
 * the backend lets a manager reconcile after 10 minutes) is not lost.
 */
export type OrdersViewId = 'todos' | 'sin-guia' | 'en-camino' | 'por-conciliar' | 'recoger-vencidos' | 'por-cobrar'
export interface OrdersViewQuery {
  view: OrdersViewId
}

/** The backend filter each view adds on top of `deliveryMethod` (handoff 36 §4, 37 §6). */
const VIEW_FILTERS: Record<OrdersViewId, Partial<OrdersListParams>> = {
  todos: {},
  'sin-guia': { shipmentStatus: 'NONE' },
  'en-camino': { deliveryMethod: 'CARRIER', deliveryStatus: 'SHIPPED' },
  'por-conciliar': { shipmentStatus: 'PURCHASE_UNKNOWN,PURCHASING' },
  'recoger-vencidos': { pickupOverdue: true },
  // Open debt: the existing payment-status filter, on confirmed orders only.
  'por-cobrar': { status: 'CONFIRMED', paymentStatus: 'PARTIAL,CREDIT' },
}

const VIEW_IDS = Object.keys(VIEW_FILTERS) as OrdersViewId[]

export const ORDERS_DEFAULT_SORTING: SortingState = [{ id: 'confirmedAt', desc: true }]

export const ORDERS_DEFAULT_VISIBILITY: VisibilityState = {
  customer: true,
  method: true,
  delivery: true,
  lastEvent: true,
  orderStatus: true,
  debtCents: true,
  actions: true,
}

export const ORDERS_VIEWS: TableViewDefinition<OrdersViewQuery>[] = [
  { id: 'todos', name: 'Todos', query: { view: 'todos' } },
  { id: 'sin-guia', name: 'Sin guía', query: { view: 'sin-guia' } },
  { id: 'en-camino', name: 'En camino', query: { view: 'en-camino' } },
  // Oldest uncertain purchase first: it has waited the longest.
  { id: 'por-conciliar', name: 'Por conciliar', sorting: [{ id: 'confirmedAt', desc: false }], query: { view: 'por-conciliar' } },
  // Oldest pickup first: the longest overdue leads.
  { id: 'recoger-vencidos', name: 'Recoger vencidos', sorting: [{ id: 'confirmedAt', desc: false }], query: { view: 'recoger-vencidos' } },
  { id: 'por-cobrar', name: 'Por cobrar', sorting: [{ id: 'debtCents', desc: true }], query: { view: 'por-cobrar' } },
]

export function sanitizeOrdersViewQuery(raw: unknown): OrdersViewQuery | undefined {
  const view = (raw as Partial<OrdersViewQuery> | null)?.view
  return typeof view === 'string' && VIEW_IDS.includes(view as OrdersViewId) ? { view: view as OrdersViewId } : undefined
}

const ALLOWED_SORT_BY: ReadonlySet<string> = new Set(['confirmedAt', 'totalCents', 'createdAt', 'debtCents'])

function csv(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.length > 0 ? value.join(',') : undefined
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

/**
 * GET /sales params of the list: page, sort and search from the table, the method, delivery and
 * guide filters, and the view's own filter (a view with its own shipment status wins over the
 * «Guía» filter: views are explicit tasks). Without a method filter every order is listed (`ANY`), so a
 * counter sale never shows here.
 */
export function buildOrdersListParams(
  table: Pick<ServerTableParams, 'pageIndex' | 'pageSize' | 'sorting' | 'globalFilter'>,
  filters: Record<string, unknown>,
  view: OrdersViewId,
): OrdersListParams {
  const first = table.sorting?.[0]
  const sortBy = first && ALLOWED_SORT_BY.has(first.id) ? (first.id as OrdersListParams['sortBy']) : 'confirmedAt'
  const sortOrder: 'asc' | 'desc' = first && ALLOWED_SORT_BY.has(first.id) ? (first.desc ? 'desc' : 'asc') : 'desc'
  const q = table.globalFilter?.trim()
  const deliveryStatus = csv(filters.deliveryStatus)
  const shipmentStatus = csv(filters.shipmentStatus)
  const hasStockShortage = csv(filters.hasStockShortage) === 'true'
  return {
    page: table.pageIndex + 1,
    limit: table.pageSize,
    sortBy,
    sortOrder,
    ...(q ? { q } : {}),
    deliveryMethod: csv(filters.deliveryMethod) ?? 'ANY',
    ...(deliveryStatus ? { deliveryStatus } : {}),
    ...(shipmentStatus ? { shipmentStatus } : {}),
    ...(hasStockShortage ? { hasStockShortage: true } : {}),
    ...VIEW_FILTERS[view],
  }
}

export function useOrdersViews(options: {
  columnIds: readonly string[]
  layout: {
    order: Ref<ColumnOrderState>
    pinning: Ref<ColumnPinningState>
    sizing: Ref<ColumnSizingState>
    visibility: Ref<VisibilityState>
    density: Ref<TableDensity>
  }
  sorting: Ref<SortingState>
  view: Ref<OrdersViewId>
  defaultVisibility: VisibilityState
}) {
  const query = computed<OrdersViewQuery>({
    get: () => ({ view: options.view.value }),
    set: (next) => {
      options.view.value = next.view
    },
  })
  return useTableViews<OrdersViewQuery>({
    persistKey: 'pos-orders-list',
    builtIns: ORDERS_VIEWS,
    columnIds: options.columnIds,
    defaults: {
      layout: { visibility: options.defaultVisibility, pinning: { left: [], right: [] } },
      sorting: ORDERS_DEFAULT_SORTING,
      query: { view: 'todos' },
    },
    layout: options.layout,
    sorting: options.sorting,
    query,
    sanitizeQuery: sanitizeOrdersViewQuery,
  })
}
