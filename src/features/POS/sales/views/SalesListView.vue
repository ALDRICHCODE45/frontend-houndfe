<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useRouter } from 'vue-router'
import { AppDataTable, DataTableViews } from '@/core/shared/components/DataTable'
import { DataTableFilters, useDataTableFilters, useFiltersUrlAdapter } from '@/core/shared/data-table-filters'
import SortableHeader from '@/core/shared/components/DataTable/SortableHeader.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import SaleAddressSourceNotice from '@/core/shared/components/SaleAddressSourceNotice.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useConfirmedSales } from '../composables/useConfirmedSales'
import { useSalesColumns } from '../composables/useSalesColumns'
import {
  SALES_STATUS_FILTERS,
  SALES_VIEWS,
  salesStatusCount,
  useSalesViews,
  type SalesListStatus,
} from '../composables/useSalesViews'
import PaymentMethodPills from '../components/PaymentMethodPills.vue'
import { createSalesFiltersSchema } from '../config/salesFiltersSchema'
import { formatSaleDueDate } from '../utils/saleDate.utils'
import { formatCentsMXN } from '../utils/currency.utils'
import { isCanceledSale, isMovedSale, saleDeliveryBadge, saleOpenDebtCents, salePaymentBadge } from '../utils/saleStatus.utils'
import { saleHoldLine } from '../utils/saleHold.utils'
import { SALE_HOLD_EXPIRED_ICON, saleRowCancelNote } from '../utils/saleCancellation.utils'
import type { ConfirmedSaleRow } from '../interfaces/sale.types'
import type { TableColumnTotal, TableMobileField } from '@/core/shared/types/table.types'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import { usersApi } from '@/features/POS/users/api/user.api'
import { customerQueryKeys, usersQueryKeys } from '@/core/shared/constants/query-keys'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import '../styles/sales-list-visual.css'

const router = useRouter()
const authStore = useAuthStore()
const canReadSales = computed(() => authStore.userCan('read', 'Sale'))
const canCreateSale = computed(() => authStore.userCan('create', 'Sale'))
const tenantId = computed(() => authStore.currentTenantId || 'default')

// Mobile detection — below md, DataTableFilters runs embedded inside the
// wrapper's bottom-sheet (single "Filtros" tap → one sheet). At md+ it runs
// standalone so its own "Filtros" trigger + lateral slideover return to the
// desktop toolbar (the embedded card sections must NEVER leak into desktop).
const breakpoints = useBreakpoints(breakpointsTailwind)
const isMobile = breakpoints.smaller('md')

const customersQuery = useQuery({
  queryKey: computed(() => customerQueryKeys.paginated(tenantId.value)),
  queryFn: () => customerApi.getPaginated({ pageIndex: 0, pageSize: 100, sorting: [], globalFilter: '' }),
  staleTime: 30_000,
})

const cashiersQuery = useQuery({
  queryKey: usersQueryKeys.assignable(),
  queryFn: () => usersApi.listAssignable(),
  staleTime: 30_000,
})

const customerOptions = computed(() =>
  (customersQuery.data.value?.data ?? []).map((customer) => ({
    value: customer.id,
    label: `${customer.firstName} ${customer.lastName ?? ''}`.trim(),
  })),
)

const cashierOptions = computed(() =>
  (cashiersQuery.data.value ?? []).map((user) => ({
    value: user.id,
    label: user.name,
  })),
)

const salesFiltersSchema = computed(() => createSalesFiltersSchema({
  customerOptions: customerOptions.value,
  cashierOptions: cashierOptions.value,
  customerLoading: customersQuery.isLoading.value,
  cashierLoading: cashiersQuery.isLoading.value,
}))

const filtersAdapter = useFiltersUrlAdapter(salesFiltersSchema)
const filtersCtl = useDataTableFilters(salesFiltersSchema, filtersAdapter)
const filtersState = computed({
  get: () => filtersCtl.state.value,
  set: (next) => { filtersCtl.state.value = next },
})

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
  counts,
  filterTotals,
  setTabFilter,
  filterErrors,
} = useConfirmedSales(filtersCtl.backendParams)

const { columns: saleColumns } = useSalesColumns()

