<script setup lang="ts">
import '../styles/products-plain-table.css'
/**
 * ProductVariantsTable — The variants of a product, as pending rows while
 * creating and as saved rows otherwise: name with SKU and barcode under it,
 * stock, public price and the ⋮ menu. Presentational: the owner keeps the
 * values and runs every action.
 *
 * Events:
 *   update-quantity(id, value) / commit-quantity(id) — pending rows only: a
 *   saved variant's stock is read-only (O1 S1) and changes by adjustment
 *   commit-price(id, cents) — the public price was left with a new valid
 *                             amount (InlinePriceInput)
 *   action(key, id) — photos | details | packaging | edit | delete (delete is confirmed by the owner)
 *   retry() — the error state's Reintentar
 *   update-option(id, axisIndex, value) — pending rows with axes: the value typed in that axis cell
 *
 * Axes (handoff 68): with `axes`, one column per axis follows the name; each cell is the row's
 * value on that axis (`row.options`, same order), required, and editable only while pending. The
 * name column then shows the composed name, read-only.
 *
 * Slots:
 *   photo({ row }) — saved rows only: the variant's photo thumbnail (VariantImagesPopover), first column
 */
import { computed, onMounted, ref, useSlots, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import InlinePriceInput from './InlinePriceInput.vue'
import ReadOnlyStock, { STOCK_ADJUST_HINT } from './ReadOnlyStock.vue'
import type { ReservedBreakdown, StockFacts } from '../utils/stockReading'

/** Handoff 73 §5: a variant of a bulk product carries its scale, unit and texts for the reading. */
type VariantBulkFacts = Pick<
  StockFacts,
  'quantityScale' | 'displayUnit' | 'stockOnHandDisplay' | 'availableToSellDisplay' | 'reservedTotalDisplay'
>

export interface ProductVariantRow extends VariantBulkFacts {
  id: string
  label: string
  sku: string
  barcode: string
  quantity: number | undefined
  /** Handoff 73 §5: «3.000 kg» for a variant of a bulk product (never the gram integer). */
  quantityDisplay?: string
  /** Units held for restock backorders (saved rows): shown only when above 0. */
  reservedForBackorders?: number
  /** Handoff 70 §6: physical units and every reserved unit (backorders + deferred sales). */
  stockOnHand?: number
  reserved?: ReservedBreakdown
  priceCents: number
  /** Name used in the owner's delete confirmation. */
  deleteName: string
  /** Handoff 68: the value on each of the table's `axes`, in the same order. */
  options?: string[]
}

const props = defineProps<{
  rows: ProductVariantRow[]
  /** Create mode: rows are still local, so they have no photos. */
  pending: boolean
  showStock: boolean
  loading?: boolean
  /** The saved variants did not load: say so, with a retry, instead of an empty list. */
  error?: boolean
  canUpdate: boolean
  canDelete: boolean
  /** The product ships (not a service): saved rows offer «Empaque», readable without update rights. */
  packaging?: boolean
  /** D15: the product's public price, used by a variant without its own price. */
  inheritedPriceCents?: number
  /** Handoff 68: the product's axis names, in order; empty or absent for a product without axes. */
  axes?: string[]
  /** UX audit 5.5: a create was attempted, so an empty axis value now reads as an error (red). */
  showAxisErrors?: boolean
}>()

const emit = defineEmits<{
  'update-quantity': [id: string, value: number | undefined]
  'commit-quantity': [id: string]
  'commit-price': [id: string, cents: number]
  action: [key: string, id: string]
  retry: []
  'update-option': [id: string, axisIndex: number, value: string]
}>()

const slots = useSlots()

/**
 * UX audit 5.2 (system «Table side scroll»): with several axis columns the table can be wider than
 * its card. It scrolls inside the card, the clipped side fades and one line says so in words.
 */
const SCROLL_HINT_THRESHOLD = 8
const scroller = ref<HTMLElement | null>(null)
const scrolledLeft = ref(false)
const scrolledRight = ref(false)
function measureScroll() {
  const el = scroller.value
  if (!el) return
  const max = el.scrollWidth - el.clientWidth
  // Recheck N10: a few pixels of rounding (712 vs 708) is not a cut column; no fade, no hint.
  if (max <= SCROLL_HINT_THRESHOLD) {
    scrolledLeft.value = false
    scrolledRight.value = false
    return
  }
  scrolledLeft.value = el.scrollLeft > 0
  scrolledRight.value = el.scrollLeft < max - 1
}
useResizeObserver(scroller, measureScroll)
onMounted(measureScroll)
watch(() => [props.rows.length, props.axes?.length], () => queueMicrotask(measureScroll))
const showScrollHint = computed(() => scrolledLeft.value || scrolledRight.value)
/** The photo column: saved variants only (a pending one has nowhere to keep photos yet). */
const showPhoto = computed(() => !props.pending && Boolean(slots.photo))
const axisNames = computed(() => props.axes ?? [])
const hasAxes = computed(() => axisNames.value.length > 0)
const columnCount = computed(
  () => (props.showStock ? 4 : 3) + (showPhoto.value ? 1 : 0) + axisNames.value.length,
)
function axisValue(row: ProductVariantRow, index: number): string {
  return row.options?.[index] ?? ''
}
/**
 * UX audit 5.5: before a create attempt an empty value is pending, not wrong — one neutral hint names
 * the first axis still missing a value («Escribe el Color de cada variante.»).
 */
const pendingAxisHint = computed(() => {
  if (!props.pending) return null
  const index = axisNames.value.findIndex((_axis, i) => props.rows.some((row) => !axisValue(row, i).trim()))
  return index >= 0 ? `Escribe el ${axisNames.value[index]} de cada variante.` : null
})
/** Below 640px the rows stack as cards and the heading (with the stock hint) is visually hidden: say it once
 * above them (aria-hidden, since screen readers still read the heading). */
const showPhoneStockHint = computed(() => props.showStock && !props.pending && props.rows.length > 0)
const emptyText = computed(() =>
  props.pending
    ? 'Sin variantes agregadas. Usa «Agregar variante».'
    : 'Sin variantes registradas.',
)
// Only the codes a variant has, so a row never reads «SKU: — · Código: —».
function codesOf(row: ProductVariantRow): string {
  return [row.sku && `SKU: ${row.sku}`, row.barcode && `Código: ${row.barcode}`].filter(Boolean).join(' · ')
}

// Pending rows are local, so their inputs and actions are always editable.
const locked = computed(() => !props.pending && !props.canUpdate)

function actionsFor(): RowAction[] {
  return [
    ...(props.pending
      ? []
      : [{ key: 'photos', label: 'Fotos', icon: 'i-lucide-image' }]),
    { key: 'details', label: 'Más datos', icon: 'i-lucide-list-plus' },
    ...(props.packaging && !props.pending
      ? [{ key: 'packaging', label: 'Empaque', icon: 'i-lucide-package' }]
      : []),
    { key: 'edit', label: 'Editar', icon: 'i-lucide-pencil', disabled: locked.value },
    {
      key: 'delete',
      label: 'Eliminar…',
      icon: 'i-lucide-trash-2',
      destructive: true,
      disabled: !props.pending && !props.canDelete,
    },
  ]
}
</script>

<template>
  <div class="grid min-w-0 max-w-full gap-2">
  <p v-if="showScrollHint" class="hf-table-scroll-hint !m-0" data-testid="variants-scroll-hint">
    <UIcon name="i-lucide-move-horizontal" class="hf-table-scroll-hint__icon" aria-hidden="true" />
    Desplaza la tabla de lado para ver todas las columnas
  </p>
  <div
    ref="scroller"
    @scroll.passive="measureScroll"
    class="min-w-0 max-w-full overflow-x-auto rounded-md border border-default"
    :class="{ 'hf-table-fade-left': scrolledLeft, 'hf-table-fade-right': scrolledRight }"
    data-testid="product-variants-table"
  >
    <p
      v-if="pendingAxisHint"
      class="flex items-start gap-1.5 px-4 pt-3 text-xs"
      :class="showAxisErrors ? 'font-medium text-(--hf-danger)' : 'text-muted'"
      :data-tone="showAxisErrors ? 'danger' : 'muted'"
      :role="showAxisErrors ? 'alert' : undefined"
      data-testid="variant-axis-pending-hint"
    >
      <!-- Recheck N13: after a create attempt the same hint stays, in the danger tone. -->
      <UIcon
        :name="showAxisErrors ? 'i-lucide-circle-alert' : 'i-lucide-info'"
        class="mt-px size-3.5 shrink-0"
        aria-hidden="true"
      />{{ pendingAxisHint }}
    </p>
    <p
      v-if="showPhoneStockHint"
      class="px-4 pt-3 text-xs text-muted sm:hidden"
      aria-hidden="true"
      data-testid="variants-stock-hint-phone"
    >
      <span class="font-medium text-toned">Existencias</span> · {{ STOCK_ADJUST_HINT }}
    </p>
    <table
      class="hf-plain-table hf-plain-table--hover products-plain-table products-variants-table min-w-full divide-y divide-default text-sm"
      :class="{ 'products-variants-table--photos': showPhoto }"
      data-stack
    >
      <thead>
        <tr>
          <th v-if="showPhoto" class="w-[72px] px-4 py-3"><span class="sr-only">Foto</span></th>
          <th class="px-4 py-3 text-left font-semibold">
            Variante
            <span v-if="hasAxes" class="block text-xs font-normal text-muted">Se arma con los valores</span>
          </th>
          <th v-for="axis in axisNames" :key="axis" class="px-4 py-3 text-left font-semibold">{{ axis }}</th>
          <th v-if="showStock" class="px-4 py-3 text-right font-semibold">
            Existencias
            <span v-if="!pending" class="block text-xs font-normal text-muted">{{ STOCK_ADJUST_HINT }}</span>
          </th>
          <th class="px-4 py-3 text-right font-semibold">Precio público</th>
          <th class="w-16 px-4 py-3"><span class="sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <tr v-if="error && rows.length === 0">
          <td :colspan="columnCount" class="p-4">
            <EmptyState
              kind="error"
              title="No se pudieron cargar las variantes"
              action-label="Reintentar"
              :action-loading="loading"
              @action="emit('retry')"
            />
          </td>
        </tr>
        <tr v-else-if="loading">
          <td :colspan="columnCount" class="px-4 py-3 text-muted">Actualizando variantes...</td>
        </tr>
        <tr v-else-if="rows.length === 0">
          <td :colspan="columnCount" class="px-4 py-3 text-muted">{{ emptyText }}</td>
        </tr>
        <tr v-for="row in rows" :key="row.id">
          <td v-if="showPhoto" class="px-4 py-2 align-middle" data-area="photo">
            <slot name="photo" :row="row" />
          </td>
          <td class="px-4 py-3" data-area="name">
            <div class="font-semibold text-highlighted">{{ row.label }}</div>
            <div v-if="codesOf(row)" class="text-xs text-muted" data-testid="variant-codes">{{ codesOf(row) }}</div>
          </td>
          <td
            v-for="(axis, axisIndex) in axisNames"
            :key="axis"
            class="px-4 py-3"
            data-area="axis"
            :data-label="axis"
          >
            <UInput
              v-if="pending"
              :model-value="axisValue(row, axisIndex)"
              :aria-label="`${axis} de ${row.label}`"
              :aria-invalid="showAxisErrors && !axisValue(row, axisIndex).trim() ? 'true' : undefined"
              :maxlength="100"
              aria-required="true"
              class="min-w-[7rem]"
              @update:model-value="emit('update-option', row.id, axisIndex, String($event ?? ''))"
            />
            <template v-else>{{ axisValue(row, axisIndex) }}</template>
          </td>
          <td v-if="showStock" class="px-4 py-3 text-right" data-area="stock" data-label="Existencias">
            <ReadOnlyStock
              v-if="!pending"
              :value="row.quantity ?? 0"
              :display="row.quantityDisplay"
              :stock="row"
              :label="`Existencias de ${row.label}`"
              compact
              hide-hint
              data-testid="variant-stock-readonly"
            />
            <UInputNumber
              v-else
              :model-value="row.quantity"
              :min="0"
              class="ml-auto w-28"
              :disabled="locked"
              :aria-label="`Existencias de ${row.label}`"
              @update:model-value="emit('update-quantity', row.id, $event)"
              @blur="emit('commit-quantity', row.id)"
              @keyup.enter="emit('commit-quantity', row.id)"
            />
          </td>
          <td class="px-4 py-3 text-right" data-area="price" data-label="Precio público">
            <InlinePriceInput
              class="ml-auto max-w-[8rem]"
              :price-cents="row.priceCents"
              :disabled="locked"
              :label="`Precio público de ${row.label}`"
              :inherited-cents="inheritedPriceCents"
              @commit="emit('commit-price', row.id, $event)"
            />
            <p
              v-if="row.priceCents <= 0 && (inheritedPriceCents ?? 0) > 0"
              class="mt-1 text-xs text-muted"
              data-testid="variant-inherited-price"
            >Hereda del producto ({{ formatCentsMXN(inheritedPriceCents!) }})</p>
          </td>
          <td class="px-4 py-3 text-right" data-area="actions">
            <RowActionsMenu
              :actions="actionsFor()"
              :row-label="`la variante ${row.label}`"
              @select="emit('action', $event, row.id)"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  </div>
</template>
