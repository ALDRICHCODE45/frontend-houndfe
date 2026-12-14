<script setup lang="ts">
/**
 * «Pedidos» (design 04): sales delivered later — by carrier, own route or store pickup. GET /sales
 * restricted to orders (handoff 36 §4, 37 §6) on the shared AppDataTable, with saved views per task,
 * method / guide / delivery filters, carrier + tracking and the last event per row, and the ⋮
 * actions the backend computes per row (the ones the POS can run: «Generar guía…», «Reimprimir
 * guía», «Actualizar rastreo», «Conciliar…», «Entregar…», «Cobrar saldo»). The last event reads by its
 * normalized tracking status with relative time (handoff 38). The whole row opens the sale detail, where the
 * «Pedido» block lives.
 */
import { computed, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useQueryClient } from '@tanstack/vue-query'
import type { TableColumn } from '@nuxt/ui'
import { AppDataTable, DataTableViews, createSimpleHeader } from '@/core/shared/components/DataTable'
import { DataTableFilters, useDataTableFilters, useFiltersUrlAdapter } from '@/core/shared/data-table-filters'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { TableMobileField } from '@/core/shared/types/table.types'
import { linkedMoneySettingsQueryKeys } from '@/core/shared/constants/query-keys'
import { linkedMoneySettingsApi } from '@/features/system/linked-customers-settings/api/linkedMoneySettings.api'
import type { LinkedMoneySettings } from '@/features/system/linked-customers-settings/interfaces/linkedMoneySettings.types'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import DebtPaymentModal from '@/features/POS/sales/components/DebtPaymentModal.vue'
import { storeCreditBalanceOf } from '@/core/shared/payments/storeCredit'
// linked-customers (handoff 76 §9.7): «Cobrar saldo» reads the customer for the store credit of linked branches.
import { customerApi, mapLinkedStoreCredit } from '@/features/POS/customers/api/customer.api'
import type { LinkedStoreCredit } from '@/features/POS/customers/interfaces/customer.types'
import { extractFolioNumber } from '@/features/POS/sales/utils/saleFolio.utils'
import OrderHandoverDialog from '../components/OrderHandoverDialog.vue'
import OrderRowLabelHost from '../components/OrderRowLabelHost.vue'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import { useTrackingRefresh } from '../composables/useTrackingRefresh'
import { lastEventSummary, shipmentCarrierText } from '../utils/shipmentFormat'
import { createOrdersFiltersSchema } from '../config/ordersFiltersSchema'
import { useOrdersList } from '../composables/useOrdersList'
import { ORDERS_DEFAULT_VISIBILITY, ORDERS_VIEWS, useOrdersViews, type OrdersViewId } from '../composables/useOrdersViews'
import type { OrderListRow, OrderRowLabelAction } from '../interfaces/orders.types'
import {
  businessToday,
  calendarDateText,
  isPickupOverdue,
  orderActionsForSlice,
  orderMethodIcon,
  orderMethodLabel,
  orderStatusBadge,
  overdueLabel,
} from '../utils/orderFormat'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
declare const useToast: () => { add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void }

const PORTAL = 'hf-theme hf-ui orders-list-portal'

const router = useRouter()
const authStore = useAuthStore()
const canRead = computed(() => authStore.userCan('read', 'Sale'))
const canCreateSale = computed(() => authStore.userCan('create', 'Sale'))
const isMobile = useBreakpoints(breakpointsTailwind).smaller('md')
const today = businessToday()

const filtersSchema = createOrdersFiltersSchema()
const filtersAdapter = useFiltersUrlAdapter(filtersSchema)
const filtersCtl = useDataTableFilters(filtersSchema, filtersAdapter)
const filtersState = computed({
  get: () => filtersCtl.state.value,
  set: (next) => {
    filtersCtl.state.value = next
  },
})

const view = ref<OrdersViewId>('todos')

const {
  pagination,
  sorting,
  globalFilter,
  rowSelection,
  columnPinning,
  columnVisibility,
  columnOrder,
  columnSizing,
  density,
  resetLayout,
  data,
  totalCount,
  pageCount,
  isLoading,
  isFetching,
  isError,
  refresh,
  pageSizeOptions,
  showingFrom,
  showingTo,
  filterErrors,
} = useOrdersList(filtersCtl.backendParams, view)