// Totals row (premium tables S5): the count of sales, and Total and Deuda in cents exactly as their
// cells show them (a canceled sale's Deuda reads «—», so it adds nothing).
const SALE_TOTALS: Record<string, TableColumnTotal<ConfirmedSaleRow>> = {
  venta: { kind: 'count', label: (n) => `${n} ${n === 1 ? 'venta' : 'ventas'}` },
  totalCents: { kind: 'sum', value: (sale) => sale.totalCents, format: formatCentsMXN },
  debtCents: { kind: 'sum', value: saleOpenDebtCents, format: formatCentsMXN },
}
// Phones (mobile-tables S4, B · Tarjetas ricas): the folio as the name, then Total · Pagado · Saldo
// together in the card's grid. Customer, date and badges come from the zone slots below.
const SALE_MOBILE: Record<string, TableMobileField<ConfirmedSaleRow>[]> = {
  venta: [{ role: 'primary', value: (sale) => folioDisplay(sale.folio) }],
  totalCents: [
    { role: 'stat', label: 'Total', value: (sale) => formatCentsMXN(sale.totalCents) },
    {
      role: 'stat',
      label: 'Pagado',
      value: (sale) => (isCanceledSale(sale) ? '—' : formatCentsMXN(Math.max(0, sale.totalCents - sale.debtCents))),
      tone: (sale) => (isCanceledSale(sale) ? 'muted' : undefined),
    },
  ],
  debtCents: [
    {
      role: 'stat',
      label: 'Saldo',
      value: (sale) => (isCanceledSale(sale) ? '—' : formatCentsMXN(saleOpenDebtCents(sale))),
      tone: (sale) => (saleOpenDebtCents(sale) > 0 ? 'warning' : 'muted'),
      note: (sale) => (saleOpenDebtCents(sale) > 0 && sale.dueDate ? `Vence ${formatSaleDueDate(sale.dueDate)}` : null),
    },
  ],
}
const columns = saleColumns.map((column) => {
  const id = column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')
  const total = SALE_TOTALS[id]
  const mobile = SALE_MOBILE[id]
  return total || mobile
    ? { ...column, meta: { ...column.meta, ...(total ? { total } : {}), ...(mobile ? { mobile } : {}) } }
    : column
})

// Error title of the sales table: a human sentence, never the server message.
const salesErrorMessage = 'No se pudieron cargar las ventas'

// sdd customer-sales-history S1: folio/confirmedAt/paymentStatus may be null
// per handoff §2.5. Helpers keep the template expressions clean.
// VENTAS-08 / S3: the full folio (A-202612-000001) — the short «#1» repeats every month.
function folioDisplay(folio: string | null) {
  return folio ?? 'Sin folio'
}
function customerDisplay(sale: ConfirmedSaleRow) {
  return sale.customer?.name ?? 'Público en general'
}
const saleWhen = (sale: ConfirmedSaleRow) =>
  sale.confirmedAt == null ? 'Fecha no disponible' : formatShortDateTime(sale.confirmedAt)

// BE handoff 24 §1: «Apartado · pagar en tienda · vence …» while the hold is live, else nothing.
const holdLine = (sale: ConfirmedSaleRow) => saleHoldLine(sale)

// hold-expire-now S3: a «Plazo vencido» tag next to «Cancelada» when the hold deadline cancelled the sale.
const cancelNote = (sale: ConfirmedSaleRow) => saleRowCancelNote(sale)

// «Canal»: the row's `channel` (GET /sales rows carry it, BE handoff 24 §1). Older payloads without
// it: a pay-in-store hold only exists on bot (ONLINE) sales; otherwise «—» rather than a guess.
const CHANNEL_LABELS = { POS: 'Punto de venta', ONLINE: 'En línea' } as const
function channelLabel(sale: ConfirmedSaleRow): string {
  if (sale.channel) return CHANNEL_LABELS[sale.channel]
  return sale.hold ? CHANNEL_LABELS.ONLINE : '—'
}

