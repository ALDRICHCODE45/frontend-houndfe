<script setup lang="ts">
import { computed, ref } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { KardexFilterOption, StockMovement } from '../interfaces/inventory.types'
import { buildKardexRows, type KardexRow } from '../utils/kardex'

const props = defineProps<{
  items: readonly StockMovement[]
  /** Audit M7: the product's display unit («kg» / «l»); scale-1000 movements show it. */
  unit?: string | null
  loading?: boolean
  fetching?: boolean
  error?: boolean
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: boolean
  filters?: readonly KardexFilterOption[]
  /** What the buckets are, for the column and the filter: lots, presentations or the product; a place by default. */
  bucket?: 'lot' | 'variant' | 'product'
  /** The name of the product-level bucket (`Sin lote` next to lots, `Existencias` for a plain product). */
  untracked?: string
}>()
const emit = defineEmits<{ 'load-more': []; refresh: []; 'open-sale': [saleId: string]; 'open-receipt': [receiptId: string]; 'open-transfer': [transferId: string] }>()
const filter = defineModel<{ kind: 'lot' | 'variant'; id: string } | null>('filter', { default: null })

const expanded = ref<ReadonlySet<string>>(new Set())
const rows = computed(() => buildKardexRows(props.items, expanded.value, props.untracked, props.unit))
function toggle(row: KardexRow) {
  if (row.kind !== 'group') return
  const next = new Set(expanded.value)
  if (!next.delete(row.key)) next.add(row.key)
  expanded.value = next
}
const isOpen = (row: KardexRow) => expanded.value.has(row.key)

const BUCKET_COPY = {
  lot: { heading: 'Lote', filter: 'Filtrar por lote', noMatch: 'Ningún movimiento en este lote' },
  variant: { heading: 'Presentación', filter: 'Filtrar por presentación', noMatch: 'Ningún movimiento en esta presentación' },
  product: { heading: 'Producto', filter: 'Filtrar por lote', noMatch: 'Ningún movimiento en este lote' },
  place: { heading: 'Ubicación', filter: 'Filtrar por ubicación', noMatch: 'Ningún movimiento en esta ubicación' },
} as const
const copy = computed(() => BUCKET_COPY[props.bucket ?? 'place'])

const emptyState = { title: 'Aún no hay movimientos', description: 'Cada cambio de stock quedará registrado aquí.' }
const filtered = computed(() => filter.value !== null)
const right = { class: { th: 'text-right kardex-num', td: 'text-right kardex-num' } }
const text = { class: { th: 'kardex-text', td: 'kardex-text' } }
// PRODUCTOS-10: a plain product has one bucket, itself: no column repeats its name, and the
// bucket balance would only repeat the product total, which then reads «Existencias».
const plain = computed(() => props.bucket === 'product')
const columns = computed<TableColumn<KardexRow, unknown>[]>(() => [
  { id: 'movement', header: 'Movimiento', enableSorting: false },
  { id: 'createdAt', header: 'Fecha', enableSorting: false, meta: text },
  ...(plain.value ? [] : [{ id: 'location', header: copy.value.heading, enableSorting: false, meta: text }]),
  { id: 'delta', header: 'Cambio', enableSorting: false, meta: right },
  ...(plain.value ? [] : [{ id: 'balance', header: 'Saldo', enableSorting: false, meta: right }]),
  { id: 'total', header: plain.value ? 'Existencias' : 'Total', enableSorting: false, meta: right },
])
// Column layout saved per user in this browser, one for every kardex (never per product).
const layout = useTablePreferences({
  persistKey: 'pos-stock-kardex',
  columnIds: () => columns.value.map(column => column.id ?? ''),
})
const { columnOrder, columnPinning, columnSizing, columnVisibility, density } = layout
const isActive = (option: KardexFilterOption | null) =>
  option === null ? filter.value === null : filter.value?.kind === option.kind && filter.value.id === option.id
function choose(option: KardexFilterOption | null) {
  filter.value = option && { kind: option.kind, id: option.id }
}
// PRODUCTOS-10: the full folio names the sale; a sale without folio still links.
const saleLabel = (row: KardexRow) => (row.saleFolio ? `Venta ${row.saleFolio}` : 'Ver venta')
const toggleLabel = (row: KardexRow) => `${isOpen(row) ? 'Ocultar' : 'Ver'} el detalle de ${row.typeLabel.toLowerCase()}: ${row.location}`
</script>

