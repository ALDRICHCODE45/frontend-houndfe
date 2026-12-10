<script setup lang="ts">
/**
 * PendingRefundsView — «Reembolsos pendientes» (handoff 74 §5.7; design/refund-settlements).
 *
 * Tabs Pendientes (`status=OPEN`) / Pagados (`SETTLED`), destination and channel filters and the
 * server search `q` over `GET /sales/refunds`, oldest first. Columns: folio, cliente, canal,
 * destino (masked), neto, pagado, pendiente, antigüedad. «Parcial» marks PARTIALLY_SETTLED and
 * «WhatsApp» a bot cancellation. A row opens the detail through `?reembolso=<id>` (the staff
 * notifications link there too). Needs SaleRefund read (route guard, plus the forbidden state);
 * «Registrar pago» needs SaleRefund update.
 *
 * Before backend T3 the list reads `/sales/refunds/pending` (§12): open refunds only, no filters,
 * the search over the loaded page; the page says so.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { TableColumn } from '@nuxt/ui'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import { useTablePageSize } from '@/core/shared/composables/useTablePageSize'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type {
  RefundCanceledVia,
  RefundDestinationFilter,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import RefundDetailSlideover from '../components/RefundDetailSlideover.vue'
import RefundsTabs from '../components/RefundsTabs.vue'
import SettleRefundSlideover from '../components/SettleRefundSlideover.vue'
import { useRefundsList, type RefundsListFilters, type RefundsTab } from '../composables/useRefundsList'
import { refundAgeLabel, refundCanceledDay } from '../utils/refundLabels'
import {
  canceledViaLabel,
  canRegisterSettlement,
  destinationLabel,
  destinationLines,
  toSettleableRefund,
  type RefundView,
  type SettleableRefund,
} from '../utils/refundView'
import '../styles/refunds-visual.css'

const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()

const canRead = computed(() => authStore.userCan('read', 'SaleRefund'))
const canSettle = computed(() => authStore.userCan('update', 'SaleRefund'))

// The page size is remembered across reloads under the table's persistKey (page-size-memory S3).
const { pageSize } = useTablePageSize({ persistKey: 'pos-pending-refunds', defaultPageSize: 20 })
const pagination = ref({ pageIndex: 0, pageSize: pageSize.value })
watch(
  () => pagination.value.pageSize,
  (size) => {
    pageSize.value = size
  },
)

const tab = ref<RefundsTab>('OPEN')
const destinationFilter = ref<'ALL' | RefundDestinationFilter>('ALL')
const channelFilter = ref<'ALL' | RefundCanceledVia>('ALL')
const search = ref('')
const filters = computed<RefundsListFilters>(() => ({
  tab: tab.value,
  destination: destinationFilter.value === 'ALL' ? null : destinationFilter.value,
  canceledVia: channelFilter.value === 'ALL' ? null : channelFilter.value,
}))

// Another tab, filter or search starts again on the first page.
watch([filters, search], () => {
  if (pagination.value.pageIndex !== 0) pagination.value = { ...pagination.value, pageIndex: 0 }
})

const list = useRefundsList({
  tenantId: () => authStore.currentTenantId,
  enabled: () => canRead.value,
  filters,
  search,
  page: () => pagination.value.pageIndex + 1,
  limit: () => pagination.value.pageSize,
})

const legacy = computed(() => list.mode.value === 'legacy')

// A settlement can empty the last page; step back instead of showing an empty page.
watch(
  () => [list.totalPages.value, list.isInitialLoading.value] as const,
  ([pages, loading]) => {
    if (!loading && pages > 0 && pagination.value.pageIndex >= pages) {
      pagination.value = { ...pagination.value, pageIndex: pages - 1 }
    }
  },
)

const openCount = computed(() => list.openCount.value)
const countLabel = computed(() => `${openCount.value} ${openCount.value === 1 ? 'pendiente' : 'pendientes'}`)
const total = computed(() => list.total.value)
const showingFrom = computed(() =>
  total.value === 0 ? 0 : pagination.value.pageIndex * pagination.value.pageSize + 1,
)
const showingTo = computed(() =>
  total.value === 0 ? 0 : pagination.value.pageIndex * pagination.value.pageSize + list.rows.value.length,
)
const filtered = computed(
  () => search.value.trim() !== '' || destinationFilter.value !== 'ALL' || channelFilter.value !== 'ALL',
)

const destinationItems = [
  { label: 'Todos', value: 'ALL' },
  { label: 'Transferencia', value: 'BANK_TRANSFER' },
  { label: 'Saldo a favor', value: 'STORE_CREDIT' },
  { label: 'Sin destino', value: 'NONE' },
]
const channelItems = [
  { label: 'Todos', value: 'ALL' },
  { label: 'WhatsApp', value: 'BOT' },
  { label: 'POS', value: 'POS' },
  { label: 'Sistema', value: 'SYSTEM' },
]
const destinationModel = computed({
  get: () => destinationFilter.value,
  set: (value: string) => {
    destinationFilter.value = value as typeof destinationFilter.value
  },
})
const channelModel = computed({
  get: () => channelFilter.value,
  set: (value: string) => {
    channelFilter.value = value as typeof channelFilter.value
  },
})

function clearFilters() {
  search.value = ''
  destinationFilter.value = 'ALL'
  channelFilter.value = 'ALL'
}

const emptyState = computed(() =>
  tab.value === 'SETTLED'
    ? { title: 'Aún no hay reembolsos pagados', description: 'Aquí verás los reembolsos que ya se devolvieron completos.' }
    : { title: 'No hay reembolsos pendientes', description: 'Cuando se cancele una venta pagada, aquí verás el dinero que falta devolver.' },
)

// Totals row (premium tables S5): the count of refunds and each amount column in cents.
const right = { th: 'text-right', td: 'text-right' }
const centsSum = (value: (row: RefundView) => number) => ({ kind: 'sum', value, format: formatCentsMXN }) as const
const columns: TableColumn<RefundView>[] = [
  // Live check T3 #1: the folio, the channel badge and the destination are never cut at 1440. Each
  // has a floor the table never shrinks it below (a user can still resize: then `title` keeps the text).
  // Live check T4 D3: at 1440 with the sidebar open the surface is 1022px. The floors add up to
  // 1020 (actions included), so the table fits without a side scroll; «Cliente» keeps ≥ 140px and
  // «Antigüedad» its whole header.
  {
    id: 'folio',
    header: 'Folio',
    size: 184,
    minSize: 160,
    meta: { total: { kind: 'count', label: (n) => `${n} ${n === 1 ? 'reembolso' : 'reembolsos'}` } },
  },
  { id: 'customer', header: 'Cliente', size: 184, minSize: 144 },
  { id: 'channel', header: 'Canal', size: 128, minSize: 120 },
  { id: 'destination', header: 'Destino', size: 216, minSize: 140 },
  { id: 'netCents', header: 'Neto', size: 112, meta: { class: right, total: centsSum((row) => row.netCents) } },
  { id: 'settledCents', header: 'Pagado', size: 112, meta: { class: right, total: centsSum((row) => row.settledCents) } },
  {
    id: 'remainingCents',
    header: 'Pendiente',
    size: 112,
    meta: { class: right, total: centsSum((row) => row.remainingCents) },
  },
  { id: 'age', header: 'Antigüedad', size: 112, minSize: 104 },
  { id: 'actions', header: 'Acciones', meta: { class: { th: 'w-16', td: 'w-16 text-right' } } },
]

// Column layout saved per user in this browser (order, pins, widths, visibility, density).
const layout = useTablePreferences({
  persistKey: 'pos-pending-refunds',
  columnIds: columns.map((column) => column.id ?? ''),
})
const { columnOrder, columnPinning, columnSizing, columnVisibility, density } = layout

function rowActions(row: RefundView): RowAction[] {
  return [
    { key: 'detail', label: 'Ver detalle', icon: 'i-lucide-panel-right-open' },
    ...(canSettle.value && canRegisterSettlement(row)
      ? [{ key: 'settle', label: 'Registrar pago', icon: 'i-lucide-hand-coins' }]
      : []),
    ...(row.saleId ? [{ key: 'sale', label: 'Ver venta', icon: 'i-lucide-receipt-text' }] : []),
  ]
}

// ── Detail through `?reembolso=<id>` ────────────────────────────────────────────────────────────
const detailId = computed(() => {
  const value = route.query.reembolso
  return typeof value === 'string' && value.trim() ? value.trim() : null
})
const lastOpened = ref<RefundView | null>(null)
const detailFallback = computed(
  () => list.rows.value.find((row) => row.id === detailId.value) ?? (lastOpened.value?.id === detailId.value ? lastOpened.value : null),
)
const detailOpen = computed({
  get: () => canRead.value && detailId.value !== null,
  set: (value: boolean) => {
    if (!value) {
      const { reembolso: _closed, ...rest } = route.query
      void router.replace({ query: rest })
    }
  },
})

function openDetail(row: RefundView) {
  lastOpened.value = row
  void router.replace({ query: { ...route.query, reembolso: row.id } })
}

// ── Settle ───────────────────────────────────────────────────────────────────────────────────────
const settleOpen = ref(false)
const settleTarget = ref<SettleableRefund | null>(null)
const settleId = computed(() => settleTarget.value?.id ?? null)
// The panel follows the refetched row, so a partial return shows the new balance.
const settleRefund = computed<SettleableRefund | null>(() => {
  const row = list.rows.value.find((item) => item.id === settleId.value)
  return row ? toSettleableRefund(row) : settleTarget.value
})

function openSettle(row: RefundView) {
  if (!canSettle.value || !canRegisterSettlement(row)) return
  settleTarget.value = toSettleableRefund(row)
  settleOpen.value = true
}

function showSale(row: RefundView) {
  if (row.saleId) void router.push(`/pos/ventas/${row.saleId}`)
}

function onAction(key: string, row: RefundView) {
  if (key === 'detail') openDetail(row)
  else if (key === 'settle') openSettle(row)
  else if (key === 'sale') showSale(row)
}

const rowLabel = (row: RefundView) => `${row.folioLabel}, ${row.customerLabel}`
const isPartial = (row: RefundView) => row.status === 'PARTIALLY_SETTLED'
</script>

<template>
  <div class="hf-theme hf-ui flex w-full min-w-0 flex-col gap-6 md:px-6 lg:px-10">
    <header class="hf-page-header">
      <div class="refunds-title-row">
        <h1 class="hf-page-title">Reembolsos pendientes</h1>
        <StatusBadge
          v-if="canRead && openCount > 0"
          data-testid="refunds-count"
          :label="countLabel"
          tone="warning"
          aria-prefix=""
        />
      </div>
      <p class="hf-page-subtitle">
        Dinero por devolver a clientes: ventas canceladas y saldo a favor pasado a transferencia.
      </p>
    </header>

    <EmptyState
      v-if="!canRead"
      kind="forbidden"
      title="No tienes permiso para ver reembolsos"
      description="Pide a un administrador que te dé acceso a los reembolsos de esta sucursal."
    />

    <template v-else>
      <RefundsTabs
        v-if="!legacy"
        v-model="tab"
        :open-count="openCount"
        :settled-count="list.settledCount.value"
        controls="refunds-list"
      />
      <p v-else class="refund-detail__notice" data-testid="refunds-legacy-note" role="status">
        Por ahora ves solo los reembolsos pendientes. La pestaña «Pagados», los filtros y la búsqueda en toda la
        sucursal llegan con la próxima actualización del sistema.
      </p>

      <UCard
        id="refunds-list"
        :role="legacy ? undefined : 'tabpanel'"
        :aria-labelledby="legacy ? undefined : `refunds-tab-${tab}`"
        :ui="{ body: 'p-0 sm:p-0' }"
        class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
      >
        <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
          <AppDataTable
            v-model:pagination="pagination"
            v-model:global-filter="search"
            v-model:column-order="columnOrder"
            v-model:column-pinning="columnPinning"
            v-model:column-sizing="columnSizing"
            v-model:column-visibility="columnVisibility"
            v-model:density="density"
            :persist-layout="true"
            :columns="columns"
            :data="list.rows.value"
            :loading="list.isInitialLoading.value"
            :fetching="list.isFetching.value"
            :error="list.isError.value"
            error-message="No se pudieron cargar los reembolsos"
            :empty-state="emptyState"
            :filtered="filtered"
            :page-count="list.totalPages.value"
            :total-count="total"
            :showing-from="showingFrom"
            :showing-to="showingTo"
            :row-open="openDetail"
            display-mode="auto"
            mobile-render="cards"
            search-placeholder="Buscar por folio, cliente o teléfono"
            class="hf-data-table"
            portal-class="hf-theme hf-ui"
            pagination-portal-class="hf-theme hf-ui"
            @refresh="list.refetch()"
            @clear-filters="clearFilters"
            @reset-columns="layout.reset"
          >
            <template v-if="!legacy" #filters>
              <ToolbarSelectFilter
                v-model="destinationModel"
                :items="destinationItems"
                label="Destino"
                portal-class="hf-theme hf-ui"
                test-id="refunds-destination-filter"
              />
              <ToolbarSelectFilter
                v-model="channelModel"
                :items="channelItems"
                label="Canal"
                portal-class="hf-theme hf-ui"
                test-id="refunds-channel-filter"
              />
            </template>

            <template #folio-cell="{ row }">
              <span class="refund-primary-line refund-primary-line--wrap">
                <button
                  type="button"
                  class="hf-row-primary refund-folio text-left"
                  :class="{ 'refund-folio--label': row.original.originLabel }"
                  :title="row.original.folioLabel"
                  data-testid="refund-folio"
                  @click="openDetail(row.original)"
                >
                  {{ row.original.folioLabel }}
                </button>
                <StatusBadge v-if="isPartial(row.original)" label="Parcial" tone="info" wrap title="Parcial" />
              </span>
            </template>

            <template #customer-cell="{ row }">
              <span class="hf-row-primary" :title="row.original.customerLabel" data-testid="refund-customer">{{ row.original.customerLabel }}</span>
              <span
                v-if="row.original.customer?.phone"
                class="hf-row-secondary"
                :title="row.original.customer.phone"
                data-testid="refund-customer-phone"
              >{{ row.original.customer.phone }}</span>
            </template>

            <template #channel-cell="{ row }">
              <StatusBadge v-if="row.original.canceledVia === 'BOT'" label="WhatsApp" tone="neutral" aria-prefix="Canal:" wrap title="WhatsApp" />
              <span v-else class="hf-row-secondary">{{ canceledViaLabel(row.original.canceledVia) }}</span>
            </template>

            <template #destination-cell="{ row }">
              <span
                class="refund-destination-cell"
                :title="destinationLabel(row.original.destination)"
                data-testid="refund-destination"
              >
                <span class="refund-destination-cell__number">{{ destinationLines(row.original.destination).first }}</span>
                <span v-if="destinationLines(row.original.destination).second" class="refund-destination-cell__owner">
                  {{ destinationLines(row.original.destination).second }}
                </span>
              </span>
            </template>

            <template #netCents-cell="{ row }">
              <span class="refund-cell-figure">{{ formatCentsMXN(row.original.netCents) }}</span>
            </template>

            <template #settledCents-cell="{ row }">
              <span class="refund-cell-figure">
                <template v-if="row.original.settledCents">{{ formatCentsMXN(row.original.settledCents) }}</template>
                <span v-else class="refund-dash" aria-label="Nada">—</span>
              </span>
            </template>

            <template #remainingCents-cell="{ row }">
              <span class="refund-cell-figure" :class="{ 'refund-owe': row.original.remainingCents > 0 }">
                {{ formatCentsMXN(row.original.remainingCents) }}
              </span>
            </template>

            <template #age-cell="{ row }">
              <span :title="`${row.original.originLabel ? 'Creado' : 'Cancelada'} el ${refundCanceledDay(row.original.createdAt)}`">{{ refundAgeLabel(row.original.createdAt) }}</span>
            </template>

            <template #actions-header><span class="sr-only">Acciones</span></template>

            <template #actions-cell="{ row }">
              <RowActionsMenu
                :actions="rowActions(row.original)"
                :row-label="rowLabel(row.original)"
                @select="onAction($event, row.original)"
              />
            </template>

            <template #mobile-card="{ row }">
              <article class="refund-card" data-testid="refund-card">
                <div class="refund-card__top">
                  <button type="button" class="refund-card__link" @click="openDetail(row)">
                    {{ row.folioLabel }}
                  </button>
                  <StatusBadge v-if="isPartial(row)" label="Parcial" tone="info" />
                  <StatusBadge v-if="row.canceledVia === 'BOT'" label="WhatsApp" tone="neutral" aria-prefix="Canal:" />
                </div>
                <div class="refund-card__menu">
                  <RowActionsMenu
                    :actions="rowActions(row)"
                    :row-label="rowLabel(row)"
                    @select="onAction($event, row)"
                  />
                </div>
                <p class="refund-card__secondary">
                  {{ row.customerLabel }} · {{ destinationLabel(row.destination) }}
                </p>
                <div class="refund-card__foot">
                  <span class="refund-card__owed">
                    <span>Pendiente</span>
                    <span>
                      <span class="refund-owe">{{ formatCentsMXN(row.remainingCents) }}</span>
                      de {{ formatCentsMXN(row.netCents) }}
                    </span>
                  </span>
                  <span>{{ refundAgeLabel(row.createdAt) }}</span>
                </div>
              </article>
            </template>
          </AppDataTable>
        </div>
      </UCard>
    </template>

    <RefundDetailSlideover
      v-if="canRead"
      v-model:open="detailOpen"
      :refund-id="detailId"
      :fallback="detailFallback"
      @settle="openSettle"
    />

    <SettleRefundSlideover
      v-if="canSettle"
      v-model:open="settleOpen"
      :refund="settleRefund"
    />
  </div>
</template>