// Predefined orderings (backend-safe) over the same `sorting` the headers and the views write.
const SORT_OPTIONS = [
  { label: 'Más recientes', value: 'confirmedAt:desc' },
  { label: 'Más antiguas', value: 'confirmedAt:asc' },
  { label: 'Total mayor a menor', value: 'totalCents:desc' },
  { label: 'Total menor a mayor', value: 'totalCents:asc' },
  { label: 'Mayor deuda primero', value: 'debtCents:desc' },
  { label: 'Creación reciente', value: 'createdAt:desc' },
]
// The backend orders by confirmedAt desc when no sortBy is sent (after «Restablecer» or a view
// without sorting), so the select says so instead of going blank.
const DEFAULT_SORT_VALUE = 'confirmedAt:desc'
// A header sort the select has no option for (folio, debt ascending…) shows this placeholder.
const CUSTOM_SORT_PLACEHOLDER = 'Orden personalizado'
const sortSelectId = useId()
const sortValue = computed({
  get: () => {
    const first = sorting.value[0]
    if (!first) return DEFAULT_SORT_VALUE
    const value = `${first.id}:${first.desc ? 'desc' : 'asc'}`
    return SORT_OPTIONS.some((option) => option.value === value) ? value : undefined
  },
  set: (value: string | undefined) => {
    if (!value) return
    const [id, order] = value.split(':')
    sorting.value = [{ id: id ?? 'confirmedAt', desc: order === 'desc' }]
  },
})

function goToNewSale() {
  void router.push('/pos/ventas/nueva')
}

function goToSaleDetail(id: string) {
  void router.push(`/pos/ventas/${id}`)
}

// The whole row (or phone card) opens the sale through AppDataTable's `row-open`. The folio button
// is the tab stop, so neither is focusable itself.
function openSale(sale: ConfirmedSaleRow) {
  goToSaleDetail(sale.id)
}

// No ⋮ menu: its only item would be "Ver venta", which the row click already does.

// ODD move-sale T4 (doc 79 §7.2): a MOVED row reads like a CANCELED one (its own neutral status, no
// delivery, debt or stock marker).
const isClosedRow = (sale: ConfirmedSaleRow) => isCanceledSale(sale) || isMovedSale(sale)
function statusTestId(sale: ConfirmedSaleRow): string {
  if (isCanceledSale(sale)) return 'sale-canceled-status'
  return isMovedSale(sale) ? 'sale-moved-status' : 'sale-payment-status'
}

// Saved views (premium tables S6): «Todas», «Cobranza», «Entregas» and the user's own. Each carries
// the status filter the old status tabs set, so the list has one row of tabs. The status lives here
// so the list can tell "no sales yet" from "no sales for this view" and offer one way back.
const status = ref<SalesListStatus>('all')
watch(status, (next) => setTabFilter(SALES_STATUS_FILTERS[next]))