// ─── Row helpers ───────────────────────────────────────────────────────────────

const methodOf = (row: OrderListRow) => row.order?.deliveryMethod ?? ''
const customerName = (row: OrderListRow) => row.customer?.name ?? 'Público en general'
const folioText = (row: OrderListRow) => (row.folio ? extractFolioNumber(row.folio) : 'Sin folio')
const whenText = (row: OrderListRow) => (row.confirmedAt ? formatShortDateTime(row.confirmedAt) : 'Fecha no disponible')
const openDebt = (row: OrderListRow) => Math.max(0, row.order?.openDebtCents ?? row.debtCents ?? 0)
const overdue = (row: OrderListRow) => isPickupOverdue(row.order, row.deliveryStatus, today)

function deliveryText(row: OrderListRow): string | null {
  if (methodOf(row) !== 'STORE_PICKUP') return null
  const pickupBy = row.order?.pickupBy
  return pickupBy ? `Recoger antes de ${calendarDateText(pickupBy)}` : 'Sin fecha para recoger'
}

/** Carrier rows with a shipment: «FedEx» + «Skydropx · 7714 3389 0122». */
function guideText(row: OrderListRow): { carrier: string; detail: string } | null {
  const shipment = row.order?.shipment
  if (methodOf(row) !== 'CARRIER' || !shipment) return null
  return shipmentCarrierText(shipment)
}

const lastEventText = (row: OrderListRow) => lastEventSummary(row.order?.shipment?.lastEvent)

function statusOf(row: OrderListRow): { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; urgent?: boolean } {
  if (overdue(row) && row.order?.pickupBy) return { label: overdueLabel(row.order.pickupBy, today), tone: 'warning', urgent: true }
  return orderStatusBadge({
    status: row.status,
    deliveryStatus: row.deliveryStatus,
    deliveryMethod: methodOf(row),
    hasShipment: row.order?.shipment != null,
    shipmentStatus: row.order?.shipment?.status ?? null,
  })
}

const tracking = useTrackingRefresh()

/** «Actualizar rastreo» is disabled while the shared 429 countdown of that shipment runs. */
function actionsOf(row: OrderListRow) {
  const shipmentId = row.order?.shipment?.id
  return orderActionsForSlice(row.order?.actions).map((action) => {
    if (action.key !== 'refresh_tracking' || !shipmentId) return action
    const cooldown = tracking.cooldownText(shipmentId)
    return cooldown ? { ...action, label: cooldown, disabled: true } : { ...action, disabled: tracking.isRefreshing(shipmentId) }
  })
}

// ─── Columns ───────────────────────────────────────────────────────────────────

const MOBILE: Record<string, TableMobileField<OrderListRow>[]> = {
  method: [{ role: 'lead', icon: (row) => orderMethodIcon(methodOf(row)) }],
  customer: [
    { role: 'primary', value: customerName },
    {
      role: 'secondary',
      value: (row) => {
        const guide = guideText(row)
        const lead = deliveryText(row) ?? (guide ? `${guide.carrier} · ${guide.detail}` : orderMethodLabel(methodOf(row)))
        return `${lead} · ${folioText(row)}`
      },
    },
  ],
  orderStatus: [{ role: 'status', value: (row) => statusOf(row).label, tone: (row) => statusOf(row).tone }],
  debtCents: [
    { role: 'figure', value: (row) => formatCentsMXN(openDebt(row)), tone: (row) => (openDebt(row) > 0 ? 'warning' : 'muted') },
    { role: 'figureNote', value: (row) => (openDebt(row) > 0 ? 'Debe' : null) },
  ],
}

