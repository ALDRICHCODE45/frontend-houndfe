<script setup lang="ts">
import { computed } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useClickableRow } from '@/core/shared/composables/useClickableRow'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { PurchaseOrderSummary } from '../interfaces/purchase-order.types'
import { avisoText, orderRowActions, orderRowLabel, orderTotals, ordersTotalText, statusLabels, statusTones, type OrderRowActionKey } from '../utils/order-presentation'
const props = defineProps<{ items: readonly PurchaseOrderSummary[]; canEdit: boolean; canDelete: boolean; canCreate?: boolean; filtered?: boolean; canConfirm?: boolean; canCancel?: boolean; canReceive?: boolean; loading?: boolean; fetching?: boolean; error?: boolean; disabled?: boolean; activeFilterCount?: number }>()
// `origin` is the row's primary button: the element focus returns to when the order it opened is closed.
const emit = defineEmits<{ open: [order: PurchaseOrderSummary, origin: HTMLElement | null]; confirm: [order: PurchaseOrderSummary, origin: HTMLElement | null]; cancel: [order: PurchaseOrderSummary, origin: HTMLElement | null]; receive: [order: PurchaseOrderSummary]; discard: [order: PurchaseOrderSummary]; refresh: []; create: []; 'clear-filters': [] }>()
const search = defineModel<string>('search', { default: '' })
const data = computed(() => [...props.items])
// "Nada todavía" vs "sin resultados": the table picks by `filtered`; the create action only shows with permission.
const emptyState = computed(() => ({
  title: 'Aún no hay órdenes de compra',
  description: 'Las órdenes que registres aparecerán aquí.',
  ...(props.canCreate ? { actionLabel: 'Nueva orden' } : {}),
}))
const right = { class: { th: 'text-right', td: 'text-right' } }
// Totals row (premium tables S5): the count of orders and Total added up per tax basis from the
// server decimals, formatted like the cells.
// Default widths: Estado holds the badge and its aviso, Total two stacked amounts; Proveedor takes the rest.
const columns: TableColumn<PurchaseOrderSummary, unknown>[] = [
  { id: 'supplier', header: 'Proveedor', enableSorting: false, meta: { total: { kind: 'count', label: n => `${n} ${n === 1 ? 'orden' : 'órdenes'}` } } },
  { id: 'status', header: 'Estado', enableSorting: false, size: 200 },
  { accessorKey: 'lineCount', header: 'Renglones', enableSorting: false, size: 112, meta: right },
  { id: 'total', header: 'Total', enableSorting: false, size: 152, meta: { ...right, total: { kind: 'custom', compute: ordersTotalText } } },
  { accessorKey: 'updatedAt', header: 'Actualizada', enableSorting: false, size: 144 },
  { id: 'actions', header: 'Acciones', enableSorting: false, meta: { class: { th: 'w-16', td: 'w-16 text-right' } } },
]
// Premium tables T9: the user's column layout (order, pinning, widths, visibility, density) is kept per table.
const { columnOrder, columnPinning, columnSizing, columnVisibility, density, reset: resetLayout } = useTablePreferences({
  persistKey: 'procurement-purchase-orders',
  columnIds: columns.map(column => column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')),
})
const primaries = new Map<string, HTMLElement>()
function setPrimary(id: string, element: unknown) { if (element instanceof HTMLElement) primaries.set(id, element); else primaries.delete(id) }
const originOf = (order: PurchaseOrderSummary) => primaries.get(order.id) ?? null
function open(order: PurchaseOrderSummary) { if (!props.disabled) emit('open', order, originOf(order)) }
const actionsFor = (order: PurchaseOrderSummary) => orderRowActions(order, { canEdit: props.canEdit, canConfirm: Boolean(props.canConfirm), canCancel: Boolean(props.canCancel), canDelete: props.canDelete, canReceive: Boolean(props.canReceive), disabled: props.disabled })
function run(key: string, order: PurchaseOrderSummary) {
  const action = key as OrderRowActionKey
  if (props.disabled) return
  if (action === 'open') open(order)
  else if (action === 'confirm') emit('confirm', order, originOf(order))
  else if (action === 'cancel') emit('cancel', order, originOf(order))
  else if (action === 'receive') emit('receive', order)
  else if (action === 'discard') emit('discard', order)
}
// The whole row opens the order: AppDataTable's `row-open` for table rows, `rowProps` for cards. The primary cell holds a real button (the tab stop), so neither is focusable itself.
const { rowProps } = useClickableRow<PurchaseOrderSummary>(open, { focusable: false })
const statusOf = (order: PurchaseOrderSummary) => ({ label: statusLabels[order.status], tone: statusTones[order.status] })
const lines = (count: number) => `${count} ${count === 1 ? 'renglón' : 'renglones'}`
</script>

<template>
  <div class="order-list">
    <div class="order-table">
      <AppDataTable v-model:global-filter="search" v-model:column-order="columnOrder" v-model:column-pinning="columnPinning" v-model:column-sizing="columnSizing"
        v-model:column-visibility="columnVisibility" v-model:density="density" :persist-layout="true"
        :row-open="open" :columns="columns" :data="data" :loading="loading" :fetching="fetching" :error="error"
        error-message="No se pudieron cargar las órdenes"
        :empty-state="emptyState" :filtered="filtered" no-match-title="Ninguna orden con estos filtros"
        search-placeholder="Buscar por proveedor o nota..." portal-class="hf-theme hf-ui" :active-filter-count="activeFilterCount"
        display-mode="auto" mobile-render="cards"
        class="hf-data-table" @refresh="emit('refresh')" @empty-action="emit('create')" @clear-filters="emit('clear-filters')" @reset-columns="resetLayout">
        <!-- Forward the toolbar slots only when the screen fills them: an empty #filters would draw a mobile «Filtros». -->
        <template v-if="$slots.filters" #filters><slot name="filters" /></template>
        <template v-if="$slots.actions" #actions><slot name="actions" /></template>
        <template #supplier-cell="{ row }">
          <div class="order-supplier">
            <span class="order-supplier-line">
              <button :ref="element => setPrimary(row.original.id, element)" type="button" class="hf-row-primary order-row-link" :aria-disabled="disabled ? 'true' : undefined" @click="open(row.original)">{{ row.original.supplierDisplaySnapshot?.displayName || 'Sin proveedor' }}</button>
              <StatusBadge v-if="row.original.supplierDisplaySnapshot?.status === 'ARCHIVED'" label="Archivado" tone="neutral" aria-prefix="Proveedor:" />
            </span>
            <span v-if="row.original.note" class="hf-row-secondary">{{ row.original.note }}</span>
          </div>
        </template>
        <template #status-cell="{ row }">
          <div class="order-status-cell">
            <StatusBadge data-testid="order-status" v-bind="statusOf(row.original)" />
            <span v-if="avisoText(row.original)" data-testid="order-aviso" class="order-aviso"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ avisoText(row.original) }}</span>
          </div>
        </template>
        <template #total-cell="{ row }">
          <div data-testid="order-total" class="hf-figure order-total">
            <template v-if="orderTotals(row.original).length">
              <span v-for="entry in orderTotals(row.original)" :key="entry.key" class="order-total-entry" :title="entry.title">{{ entry.text }} <small v-if="entry.label" class="order-total-basis">{{ entry.label }}</small></span>
            </template>
            <span v-else>—</span>
          </div>
        </template>
        <template #updatedAt-cell="{ row }"><span class="order-when">{{ formatShortDateTime(row.original.updatedAt) }}</span></template>
        <template #actions-header><span class="sr-only">Acciones</span></template>
        <template #actions-cell="{ row }">
          <RowActionsMenu :actions="actionsFor(row.original)" :row-label="orderRowLabel(row.original)" portal-class="purchase-orders-portal" @select="run($event, row.original)" />
        </template>
        <template #mobile-card="{ row }">
          <article class="order-card" v-bind="rowProps(row)">
            <div class="order-card-head">
              <button :ref="element => setPrimary(row.id, element)" type="button" class="hf-row-primary order-row-link" :aria-disabled="disabled ? 'true' : undefined" @click="open(row)">{{ row.supplierDisplaySnapshot?.displayName || 'Sin proveedor' }}</button>
              <RowActionsMenu :actions="actionsFor(row)" :row-label="orderRowLabel(row)" portal-class="purchase-orders-portal" @select="run($event, row)" />
            </div>
            <span v-if="row.note" class="hf-row-secondary">{{ row.note }}</span>
            <div class="order-card-meta">
              <StatusBadge v-if="row.supplierDisplaySnapshot?.status === 'ARCHIVED'" label="Archivado" tone="neutral" aria-prefix="Proveedor:" />
              <StatusBadge data-testid="order-status" v-bind="statusOf(row)" />
              <span v-if="avisoText(row)" data-testid="order-aviso" class="order-aviso"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ avisoText(row) }}</span>
            </div>
            <div class="order-card-footer">
              <span class="order-card-summary">{{ lines(row.lineCount) }} ·
                <span data-testid="order-total" class="hf-figure order-total">
                  <template v-if="orderTotals(row).length"><span v-for="entry in orderTotals(row)" :key="entry.key" class="order-total-entry" :title="entry.title">{{ entry.text }} <small v-if="entry.label" class="order-total-basis">{{ entry.label }}</small></span></template>
                  <span v-else>—</span>
                </span>
              </span>
              <span>{{ formatShortDateTime(row.updatedAt) }}</span>
            </div>
          </article>
        </template>
      </AppDataTable>
    </div>
  </div>