<template>
  <div class="kardex">
    <div v-if="filters?.length" data-testid="kardex-filters" :aria-label="copy.filter" role="group" class="kardex-filters">
      <button type="button" class="kardex-chip" :aria-pressed="isActive(null)" @click="choose(null)">Todos</button>
      <button
        v-for="option in filters" :key="option.kind + option.id" type="button" class="kardex-chip"
        :aria-pressed="isActive(option)" @click="choose(option)"
      >{{ option.label }}</button>
    </div>
    <div class="kardex-surface">
    <AppDataTable
      v-model:column-order="columnOrder" v-model:column-pinning="columnPinning" v-model:column-sizing="columnSizing"
      v-model:column-visibility="columnVisibility" v-model:density="density" :persist-layout="true"
      :show-toolbar="false" :columns="columns" :data="rows" :loading="loading" :fetching="fetching" :error="error"
      error-message="No se pudieron cargar los movimientos" :empty-state="emptyState" :filtered="filtered"
      :no-match-title="copy.noMatch" display-mode="auto" mobile-render="cards"
      class="hf-data-table" @refresh="emit('refresh')" @clear-filters="choose(null)"
      @reset-columns="layout.reset"
    >
      <template #movement-cell="{ row }">
        <div class="kardex-movement" :class="{ 'is-child': row.original.kind === 'child' }">
          <button
            v-if="row.original.kind === 'group'" type="button" data-testid="kardex-toggle"
            class="hf-row-primary kardex-toggle" :aria-expanded="isOpen(row.original)"
            :aria-label="toggleLabel(row.original)" @click="toggle(row.original)"
          >
            <UIcon :name="isOpen(row.original) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" aria-hidden="true" />
            {{ row.original.typeLabel }}
          </button>
          <span v-else class="hf-row-primary">{{ row.original.kind === 'child' ? '' : row.original.typeLabel }}</span>
          <span v-if="row.original.detail" class="hf-row-secondary">{{ row.original.detail }}</span>
          <button
            v-if="row.original.saleId" type="button" data-testid="kardex-sale" class="kardex-sale"
            @click="emit('open-sale', row.original.saleId)"
          >{{ saleLabel(row.original) }}</button>
          <button
            v-if="row.original.receiptId" type="button" data-testid="kardex-receipt" class="kardex-sale"
            @click="emit('open-receipt', row.original.receiptId)"
          >Ver recepción</button>
          <button
            v-if="row.original.transferId" type="button" data-testid="kardex-transfer" class="kardex-sale"
            @click="emit('open-transfer', row.original.transferId)"
          >Ver {{ row.original.transferFolio ?? 'traspaso' }}</button>
        </div>
      </template>
      <template #createdAt-cell="{ row }">
        <div class="kardex-movement">
          <span class="kardex-when">{{ formatShortDateTime(row.original.createdAt) }}</span>
          <span class="hf-row-secondary">{{ row.original.actor }}</span>
        </div>
      </template>
      <template #location-cell="{ row }">{{ row.original.location }}</template>
      <template #delta-cell="{ row }"><span class="hf-figure" data-testid="kardex-delta">{{ row.original.deltaText }}</span></template>
      <template #balance-cell="{ row }">
        <span class="hf-figure">{{ row.original.balanceText ?? '—' }}</span>
      </template>
      <template #total-cell="{ row }"><span class="hf-figure">{{ row.original.productBalanceText }}</span></template>
      <template #mobile-card="{ row }">
        <article data-testid="kardex-card" class="kardex-card" :class="{ 'is-child': row.kind === 'child' }">
          <div class="kardex-card-head">
            <button
              v-if="row.kind === 'group'" type="button" data-testid="kardex-toggle" class="hf-row-primary kardex-toggle"
              :aria-expanded="isOpen(row)" :aria-label="toggleLabel(row)" @click="toggle(row)"
            >
              <UIcon :name="isOpen(row) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" aria-hidden="true" />
              {{ row.typeLabel }}
            </button>
            <span v-else class="hf-row-primary">{{ row.kind === 'child' ? row.location : row.typeLabel }}</span>
            <span class="hf-figure kardex-card-delta">{{ row.deltaText }}</span>
          </div>
          <span v-if="row.detail" class="hf-row-secondary">{{ row.detail }}</span>
          <span v-if="row.kind !== 'child' && !plain" class="hf-row-secondary">{{ row.location }}</span>
          <button
            v-if="row.saleId" type="button" data-testid="kardex-sale" class="kardex-sale"
            @click="emit('open-sale', row.saleId)"
          >{{ saleLabel(row) }}</button>
          <button
            v-if="row.receiptId" type="button" data-testid="kardex-receipt" class="kardex-sale"
            @click="emit('open-receipt', row.receiptId)"
          >Ver recepción</button>
          <button
            v-if="row.transferId" type="button" data-testid="kardex-transfer" class="kardex-sale"
            @click="emit('open-transfer', row.transferId)"
          >Ver {{ row.transferFolio ?? 'traspaso' }}</button>
          <div class="kardex-card-footer">
            <span v-if="plain" class="hf-figure">Existencias {{ row.productBalanceText }}</span>
            <span v-else class="hf-figure">Saldo {{ row.balanceText ?? '—' }} · Total {{ row.productBalanceText }}</span>
            <span>{{ formatShortDateTime(row.createdAt) }} · {{ row.actor }}</span>
          </div>
        </article>
      </template>
    </AppDataTable>
    </div>
    <div v-if="hasMore" class="kardex-more">
      <p v-if="loadMoreError" data-testid="kardex-load-more-error" role="alert" class="kardex-more-error">No se pudieron cargar más movimientos.</p>
      <UButton
        data-testid="kardex-load-more" color="neutral" variant="outline" label="Cargar más"
        :loading="loadingMore" :disabled="loadingMore" @click="emit('load-more')"
      />
    </div>
  </div>