const baseColumns: TableColumn<OrderListRow>[] = [
  { id: 'customer', header: createSimpleHeader('Cliente'), enableSorting: false, meta: { primary: true } },
  { id: 'method', header: createSimpleHeader('Método'), enableSorting: false },
  { id: 'delivery', header: createSimpleHeader('Entrega y guía'), enableSorting: false },
  { id: 'lastEvent', header: createSimpleHeader('Último evento'), enableSorting: false },
  { id: 'orderStatus', header: createSimpleHeader('Estado'), enableSorting: false, size: 176 },
  {
    id: 'debtCents',
    accessorFn: (row) => openDebt(row),
    header: 'Saldo',
    enableSorting: true,
    meta: { class: { th: 'text-right', td: 'text-right' } },
  },
  {
    id: 'actions',
    header: 'Acciones',
    enableHiding: false,
    enableSorting: false,
    meta: { class: { th: 'w-16', td: 'w-16 text-right' } },
  },
]
const columns = baseColumns.map((column) => {
  const mobile = MOBILE[column.id ?? '']
  return mobile ? { ...column, meta: { ...column.meta, mobile } } : column
})
const columnIds = columns.map((column) => column.id ?? '')

// ─── Views, sort, states ──────────────────────────────────────────────────────

const ordersViews = useOrdersViews({
  columnIds,
  layout: { order: columnOrder, pinning: columnPinning, sizing: columnSizing, visibility: columnVisibility, density },
  sorting,
  view,
  defaultVisibility: ORDERS_DEFAULT_VISIBILITY,
})
const VIEWS_PANEL_ID = 'orders-views-panel'
const VIEWS_TAB_PREFIX = 'orders-views'

watch(view, () => {
  pagination.value = { ...pagination.value, pageIndex: 0 }
})
watch(
  () => filtersCtl.serializedState.value,
  () => {
    pagination.value = { ...pagination.value, pageIndex: 0 }
  },
)

const SORT_OPTIONS = [
  { label: 'Más recientes', value: 'confirmedAt:desc' },
  { label: 'Más antiguos', value: 'confirmedAt:asc' },
  { label: 'Mayor saldo primero', value: 'debtCents:desc' },
]
const sortSelectId = useId()
const sortValue = computed({
  get: () => {
    const first = sorting.value[0]
    if (!first) return 'confirmedAt:desc'
    const value = `${first.id}:${first.desc ? 'desc' : 'asc'}`
    return SORT_OPTIONS.some((option) => option.value === value) ? value : undefined
  },
  set: (value: string | undefined) => {
    if (!value) return
    const [id, order] = value.split(':')
    sorting.value = [{ id: id ?? 'confirmedAt', desc: order === 'desc' }]
  },
})

const hasActiveFilters = computed(
  () => globalFilter.value.trim() !== '' || filtersCtl.activeCount.value > 0 || view.value !== 'todos',
)
const activeFilterCount = computed(() => filtersCtl.activeCount.value + (view.value !== 'todos' ? 1 : 0))
const emptyState = computed(() => ({
  title: 'Aún no hay pedidos',
  description: 'Los pedidos se crean desde la venta con «Pasar a pedido».',
  actionLabel: canCreateSale.value ? 'Ir a Venta' : undefined,
  actionIcon: canCreateSale.value ? 'i-lucide-arrow-right' : undefined,
}))

function clearFilters() {
  filtersCtl.clearAll()
  globalFilter.value = ''
  if (view.value !== 'todos' && !ordersViews.select(ORDERS_VIEWS[0]!.id)) view.value = 'todos'
}

function goToNewSale() {
  void router.push('/pos/ventas/nueva')
}

function openOrder(row: OrderListRow) {
  void router.push(`/pos/ventas/${row.id}`)
}

// ─── Row actions ──────────────────────────────────────────────────────────────

const handoverRow = ref<OrderListRow | null>(null)
const handoverOpen = ref(false)
const collectRow = ref<OrderListRow | null>(null)
const collectOpen = ref(false)
const labelRow = ref<OrderListRow | null>(null)
const labelAction = ref<OrderRowLabelAction>('buy_label')
const labelOpen = ref(false)

const toast = useToast()
const documents = useShipmentDocuments()

async function reprint(row: OrderListRow) {
  const shipmentId = row.order?.shipment?.id
  if (!shipmentId) return
  const outcome = await documents.downloadLabel(shipmentId)
  if (!outcome.ok && outcome.code !== 'PENDING') toast.add({ title: 'No se pudo descargar la guía', description: outcome.message, color: 'error' })
}

function onRowAction(key: string, row: OrderListRow) {
  if (key === 'handover') {
    handoverRow.value = row
    handoverOpen.value = true
  } else if (key === 'collect_balance') {
    void openCollect(row)
  } else if (key === 'buy_label' || key === 'reconcile' || key === 'cancel_label' || key === 'request_pickup') {
    labelRow.value = row
    labelAction.value = key
    labelOpen.value = true
  } else if (key === 'reprint_label') {
    void reprint(row)
  } else if (key === 'refresh_tracking') {
    void refreshTracking(row)
  }
}