const salesViews = useSalesViews({
  columnIds: columns.map((column) => column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')),
  layout: { order: columnOrder, pinning: columnPinning, sizing: columnSizing, visibility: columnVisibility, density },
  sorting,
  status,
})
const VIEWS_PANEL_ID = 'sales-views-panel'
const VIEWS_TAB_PREFIX = 'sales-views'

const hasSearch = computed(() => globalFilter.value.trim() !== '')
const hasActiveFilters = computed(
  () => hasSearch.value || filtersCtl.activeCount.value > 0 || status.value !== 'all',
)
// Counts describe the tenant's sales: with none yet, while loading, or after a failed load there is nothing to count.
const showTabCounts = computed(
  () => !isLoading.value && !isError.value && (totalCount.value > 0 || hasActiveFilters.value),
)
const activeFilterCount = computed(
  () => filtersCtl.activeCount.value + (status.value !== 'all' ? 1 : 0),
)
// Each view's tab shows the count of its status filter, like the old status tabs.
const viewCounts = computed(() => {
  if (!showTabCounts.value) return undefined
  return Object.fromEntries(
    salesViews.views.value.map((view) => [view.id, salesStatusCount(view.query?.status ?? 'all', counts.value)]),
  )
})
// With a search term the table names it (`Ningún resultado para «…»`); this covers filters only.
const noMatchTitle = 'Ninguna venta con estos filtros'
const emptyState = computed(() => ({
  title: 'Aún no hay ventas',
  description: 'Las ventas confirmadas aparecen aquí.',
  actionLabel: canCreateSale.value ? 'Nueva venta' : undefined,
  actionIcon: canCreateSale.value ? 'i-lucide-plus' : undefined,
}))

function clearFilters() {
  filtersCtl.clearAll()
  globalFilter.value = ''
  // A view's status filter is cleared by going back to «Todas».
  if (status.value !== 'all' && !salesViews.select(SALES_VIEWS[0]!.id)) status.value = 'all'
}

watch(() => filtersCtl.serializedState.value, () => {
  pagination.value = { ...pagination.value, pageIndex: 0 }
})

// Handoff 70 §8.3: the sale lost reserved units to a manager-approved sale. Warning, never red.
const STOCK_SHORTAGE_BADGE = {
  label: 'Falta stock',
  tone: 'warning',
  icon: 'i-lucide-package-x',
  ariaPrefix: 'Inventario:',
} as const
</script>

<template>
  <div class="hf-theme hf-ui sales-list-visual flex w-full min-w-0 flex-col gap-6 md:px-10">
    <template v-if="canReadSales">
      <div class="hf-page-header">
        <h1 class="hf-page-title">Ventas</h1>
      </div>
    </template>

    <UCard
      v-if="canReadSales"
      :ui="{ body: 'p-0 sm:p-0' }"
      class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
    >
      <DataTableViews
        :views="salesViews"
        :counts="viewCounts"
        :controls="VIEWS_PANEL_ID"
        :tab-id-prefix="VIEWS_TAB_PREFIX"
        portal-class="hf-theme hf-ui sales-list-portal"
      />
      <div
        :id="VIEWS_PANEL_ID"
        role="tabpanel"
        :aria-labelledby="`${VIEWS_TAB_PREFIX}-tab-${salesViews.activeId.value}`"
        class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4 space-y-4"
      >
        <!-- No persist-layout: the views bar reports the layout state («Cambios sin guardar»), so the
             «Guardado en tu vista» pill would contradict it. The layout is still persisted. -->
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
          :error-message="salesErrorMessage"
          :page-count="pageCount"
          :total-count="totalCount"
          :totals="filterTotals"
          :showing-from="showingFrom"
          :showing-to="showingTo"
          :page-size-options="pageSizeOptions"
          :enable-row-selection="false"
          :show-add-button="canCreateSale"
          :row-open="openSale"
          :filtered="hasActiveFilters"
          :no-match-title="noMatchTitle"
          :empty-state="emptyState"
          :active-filter-count="activeFilterCount"
          add-button-text="Nueva venta"
          add-button-test-id="toolbar-add-button"
          enable-column-visibility
          search-placeholder="Buscar por folio, cliente, cajero o vendedor"
          empty="No hay ventas todavía"
          display-mode="auto"
          mobile-render="cards"
          :sort-options="SORT_OPTIONS"
          :item-label="{ one: 'venta', other: 'ventas' }"
          class="hf-data-table"
          portal-class="hf-theme hf-ui sales-list-portal"
          pagination-portal-class="hf-theme hf-ui sales-list-portal"
          @add="goToNewSale"
          @empty-action="goToNewSale"
          @refresh="refresh"
          @clear-filters="clearFilters"
          @reset-columns="resetLayout"
        >
          <template #filters>
            <!-- Two regions (filter · sort) separated by a vertical divider so
                 the toolbar reads as one composed row instead of a flat pile.
                 The status segment moved to the saved views above the toolbar.
                 The divider only renders at md+ — mobile wraps and keeps its
                 own bottom-sheet layout, where it would be noise. -->
            <div class="flex w-full flex-wrap items-center gap-x-4 gap-y-3 md:flex-nowrap">
              <!-- Region 1 — filter (DataTableFilters renders its own chips +
                "Limpiar todo" when not embedded, which covers the previous
                duplicate "extended-filters-indicator" entirely). -->
              <div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                <DataTableFilters
                  v-model:state="filtersState"
                  :schema="salesFiltersSchema"
                  :errors="filterErrors"
                  :embedded="isMobile"
                  portal-class="hf-theme hf-ui sales-list-portal"
                />
              </div>

              <div v-if="!isMobile" class="hidden h-5 w-px shrink-0 bg-default md:block" aria-hidden="true" />

              <!-- Region 2 — sort (predefined orderings, backend-safe), with a visible «Ordenar:».
                   Phones sort from the result line's short «Ordenar» menu, never inside the sheet. -->
              <div v-if="!isMobile" class="flex shrink-0 items-center gap-2">
                <label :for="sortSelectId" class="sales-sort-label" data-testid="sales-sort-label">Ordenar:</label>
                <USelect
                  :id="sortSelectId"
                  v-model="sortValue"
                  :items="SORT_OPTIONS"
                  :placeholder="CUSTOM_SORT_PLACEHOLDER"
                  aria-label="Ordenar ventas"
                  class="w-52"
                  data-testid="sales-sort-select"
                  :ui="{ content: 'hf-theme hf-ui sales-list-portal' }"
                />
              </div>
            </div>
          </template>

          <!-- Sortable headers — only the columns the backend accepts as
               sortBy (confirmedAt / totalCents / createdAt) get a live sort
               control; the USelect shortcut above writes into the same
               `sorting` ref. Columns the backend cannot order by render the
               plain default header so no click can fire an invalid sortBy. -->
          <template #confirmedAt-header="{ column }">
            <SortableHeader :column="column" label="Fecha" />
          </template>
          <template #totalCents-header="{ column }">
            <SortableHeader :column="column" label="Total" />
          </template>

          <template #venta-cell="{ row }">
            <button
              type="button"
              class="hf-row-primary sale-row-link"
              :data-testid="`sale-link-${row.original.id}`"
              @click="openSale(row.original)"
            >
              {{ folioDisplay(row.original.folio) }}
            </button>
          </template>

          <template #customer-cell="{ row }">
            <span class="sale-customer" data-testid="sale-customer">{{ customerDisplay(row.original) }}</span>
            <SaleAddressSourceNotice compact :address="row.original.shippingAddress" />
            <span
              v-if="holdLine(row.original)"
              class="sale-hold-line"
              data-testid="sale-hold-line"
              :title="holdLine(row.original)!"
            >{{ holdLine(row.original) }}</span>
          </template>

          <template #confirmedAt-cell="{ row }">
            <span class="sale-when">{{ saleWhen(row.original) }}</span>
          </template>

          <template #paymentStatus-cell="{ row }">
            <div class="sale-pay-cell">
              <StatusBadge
                :data-testid="statusTestId(row.original)"
                v-bind="salePaymentBadge(row.original)"
              />
              <StatusBadge
                v-if="cancelNote(row.original)"
                class="sale-cancel-note"
                data-testid="sale-cancel-reason"
                tone="warning"
                urgent
                :icon="SALE_HOLD_EXPIRED_ICON"
                :label="cancelNote(row.original)!.label"
                :aria-label="cancelNote(row.original)!.title"
                :title="cancelNote(row.original)!.title"
              />
            </div>
          </template>

          <template #paymentMethods-cell="{ row }">
            <PaymentMethodPills
              :methods="row.original.paymentMethods"
              portal-class="hf-theme hf-ui sales-list-portal"
            />
          </template>

          <template #totalCents-cell="{ row }">
            <span class="hf-figure sale-total block text-right">{{ formatCentsMXN(row.original.totalCents) }}</span>
          </template>

          <template #debtCents-cell="{ row }">
            <span
              v-if="saleOpenDebtCents(row.original) > 0"
              class="hf-figure sale-debt block text-right"
              data-testid="sale-debt"
            >{{ formatCentsMXN(row.original.debtCents) }}</span>
            <span v-else class="hf-figure block text-right">—</span>
          </template>

          <template #dueDate-cell="{ row }">
            <span class="sale-when">{{ row.original.dueDate ? formatSaleDueDate(row.original.dueDate) : '—' }}</span>
          </template>

          <template #deliveryStatus-cell="{ row }">
            <span class="inline-flex flex-wrap items-center gap-1">
              <StatusBadge
                v-if="saleDeliveryBadge(row.original)"
                data-testid="sale-delivery-status"
                v-bind="saleDeliveryBadge(row.original)!"
              />
              <!-- An empty slot lets the table render the raw accessor value («PENDING»). -->
              <span v-else data-testid="sale-delivery-none" class="text-muted">—</span>
              <StatusBadge
                v-if="row.original.hasStockShortage && !isClosedRow(row.original)"
                v-bind="STOCK_SHORTAGE_BADGE"
                data-testid="sale-stock-shortage"
              />
            </span>
          </template>

          <template #cashier-cell="{ row }">
            {{ row.original.cashier.name }}
          </template>

          <template #seller-cell="{ row }">
            {{ row.original.seller?.name ?? '' }}
          </template>

          <template #channel-cell="{ row }">
            <span data-testid="sale-channel">{{ channelLabel(row.original) }}</span>
          </template>
          <template #invoice-cell></template>

          <!-- Phone card (B): the shared card draws the folio and the Total · Pagado · Saldo grid
               from meta.mobile; these zones add the customer and date, and the status badges. -->
          <template #mobile-secondary="{ row }">
            <span class="sale-card-customer" data-testid="sale-customer">{{ customerDisplay(row) }}</span>
            <span aria-hidden="true">·</span>
            <span class="sale-when">{{ saleWhen(row) }}</span>
            <SaleAddressSourceNotice compact class="sale-card-notice" :address="row.shippingAddress" />
            <span v-if="holdLine(row)" class="sale-hold-line sale-card-hold" data-testid="sale-hold-line">{{ holdLine(row) }}</span>
          </template>

          <template #mobile-status="{ row }">
            <StatusBadge
              :data-testid="statusTestId(row)"
              v-bind="salePaymentBadge(row)"
            />
            <StatusBadge
              v-if="cancelNote(row)"
              data-testid="sale-cancel-reason"
              tone="warning"
              urgent
              :icon="SALE_HOLD_EXPIRED_ICON"
              :label="cancelNote(row)!.label"
              :aria-label="cancelNote(row)!.title"
              :title="cancelNote(row)!.title"
            />
            <StatusBadge
              v-if="saleDeliveryBadge(row)"
              data-testid="sale-delivery-status"
              v-bind="saleDeliveryBadge(row)!"
            />
            <StatusBadge
              v-if="row.hasStockShortage && !isClosedRow(row)"
              v-bind="STOCK_SHORTAGE_BADGE"
              data-testid="sale-stock-shortage"
            />
            <PaymentMethodPills
              v-if="row.paymentMethods.length > 0"
              :methods="row.paymentMethods"
              compact
              portal-class="hf-theme hf-ui sales-list-portal"
            />
          </template>
        </AppDataTable>
      </div>
    </UCard>

    <EmptyState
      v-else
      kind="forbidden"
      title="Tu rol no puede ver las ventas"
      description="Pide acceso a quien administra tu cuenta."
    />
  </div>
</template>

<style scoped>
.sale-customer { display: block; max-width: 16rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sale-row-link { padding: 0; border: 0; background: none; text-align: left; font-size: 14px; cursor: pointer; }
.sale-row-link:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 4px; }
.sale-when { color: var(--hf-muted); white-space: nowrap; }
.sale-total { font-weight: 600; color: var(--hf-heading); }
.sale-debt { color: var(--hf-warning); font-weight: 600; }
.sale-card-customer { color: var(--hf-ink); overflow-wrap: anywhere; }
.sale-card-notice { display: flex; flex-basis: 100%; width: fit-content; }
/* The hold: a muted line under the customer that wraps (two lines at most for the full
   «… vence jue 19 nov, 15:47») instead of being cut, and never widens the column. */
.sale-hold-line { display: block; max-width: 16rem; color: var(--hf-muted); font-size: 12px; font-weight: 500; line-height: 1.35; white-space: normal; overflow-wrap: break-word; }
.sale-card-hold { flex-basis: 100%; max-width: none; white-space: normal; }
/* «Cancelada» + «Plazo vencido» in the Pago cell: they wrap onto a second line instead of
   spilling into Productos (the column stays narrow for every other status). */
.sale-pay-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; }
.sales-sort-label { color: var(--hf-muted); font-size: 13px; font-weight: 500; white-space: nowrap; }
:deep(td[data-slot='td']) { height: 64px; padding-block: 10px; vertical-align: middle; }
</style>
