<script setup lang="ts">
/**
 * T4e S3/S4 (board 06): catalog filters under the search.
 *
 * - md and up: «Categoría» (HfCombobox: every category with its count, search
 *   above 7), the 3 most frequent categories as toggle chips and «Con
 *   existencias»; «Limpiar» only while a filter is on.
 * - Phones: one horizontal row, «Filtros (n)» first, then every category. The
 *   row scrolls with touch, wheel and keys (overflow-x auto + snap); the last
 *   chip is clipped under an edge fade with an arrow so «there is more» is
 *   visible. «Filtros» opens the sheet with everything.
 *
 * Stateless: the panel owns `categoryId` (the same ref the search composable
 * already sends to the API) and `inStockOnly`.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import HfToggleChips from '@/core/shared/components/selection/HfToggleChips.vue'
import type { CategoryChip } from '../../api/posCatalog'
import CatalogFiltersSheet from './CatalogFiltersSheet.vue'
import { ALL_CATEGORIES, FREQUENT_CATEGORY_COUNT } from './catalogFilters'

const props = defineProps<{
  categories: readonly CategoryChip[]
  categoryId: string | null
  inStockOnly: boolean
  /** Server total for the current search without the category (not the sum of the counts). */
  allCategoriesTotal: number
  resultCount: number
  portalClass?: string
}>()

const emit = defineEmits<{
  'update:categoryId': [value: string | null]
  'update:inStockOnly': [value: boolean]
  clear: []
}>()

const activeCount = computed(() => (props.categoryId ? 1 : 0) + (props.inStockOnly ? 1 : 0))

// ── Desktop: «Categoría» ──────────────────────────────────────────────────────

const comboItems = computed(() => [
  { value: ALL_CATEGORIES, label: `Todas las categorías · ${props.allCategoriesTotal}` },
  ...props.categories.map((cat) => ({ value: cat.id, label: `${cat.name} · ${cat.count}` })),
])

function onCombo(value: string | string[] | null) {
  const picked = Array.isArray(value) ? value[0] : value
  emit('update:categoryId', !picked || picked === ALL_CATEGORIES ? null : picked)
}

// ── Toggle chips (single choice over a multi-select primitive) ───────────────

const frequentItems = computed(() =>
  props.categories.slice(0, FREQUENT_CATEGORY_COUNT).map((cat) => ({ value: cat.id, label: cat.name })),
)
const categoryModel = computed(() => (props.categoryId ? [props.categoryId] : []))

function onCategoryChips(next: string[]) {
  const fresh = next.find((value) => value !== props.categoryId)
  emit('update:categoryId', fresh ?? null)
}

const STOCK = 'in-stock'
const stockItems = [{ value: STOCK, label: 'Con existencias' }]
const stockModel = computed(() => (props.inStockOnly ? [STOCK] : []))

// ── Phone chip row ───────────────────────────────────────────────────────────

const mobileItems = computed(() => props.categories.map((cat) => ({ value: cat.id, label: cat.name })))

const scroller = ref<HTMLElement | null>(null)
// Shown until the row proves it reached its end (jsdom has no layout, so the
// default keeps the affordance; a real browser measures on mount and scroll).
const hasMoreRight = ref(true)

function measure() {
  const el = scroller.value?.querySelector<HTMLElement>('.sales-pos-chip-scroller') ?? scroller.value
  if (!el || el.scrollWidth === 0) return
  hasMoreRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
}

onMounted(measure)
watch(() => props.categories.length, () => nextTick(measure))

const sheetOpen = ref(false)
const filtersLabel = computed(() =>
  activeCount.value > 0 ? `Filtros, ${activeCount.value} ${activeCount.value === 1 ? 'activo' : 'activos'}` : 'Filtros',
)
</script>