async function refreshTracking(row: OrderListRow) {
  const shipmentId = row.order?.shipment?.id
  if (!shipmentId) return
  const outcome = await tracking.refresh(shipmentId, row.id)
  if (outcome.kind === 'refreshed') toast.add({ title: 'Rastreo actualizado', color: 'success' })
  else if (outcome.kind === 'too_soon') toast.add({ title: outcome.message, description: tracking.cooldownText(shipmentId) ?? undefined, color: 'warning' })
  else if (outcome.kind === 'error') toast.add({ title: 'No se pudo actualizar el rastreo', description: outcome.message, color: 'error' })
}

function collectFromLabel() {
  const row = labelRow.value
  if (!row) return
  void openCollect(row)
}

// Handoff 76 §9.7: GET /sales rows never carry `linkedStoreCredit` (and their balance may be stale). Only
// when the business switch «Saldo a favor compartido» is ON (§9.4) does «Cobrar saldo» read the customer
// first (the same block as the customer page and the sale detail) and open the sheet once that settles; a
// failed read falls back to what the row has. OFF, unknown (not read yet), or a failed/forbidden settings
// read: the sheet opens at once with the row's data, exactly as on main.
// The switch is read once per session and branch (shared cache with the settings page, which refreshes it
// on save), when the list mounts, never per click.
const queryClient = useQueryClient()
const settingsKey = computed(() => linkedMoneySettingsQueryKeys.detail(authStore.currentTenantId ?? ''))
const canReadSettings = computed(() => !!authStore.currentTenantId && authStore.userCan('read', 'Customer'))
if (canReadSettings.value) {
  void queryClient
    .prefetchQuery({ queryKey: settingsKey.value, queryFn: () => linkedMoneySettingsApi.get(), staleTime: Infinity, gcTime: Infinity, retry: false })
    .catch(() => undefined)
}
function sharedStoreCreditOn(): boolean {
  if (!canReadSettings.value) return false
  return queryClient.getQueryData<LinkedMoneySettings>(settingsKey.value)?.sharedStoreCredit === true
}

const collectBalanceCents = ref(0)
const collectLinked = ref<LinkedStoreCredit | null>(null)
let collectTicket = 0

async function openCollect(row: OrderListRow) {
  const ticket = ++collectTicket
  let customer: { storeCreditBalanceCents?: unknown; linkedStoreCredit?: unknown } | null = row.customer
  if (row.customer?.id && sharedStoreCreditOn()) {
    try {
      customer = await customerApi.getById(row.customer.id)
    } catch {
      // Keep the row's customer.
    }
  }
  if (ticket !== collectTicket) return
  collectBalanceCents.value = storeCreditBalanceOf(customer)
  collectLinked.value = mapLinkedStoreCredit(customer?.linkedStoreCredit) ?? null
  collectRow.value = row
  collectOpen.value = true
}

const handoverTitle = computed(() => {
  const row = handoverRow.value
  // Live audit L7: the full folio, as the sale detail names it.
  return row ? `Venta ${row.folio ?? 'sin folio'} · ${customerName(row)}` : undefined
})
</script>