</template>

<style scoped>
.order-list { display: grid; gap: 16px; min-width: 0; }
.order-table { min-width: 0; }
.order-supplier { min-width: 0; }
.order-supplier-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.order-row-link { padding: 0; border: 0; background: none; text-align: left; font-size: 14px; cursor: pointer; }
.order-row-link:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 4px; }
.order-status-cell { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
.order-aviso { display: inline-flex; align-items: center; gap: 4px; color: var(--hf-warning); font-size: 12px; font-weight: 600; white-space: nowrap; }
.order-total { display: grid; justify-items: end; gap: 2px; }
.order-total-entry { display: block; white-space: nowrap; }
.order-total-basis { color: var(--hf-muted); font-size: 11px; font-weight: 400; }
.order-when { color: var(--hf-muted); white-space: nowrap; }
.order-card { position: relative; min-width: 0; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); padding: 16px; }
.order-card-head { display: flex; align-items: flex-start; gap: 4px; min-width: 0; }
.order-card-head .order-row-link { flex: 1; min-width: 0; padding-top: 2px; font-size: 15px; line-height: 1.4; white-space: normal; }
.order-card-head > :last-child { margin: -8px -8px 0 0; flex: none; }
.order-card .hf-row-secondary { padding-right: 8px; }
.order-card-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.order-card-footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--hf-border); color: var(--hf-muted); font-size: 13px; }
.order-card-summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4px; min-width: 0; }
.order-card-summary .order-total { display: inline-flex; flex-wrap: wrap; gap: 0 8px; justify-items: start; color: var(--hf-ink); font-weight: 600; }
</style>