<template>
  <div class="sales-pos-catalog-filters">
    <!-- md+: «Categoría» + 3 frequent chips + «Con existencias» + «Limpiar». -->
    <div class="hidden md:flex flex-wrap items-center gap-2" data-testid="catalog-filters-desktop">
      <div v-if="categories.length > 0" class="w-64 shrink-0 sales-pos-category-select" :class="{ 'is-active': !!categoryId }">
        <HfCombobox
          :items="comboItems"
          :model-value="categoryId ?? ALL_CATEGORIES"
          label="Categoría"
          placeholder="Categoría: Todas"
          :search-threshold="7"
          @update:model-value="onCombo"
        />
      </div>
      <HfToggleChips
        v-if="frequentItems.length > 0"
        :items="frequentItems"
        :model-value="categoryModel"
        label="Categorías frecuentes"
        data-testid="catalog-frequent-categories"
        @update:model-value="onCategoryChips"
      />
      <HfToggleChips
        :items="stockItems"
        :model-value="stockModel"
        label="Disponibilidad"
        data-testid="catalog-stock-toggle"
        @update:model-value="emit('update:inStockOnly', $event.length > 0)"
      />
      <UButton
        v-if="activeCount > 0"
        color="neutral"
        variant="outline"
        size="sm"
        icon="i-lucide-x"
        data-testid="catalog-filters-clear"
        @click="emit('clear')"
      >
        Limpiar
      </UButton>
    </div>

    <!-- Phones: «Filtros» first, then a swipeable row of categories with a visible «more». -->
    <div ref="scroller" class="relative md:hidden sales-pos-chip-row">
      <div
        class="sales-pos-chip-scroller"
        data-testid="catalog-mobile-chips"
        role="group"
        aria-label="Filtros del catálogo"
        @scroll.passive="measure"
      >
        <button
          type="button"
          class="hf-toggle-chip sales-pos-filters-trigger"
          :class="{ 'is-active': activeCount > 0 }"
          aria-haspopup="dialog"
          :aria-expanded="sheetOpen"
          :aria-label="filtersLabel"
          data-testid="catalog-filters-trigger"
          @click="sheetOpen = true"
        >
          <UIcon name="i-lucide-sliders-horizontal" class="size-4" aria-hidden="true" />
          Filtros
          <span v-if="activeCount > 0" class="sales-pos-filters-count" aria-hidden="true">{{ activeCount }}</span>
        </button>
        <HfToggleChips
          v-if="mobileItems.length > 0"
          :items="mobileItems"
          :model-value="categoryModel"
          label="Categorías"
          class="sales-pos-chip-group"
          @update:model-value="onCategoryChips"
        />
      </div>
      <span
        v-show="hasMoreRight"
        class="sales-pos-chip-fade"
        aria-hidden="true"
        data-testid="catalog-mobile-fade"
      >
        <UIcon name="i-lucide-chevron-right" class="size-4" />
      </span>
    </div>

    <CatalogFiltersSheet
      v-model:open="sheetOpen"
      :categories="categories"
      :category-id="categoryId"
      :in-stock-only="inStockOnly"
      :result-count="resultCount"
      :active-count="activeCount"
      :portal-class="portalClass"
      @update:category-id="emit('update:categoryId', $event)"
      @update:in-stock-only="emit('update:inStockOnly', $event)"
      @clear="emit('clear')"
    />
  </div>
</template>

<style scoped>
/* Selected category: the trigger fills like a pressed chip (board 06 «botón relleno»). */
.sales-pos-category-select.is-active :deep(.hf-combobox__trigger) {
  border-color: var(--hf-active);
  background: var(--hf-active-soft);
  color: var(--hf-active);
}

/* Phone row: native touch scroll (no hidden JS), proximity snap, no wrap.
   The scrollbar track is hidden; the fade + arrow below is the affordance. */
.sales-pos-chip-scroller {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scroll-padding-inline: 0.25rem;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* Room so the last chip can scroll fully out from under the fade. */
  padding-right: 2.5rem;
}
.sales-pos-chip-scroller::-webkit-scrollbar {
  display: none;
}
.sales-pos-chip-scroller :deep(.hf-toggle-chips) {
  flex-wrap: nowrap;
}
.sales-pos-chip-scroller :deep(.hf-toggle-chip),
.sales-pos-filters-trigger {
  flex: none;
  min-height: 44px;
  white-space: nowrap;
  scroll-snap-align: start;
}
.sales-pos-filters-trigger.is-active {
  border-color: var(--hf-active);
  background: var(--hf-active-soft);
  color: var(--hf-active);
  font-weight: 600;
}
.sales-pos-filters-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 0.375rem;
  border-radius: 999px;
  background: var(--hf-active);
  color: var(--hf-on-action);
  font-size: 12px;
  font-weight: 600;
}

/* Edge fade over the clipped last chip; taps pass through to the row. */
.sales-pos-chip-fade {
  position: absolute;
  inset-block: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  width: 3rem;
  padding-right: 0.25rem;
  pointer-events: none;
  color: var(--hf-muted);
  background: linear-gradient(to right, transparent, var(--hf-page) 70%);
}
</style>