<template>
  <div class="hf-theme hf-ui orders-list flex w-full min-w-0 flex-col gap-6 md:px-10">
    <template v-if="canRead">
      <div class="hf-page-header">
        <h1 class="hf-page-title">Pedidos</h1>
        <p class="orders-list__lede">Ventas que se entregan después: por paquetería, reparto propio o para recoger en tienda.</p>
      </div>

      <UCard :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm">
        <DataTableViews
          :views="ordersViews"
          :controls="VIEWS_PANEL_ID"
          :tab-id-prefix="VIEWS_TAB_PREFIX"
          :portal-class="PORTAL"
        />
        <div
          :id="VIEWS_PANEL_ID"
          role="tabpanel"
          :aria-labelledby="`${VIEWS_TAB_PREFIX}-tab-${ordersViews.activeId.value}`"
          class="hf-table-content w-full min-w-0 space-y-4 px-3 py-3 sm:px-4 sm:py-4"
        >
          <AppDataTable
            v-model:sorting="sorting"
            v-model:pagination="pagination"
            v-model:global-filter="globalFilter"
            v-model:column-pinning="columnPinning"
            v-model:column-visibility="columnVisibility"
            v-model:column-order="columnOrder"
            v-model:column-sizing="columnSizing"
            v-model:density="density"
            v-model:row-selection="rowSelection"
            :columns="columns"
            :data="data"
            :loading="isLoading"
            :fetching="isFetching"
            :error="isError"
            error-message="No se pudieron cargar los pedidos"
            :page-count="pageCount"
            :total-count="totalCount"
            :showing-from="showingFrom"
            :showing-to="showingTo"
            :page-size-options="pageSizeOptions"
            :enable-row-selection="false"
            :row-open="openOrder"
            :filtered="hasActiveFilters"
            no-match-title="Ningún pedido con estos filtros"
            :empty-state="emptyState"
            :active-filter-count="activeFilterCount"
            enable-column-visibility
            search-placeholder="Buscar por cliente o folio"
            empty="No hay pedidos todavía"
            display-mode="auto"
            mobile-render="rows"
            :sort-options="SORT_OPTIONS"
            :item-label="{ one: 'pedido', other: 'pedidos' }"
            class="hf-data-table"
            :portal-class="PORTAL"
            :pagination-portal-class="PORTAL"
            @empty-action="goToNewSale"
            @refresh="refresh"
            @clear-filters="clearFilters"
            @reset-columns="resetLayout"
          >
            <template #filters>
              <div class="flex w-full flex-wrap items-center gap-x-4 gap-y-3 md:flex-nowrap">
                <div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                  <DataTableFilters
                    v-model:state="filtersState"
                    :schema="filtersSchema"
                    :errors="filterErrors"
                    :embedded="isMobile"
                    :portal-class="PORTAL"
                  />
                </div>
                <div v-if="!isMobile" class="hidden h-5 w-px shrink-0 bg-default md:block" aria-hidden="true" />
                <div v-if="!isMobile" class="flex shrink-0 items-center gap-2">
                  <label :for="sortSelectId" class="orders-list__sort-label">Ordenar:</label>
                  <USelect
                    :id="sortSelectId"
                    v-model="sortValue"
                    :items="SORT_OPTIONS"
                    placeholder="Orden personalizado"
                    aria-label="Ordenar pedidos"
                    class="w-52"
                    :ui="{ content: PORTAL }"
                  />
                </div>
              </div>
            </template>

            <template #customer-cell="{ row }">
              <button
                type="button"
                class="hf-row-primary orders-list__link"
                :data-testid="`order-link-${row.original.id}`"
                @click.stop="openOrder(row.original)"
              >
                {{ customerName(row.original) }}
              </button>
              <span class="orders-list__sub">{{ folioText(row.original) }} · {{ whenText(row.original) }}</span>
            </template>

            <template #method-cell="{ row }">
              <span class="orders-list__method">
                <UIcon :name="orderMethodIcon(methodOf(row.original))" class="size-4 shrink-0 text-(--hf-muted)" aria-hidden="true" />
                {{ orderMethodLabel(methodOf(row.original)) }}
              </span>
            </template>

            <template #delivery-cell="{ row }">
              <span v-if="deliveryText(row.original)" class="orders-list__delivery">{{ deliveryText(row.original) }}</span>
              <span v-else-if="guideText(row.original)" class="orders-list__guide">
                <span class="orders-list__guide-carrier">{{ guideText(row.original)!.carrier }}</span>
                <span class="orders-list__sub hf-figure">{{ guideText(row.original)!.detail }}</span>
              </span>
              <span v-else class="text-(--hf-muted)">—</span>
            </template>

            <template #lastEvent-cell="{ row }">
              <span
                v-if="lastEventText(row.original)"
                class="orders-list__event"
                :data-alert="String(lastEventText(row.original)!.alert)"
                data-testid="order-last-event"
              >
                <span class="orders-list__event-title">{{ lastEventText(row.original)!.title }}</span>
                <span v-if="lastEventText(row.original)!.detail" class="orders-list__sub orders-list__event-detail">{{ lastEventText(row.original)!.detail }}</span>
                <span v-if="lastEventText(row.original)!.when" class="orders-list__sub">{{ lastEventText(row.original)!.when }}</span>
              </span>
              <span v-else class="text-(--hf-muted)">—</span>
            </template>

            <template #orderStatus-cell="{ row }">
              <span class="inline-flex flex-wrap items-center gap-1">
                <StatusBadge v-bind="statusOf(row.original)" aria-prefix="Pedido:" data-testid="order-status" />
                <!-- Handoff 70 §8.3: units of this order were sold with a manager PIN. -->
                <StatusBadge
                  v-if="row.original.hasStockShortage"
                  label="Falta stock"
                  tone="warning"
                  icon="i-lucide-package-x"
                  aria-prefix="Inventario:"
                  data-testid="order-stock-shortage"
                />
              </span>
            </template>

            <template #debtCents-cell="{ row }">
              <span
                class="hf-figure block text-right"
                :class="openDebt(row.original) > 0 ? 'orders-list__debt' : 'text-(--hf-muted)'"
              >{{ formatCentsMXN(openDebt(row.original)) }}</span>
            </template>

            <template #actions-header><span class="sr-only">Acciones</span></template>
            <template #actions-cell="{ row }">
              <RowActionsMenu
                :actions="actionsOf(row.original)"
                :row-label="`el pedido de ${customerName(row.original)}`"
                :portal-class="PORTAL"
                @select="onRowAction($event, row.original)"
              />
            </template>
          </AppDataTable>
        </div>
      </UCard>

      <OrderHandoverDialog
        v-if="handoverRow"
        :key="handoverRow.id"
        v-model:open="handoverOpen"
        :sale-id="handoverRow.id"
        :open-debt-cents="openDebt(handoverRow)"
        :title="handoverTitle"
        :portal-class="`${PORTAL} hf-form-overlay`"
      />
      <OrderRowLabelHost
        v-if="labelRow"
        :key="`${labelRow.id}-${labelAction}`"
        v-model:open="labelOpen"
        :sale-id="labelRow.id"
        :action="labelAction"
        :portal-class="`${PORTAL} hf-form-overlay`"
        @collect-balance="collectFromLabel"
      />
      <!-- DebtPaymentModal binds its sale once, so it remounts per order. -->
      <DebtPaymentModal
        v-if="collectRow"
        :key="collectRow.id"
        v-model:open="collectOpen"
        :sale-id="collectRow.id"
        :debt-cents="openDebt(collectRow)"
        :store-credit-balance-cents="collectBalanceCents"
        :linked-store-credit="collectLinked"
        :portal-class="`${PORTAL} hf-form-overlay`"
        @success="collectOpen = false"
      />
    </template>

    <EmptyState
      v-else
      kind="forbidden"
      title="No tienes acceso a Pedidos"
      description="Pide a un gerente el permiso de ver pedidos."
    />
  </div>
