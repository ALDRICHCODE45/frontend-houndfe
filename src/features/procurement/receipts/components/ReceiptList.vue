<script setup lang="ts">
import { computed } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useClickableRow } from '@/core/shared/composables/useClickableRow'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { GoodsReceiptSummary } from '../interfaces/goods-receipt.types'
import { paymentText, paymentTones, receiptOrigin, receiptSupplierName } from '../utils/receipt-presentation'
const props = defineProps<{ items: readonly GoodsReceiptSummary[]; loading?: boolean; fetching?: boolean; error?: boolean; filtered?: boolean; canCreate?: boolean; activeFilterCount?: number }>()
const emit = defineEmits<{ open: [receipt: GoodsReceiptSummary]; refresh: []; create: []; 'clear-filters': [] }>()
const search = defineModel<string>('search', { default: '' })
const data = computed(() => [...props.items])
const emptyState = computed(() => ({
  title: 'Aún no hay recepciones',
  description: 'Las mercancías que recibas de una orden o como compra directa aparecerán aquí.',
  ...(props.canCreate ? { actionLabel: 'Compra directa' } : {}),
}))
const right = { class: { th: 'text-right', td: 'text-right' } }
const columns: TableColumn<GoodsReceiptSummary, unknown>[] = [
  { accessorKey: 'folio', header: 'Folio', enableSorting: false, size: 120, meta: { total: { kind: 'count', label: n => `${n} ${n === 1 ? 'recepción' : 'recepciones'}` } } },
  { id: 'supplier', header: 'Proveedor', enableSorting: false },
  { id: 'origin', header: 'Origen', enableSorting: false, size: 160 },
  { id: 'payment', header: 'Pago', enableSorting: false, size: 200 },
  { accessorKey: 'receivedAt', header: 'Recibida', enableSorting: false, size: 144 },
  { id: 'total', header: 'Total', enableSorting: false, size: 132, meta: right },
]
const { columnOrder, columnPinning, columnSizing, columnVisibility, density, reset: resetLayout } = useTablePreferences({
  persistKey: 'procurement-goods-receipts',
  columnIds: columns.map(column => column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '')),
})
const open = (receipt: GoodsReceiptSummary) => emit('open', receipt)
const { rowProps } = useClickableRow<GoodsReceiptSummary>(open, { focusable: false })
const paymentBadge = (receipt: GoodsReceiptSummary) => ({ label: paymentText(receipt.payment), tone: paymentTones[receipt.payment.status] })
const total = (receipt: GoodsReceiptSummary) => formatCentsMXN(receipt.totals.totalCents)
</script>

<template>
  <div class="order-list">
    <AppDataTable v-model:global-filter="search" v-model:column-order="columnOrder" v-model:column-pinning="columnPinning" v-model:column-sizing="columnSizing"
      v-model:column-visibility="columnVisibility" v-model:density="density" :persist-layout="true" search-placeholder="Buscar en esta página..."
      :row-open="open" :columns="columns" :data="data" :loading="loading" :fetching="fetching" :error="error"
      error-message="No se pudieron cargar las recepciones" :empty-state="emptyState" :filtered="filtered"
      no-match-title="Ninguna recepción con estos filtros" portal-class="hf-theme hf-ui" :active-filter-count="activeFilterCount"
      display-mode="auto" mobile-render="cards" class="hf-data-table"
      @refresh="emit('refresh')" @empty-action="emit('create')" @clear-filters="emit('clear-filters')" @reset-columns="resetLayout">
      <template v-if="$slots.filters" #filters><slot name="filters" /></template>
      <template v-if="$slots.actions" #actions><slot name="actions" /></template>
      <template #folio-cell="{ row }">
        <div class="receipt-folio">
          <button type="button" data-testid="receipt-row" class="hf-row-primary order-row-link" @click="open(row.original)">{{ row.original.folio }}</button>
          <StatusBadge v-if="row.original.status === 'REVERSED'" label="Revertida" tone="neutral" />
        </div>
      </template>
      <template #supplier-cell="{ row }">{{ receiptSupplierName(row.original) }}</template>
      <template #origin-cell="{ row }"><span data-testid="receipt-origin">{{ receiptOrigin(row.original) }}</span></template>
      <template #payment-cell="{ row }"><StatusBadge data-testid="receipt-payment" v-bind="paymentBadge(row.original)" aria-prefix="Pago:" /></template>
      <template #receivedAt-cell="{ row }"><span class="order-when">{{ formatShortDateTime(row.original.receivedAt) }}</span></template>
      <template #total-cell="{ row }"><span class="hf-figure">{{ total(row.original) }}</span></template>
      <template #mobile-card="{ row }">
        <article class="order-card" v-bind="rowProps(row)">
          <div class="order-card-head">
            <button type="button" class="hf-row-primary order-row-link" @click="open(row)">{{ row.folio }} · {{ receiptSupplierName(row) }}</button>
          </div>
          <div class="order-card-meta">
            <StatusBadge v-bind="paymentBadge(row)" aria-prefix="Pago:" />
            <StatusBadge v-if="row.status === 'REVERSED'" label="Revertida" tone="neutral" />
          </div>
          <div class="order-card-footer"><span>{{ receiptOrigin(row) }} · <span class="hf-figure">{{ total(row) }}</span></span><span>{{ formatShortDateTime(row.receivedAt) }}</span></div>
        </article>
      </template>
    </AppDataTable>
  </div>
</template>

<style scoped>
.order-list { display: grid; gap: 16px; min-width: 0; }
.receipt-folio { display: flex; align-items: center; gap: 8px; }
.order-row-link { padding: 0; border: 0; background: none; text-align: left; font-size: 14px; cursor: pointer; }
.order-row-link:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 4px; }
.order-when { color: var(--hf-muted); white-space: nowrap; }
.order-card { position: relative; min-width: 0; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); padding: 16px; }
.order-card-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.order-card-footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--hf-border); color: var(--hf-muted); font-size: 13px; }
</style>