</template>

<style scoped>
.kardex-sale { position: relative; justify-self: start; min-height: 24px; padding: 0; border: 0; background: none; color: var(--hf-action); font-size: 13px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
/* Integration smoke L8: in the desktop cell the link keeps its 24px line but its hit area is 44px tall and at least
 * 44px wide («Ver T1»), like the photo ⋯ (product-images.css), so the row does not grow. */
.kardex-sale::after { content: ''; position: absolute; top: 50%; left: 50%; width: max(100%, 44px); height: 44px; transform: translate(-50%, -50%); }
.kardex-sale:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 2px; }
/* Audit M13: a touch target of 44px for the links of a phone card («Ver T4», «Ver recepción», the sale folio). */
.kardex-card .kardex-sale { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; }
.kardex { display: grid; gap: 12px; min-width: 0; }
.kardex-filters { display: flex; flex-wrap: wrap; gap: 8px; }
.kardex-chip { min-height: 32px; padding: 0 12px; border: 1px solid var(--hf-border); border-radius: 999px; background: var(--hf-surface); color: var(--hf-ink); font-size: 13px; font-weight: 500; cursor: pointer; }
.kardex-chip[aria-pressed='true'] { border-color: var(--hf-action); background: var(--hf-active-soft); color: var(--hf-heading); font-weight: 600; }
.kardex-chip:focus-visible, .kardex-toggle:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
.kardex-movement { min-width: 0; }
/* From md the table sits in the same bordered card as the stock table; phone cards keep their own. */
@media (min-width: 768px) {
  .kardex-surface { overflow: hidden; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); }
}
/* The global floors (16rem name, 7rem each) make six columns 816px wide, wider than the 760px
 * column beside the summary panel at 1440: the actor and the total sat behind a scroll. */
.kardex :deep(.hf-data-table :is(td, th)[data-slot].hf-col-primary) { width: 26%; min-width: 11rem; }
.kardex :deep(.hf-data-table .kardex-num) { min-width: 5rem; }
.kardex :deep(.hf-data-table .kardex-text) { min-width: 9rem; }
.kardex-movement.is-child { padding-left: 24px; }
.kardex-toggle { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; font-size: 14px; cursor: pointer; }
.kardex-when { color: var(--hf-muted); white-space: nowrap; }
.kardex-card { display: grid; gap: 4px; min-width: 0; padding: 16px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); }
.kardex-card.is-child { margin-left: 16px; background: var(--hf-surface-muted); }
.kardex-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.kardex-card-delta { font-weight: 600; color: var(--hf-heading); }
.kardex-card-footer { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--hf-border); color: var(--hf-muted); font-size: 13px; }
.kardex-more { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 12px; }
.kardex-more-error { margin: 0; color: var(--hf-danger); font-size: 13px; }
</style>