</template>

<style scoped>
.orders-list__lede { margin-top: 4px; color: var(--hf-muted); font-size: 14px; }
.orders-list__link { display: block; max-width: 16rem; overflow: hidden; padding: 0; border: 0; background: none; text-align: left; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.orders-list__link:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 4px; }
.orders-list__sub { display: block; color: var(--hf-muted); font-size: 12px; white-space: nowrap; }
.orders-list__method { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; white-space: nowrap; }
.orders-list__delivery { font-size: 13px; white-space: normal; }
.orders-list__guide { display: block; min-width: 0; }
.orders-list__guide-carrier { display: block; font-size: 13px; font-weight: 600; color: var(--hf-heading); }
.orders-list__event { display: block; font-size: 13px; white-space: normal; }
.orders-list__event-title { display: block; font-weight: 500; color: var(--hf-ink); }
.orders-list__event[data-alert='true'] .orders-list__event-title { color: var(--hf-danger); font-weight: 600; }
.orders-list__event-detail { white-space: normal; }
.orders-list__debt { color: var(--hf-warning); font-weight: 600; }
.orders-list__sort-label { color: var(--hf-muted); font-size: 13px; font-weight: 500; white-space: nowrap; }
:deep(td[data-slot='td']) { height: 64px; padding-block: 10px; vertical-align: middle; }
</style>
