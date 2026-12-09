<script setup lang="ts">
import { computed } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useClickableRow } from '@/core/shared/composables/useClickableRow'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { dateText, folioLabel, listAmount, nextStep, routeText, statusLabels, statusTones } from '../utils/transfer-presentation'
import { plural, productsText } from '../utils/plural'

// Design 01 «Bandeja»: Folio (with the route and the products), Estado, Piezas, Qué sigue, Fecha, ⋮.
// Integration smoke L5: each branch numbers what it sends, so «T1» can appear twice (Norte's and Centro's); the route
// «Sucursal Norte → Sucursal Centro» under the folio, and the folio's name, tell them apart.
const props = defineProps<{ items: readonly BranchTransfer[]; loading?: boolean; fetching?: boolean; error?: boolean; filtered?: boolean; canCreate?: boolean; canCancel?: boolean; emptyTitle: string; emptyDescription: string; now: Date }>()
const emit = defineEmits<{ open: [transfer: BranchTransfer]; cancel: [transfer: BranchTransfer]; refresh: []; create: []; 'clear-filters': [] }>()
defineSlots<{ filters?: () => unknown; above?: () => unknown }>()
const search = defineModel<string>('search', { default: '' })
const data = computed(() => [...props.items])
const emptyState = computed(() => ({ title: props.emptyTitle, description: props.emptyDescription, ...(props.canCreate ? { actionLabel: 'Nuevo traspaso' } : {}) }))
const right = { class: { th: 'text-right', td: 'text-right' } }
const columns: TableColumn<BranchTransfer, unknown>[] = [
  { accessorKey: 'folio', header: 'Folio', enableSorting: false, size: 264 },
  { id: 'status', header: 'Estado', enableSorting: false, size: 200 },
  { accessorKey: 'totalQuantity', header: 'Cantidad', enableSorting: false, size: 160, meta: right },
  // Audit A2: «Qué sigue» is the signal of a stuck transfer; it gets its own width and never truncates silently.
  { id: 'next', header: 'Qué sigue', enableSorting: false, size: 280, minSize: 240 },
  { id: 'date', header: 'Fecha', enableSorting: false, size: 160 },
  // Audit B3: ⋮ with «Ver» and, for a sent one of this branch, «Cancelar envío…».
  { id: 'actions', header: 'Acciones', enableSorting: false, enableHiding: false, meta: { class: { th: 'w-16', td: 'w-16 text-right' } } },
]
const { columnOrder, columnPinning, columnSizing, columnVisibility, density, reset: resetLayout } = useTablePreferences({
  persistKey: 'inventory-transfers',
  columnIds: columns.map(column => column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')),
})
const open = (transfer: BranchTransfer) => emit('open', transfer)
const { rowProps } = useClickableRow<BranchTransfer>(open, { focusable: false })
const badge = (transfer: BranchTransfer) => ({ label: statusLabels[transfer.status], tone: statusTones[transfer.status] })
const products = (transfer: BranchTransfer) => productsText(transfer.lines.length)
const cancellable = (transfer: BranchTransfer) => Boolean(props.canCancel) && transfer.direction === 'OUTGOING' && transfer.status === 'SENT'
const actionsOf = (transfer: BranchTransfer): RowAction[] => [
  { key: 'open', label: 'Ver', icon: 'i-lucide-eye' },
  ...(cancellable(transfer) ? [{ key: 'cancel', label: 'Cancelar envío…', icon: 'i-lucide-undo-2', destructive: true }] : []),
]
function onAction(transfer: BranchTransfer, key: string) { if (key === 'cancel') emit('cancel', transfer); else open(transfer) }
</script>

<template>
  <div class="tr-list">
    <AppDataTable v-model:global-filter="search" v-model:column-order="columnOrder" v-model:column-pinning="columnPinning" v-model:column-sizing="columnSizing"
      v-model:column-visibility="columnVisibility" v-model:density="density" :persist-layout="true" search-placeholder="Buscar en esta página..."
      :row-open="open" :columns="columns" :data="data" :loading="loading" :fetching="fetching" :error="error"
      error-message="No se pudieron cargar los traspasos" :empty-state="emptyState" :filtered="filtered"
      no-match-title="Ningún traspaso con estos filtros" portal-class="hf-theme hf-ui" :active-filter-count="filtered ? 1 : 0"
      display-mode="auto" mobile-render="cards" class="hf-data-table"
      @refresh="emit('refresh')" @empty-action="emit('create')" @clear-filters="emit('clear-filters')" @reset-columns="resetLayout">
      <template v-if="$slots.filters" #filters><slot name="filters" /></template>
      <template v-if="$slots.above" #above-table><slot name="above" /></template>
      <template #folio-cell="{ row }">
        <!-- Audit A2: the marker lets the table tint the whole stuck row on --hf-warning-soft (tr:has()). -->
        <span v-if="row.original.stale" class="tr-stale-mark" aria-hidden="true" />
        <div class="tr-folio">
          <span class="tr-folio-line">
            <button type="button" data-testid="transfer-row" class="hf-row-primary tr-row-link" :aria-label="folioLabel(row.original)" :title="folioLabel(row.original)" @click="open(row.original)">{{ row.original.folio }}</button>
            <span class="hf-row-secondary">· {{ products(row.original) }}</span>
          </span>
          <span data-testid="transfer-route" class="hf-row-secondary" :title="routeText(row.original)">{{ routeText(row.original) }}</span>
        </div>
      </template>
      <template #status-cell="{ row }"><StatusBadge v-bind="badge(row.original)" /></template>
      <template #totalQuantity-cell="{ row }"><span v-if="listAmount(row.original).figure !== null" class="hf-figure">{{ listAmount(row.original).figure }}</span><span v-else data-testid="transfer-amount-text" class="tr-amount-text">{{ listAmount(row.original).text }}</span></template>
      <template #next-cell="{ row }">
        <span data-testid="transfer-next" class="tr-next" :class="{ 'is-warning': nextStep(row.original, now).tone === 'warning' }" :title="nextStep(row.original, now).text">
          <UIcon v-if="nextStep(row.original, now).icon" :name="nextStep(row.original, now).icon!" aria-hidden="true" />{{ nextStep(row.original, now).text }}
        </span>
      </template>
      <template #date-cell="{ row }"><span class="tr-next" :title="dateText(row.original, now)">{{ dateText(row.original, now) }}</span></template>
      <template #actions-header><span class="sr-only">Acciones</span></template>
      <template #actions-cell="{ row }">
        <RowActionsMenu :actions="actionsOf(row.original)" :row-label="`traspaso ${row.original.folio}`" portal-class="hf-theme hf-ui" @select="onAction(row.original, $event)" />
      </template>
      <template #mobile-card="{ row }">
        <article class="tr-card" :class="{ 'is-stale': row.stale }" v-bind="rowProps(row)">
          <div class="tr-card-text">
            <span class="tr-folio-line">
              <button type="button" class="hf-row-primary tr-row-link" :aria-label="folioLabel(row)" @click="open(row)">{{ row.folio }}</button>
              <span class="hf-row-secondary">· {{ products(row) }}</span>
            </span>
            <span data-testid="transfer-route" class="hf-row-secondary">{{ routeText(row) }}</span>
            <span class="tr-next" :class="{ 'is-warning': nextStep(row, now).tone === 'warning' }">
              <UIcon v-if="nextStep(row, now).icon" :name="nextStep(row, now).icon!" aria-hidden="true" />{{ nextStep(row, now).text }}
            </span>
            <span><StatusBadge v-bind="badge(row)" /></span>
          </div>
          <p v-if="listAmount(row).figure !== null" class="tr-card-figure hf-figure">{{ row.totalQuantity }}<small>{{ plural(row.totalQuantity, 'pieza', 'piezas') }}</small></p>
          <p v-else data-testid="transfer-amount-text" class="tr-amount-text">{{ listAmount(row).text }}</p>
        </article>
      </template>
    </AppDataTable>
  </div>
</template>
