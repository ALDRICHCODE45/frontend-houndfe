<script setup lang="ts">
import { computed } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useClickableRow } from '@/core/shared/composables/useClickableRow'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { dateText, nextStep, otherBranchText, statusLabels, statusTones } from '../utils/transfer-presentation'

// Design 01 «Bandeja»: Folio (with the other branch and the products), Estado, Piezas, Qué sigue, Fecha.
const props = defineProps<{ items: readonly BranchTransfer[]; loading?: boolean; fetching?: boolean; error?: boolean; filtered?: boolean; canCreate?: boolean; emptyTitle: string; emptyDescription: string; now: Date }>()
const emit = defineEmits<{ open: [transfer: BranchTransfer]; refresh: []; create: []; 'clear-filters': [] }>()
defineSlots<{ filters?: () => unknown; actions?: () => unknown; above?: () => unknown }>()
const search = defineModel<string>('search', { default: '' })
const data = computed(() => [...props.items])
const emptyState = computed(() => ({ title: props.emptyTitle, description: props.emptyDescription, ...(props.canCreate ? { actionLabel: 'Nuevo traspaso' } : {}) }))
const right = { class: { th: 'text-right', td: 'text-right' } }
const columns: TableColumn<BranchTransfer, unknown>[] = [
  { accessorKey: 'folio', header: 'Folio', enableSorting: false, size: 220, meta: { total: { kind: 'count', label: n => `${n} ${n === 1 ? 'traspaso' : 'traspasos'}` } } },
  { id: 'status', header: 'Estado', enableSorting: false, size: 200 },
  { accessorKey: 'totalQuantity', header: 'Piezas', enableSorting: false, size: 112, meta: right },
  { id: 'next', header: 'Qué sigue', enableSorting: false },
  { id: 'date', header: 'Fecha', enableSorting: false, size: 160 },
]
const { columnOrder, columnPinning, columnSizing, columnVisibility, density, reset: resetLayout } = useTablePreferences({
  persistKey: 'inventory-transfers',
  columnIds: columns.map(column => column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')),
})
const open = (transfer: BranchTransfer) => emit('open', transfer)
const { rowProps } = useClickableRow<BranchTransfer>(open, { focusable: false })
const badge = (transfer: BranchTransfer) => ({ label: statusLabels[transfer.status], tone: statusTones[transfer.status] })
const products = (transfer: BranchTransfer) => `${transfer.lines.length} ${transfer.lines.length === 1 ? 'producto' : 'productos'}`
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
      <template v-if="$slots.actions" #actions><slot name="actions" /></template>
      <template v-if="$slots.above" #above-table><slot name="above" /></template>
      <template #folio-cell="{ row }">
        <div class="tr-folio">
          <button type="button" data-testid="transfer-row" class="hf-row-primary tr-row-link" @click="open(row.original)">{{ row.original.folio }}</button>
          <span class="hf-row-secondary">{{ otherBranchText(row.original) }} · {{ products(row.original) }}</span>
        </div>
      </template>
      <template #status-cell="{ row }"><StatusBadge v-bind="badge(row.original)" /></template>
      <template #totalQuantity-cell="{ row }"><span class="hf-figure">{{ row.original.totalQuantity }}</span></template>
      <template #next-cell="{ row }">
        <span data-testid="transfer-next" class="tr-next" :class="{ 'is-warning': nextStep(row.original, now).tone === 'warning' }">
          <UIcon v-if="nextStep(row.original, now).icon" :name="nextStep(row.original, now).icon!" aria-hidden="true" />{{ nextStep(row.original, now).text }}
        </span>
      </template>
      <template #date-cell="{ row }"><span class="tr-next">{{ dateText(row.original, now) }}</span></template>
      <template #mobile-card="{ row }">
        <article class="tr-card" :class="{ 'is-stale': row.stale }" v-bind="rowProps(row)">
          <div class="tr-card-text">
            <button type="button" class="hf-row-primary tr-row-link" @click="open(row)">{{ row.folio }}</button>
            <span class="hf-row-secondary">{{ otherBranchText(row) }} · {{ products(row) }}</span>
            <span class="tr-next" :class="{ 'is-warning': nextStep(row, now).tone === 'warning' }">
              <UIcon v-if="nextStep(row, now).icon" :name="nextStep(row, now).icon!" aria-hidden="true" />{{ nextStep(row, now).text }}
            </span>
            <span><StatusBadge v-bind="badge(row)" /></span>
          </div>
          <p class="tr-card-figure hf-figure">{{ row.totalQuantity }}<small>{{ row.totalQuantity === 1 ? 'pieza' : 'piezas' }}</small></p>
        </article>
      </template>
    </AppDataTable>
  </div>
</template>
