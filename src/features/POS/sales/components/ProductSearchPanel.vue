<script setup lang="ts">
import { hasSalesEntryToken } from '../utils/salesEntryPortal'
import { ref, computed, nextTick } from 'vue'
import ProductSearchResults from './ProductSearchResults.vue'
import CatalogFilterBar from './catalog/CatalogFilterBar.vue'
import { filterInStock, productCountLabel as countLabel } from './catalog/catalogFilters'
import VariantPickerModal from './VariantPickerModal.vue'
import ProductDetailModal from './ProductDetailModal.vue'
import { useProductSearch } from '../composables/useProductSearch'
import type { PosCatalogItem } from '../interfaces/sale.types'

// ── Emits ─────────────────────────────────────────────────────────────────────

const emit = defineEmits<{
  'add-product': [productId: string, variantId: string | null, imageUrl: string | null]
}>()

/**
 * Optional teleport boundary marker forwarded to the nested variant modal,
 * which owns the real popup root. Absent by default, so existing consumers
 * keep their original presentation and behavior.
 */
const props = defineProps<{
  portalClass?: string
}>()

// S8 (fidelity): the exact `sales-entry-portal` token is the sale-only opt-in.
// Quotations (and every other consumer) render the panel without it, so the
// new catalog title row, the search label and the controls surface never
// appear outside the Venta workspace.
const isSaleWorkspace = computed(
  () => hasSalesEntryToken(props.portalClass),
)

// ── State ─────────────────────────────────────────────────────────────────────

const { query, items, total, isLoading, isError, isEmpty, hasQuery, categoryId, categories, totalUnfiltered, refetch } = useProductSearch()

// ── Filters (T4e S3/S4) ───────────────────────────────────────────────────────
// The category keeps writing the composable's `categoryId` (same query param
// and API as before). «Con existencias» has no API param, so it filters the
// loaded page on the client.

const activeCategory = computed(() => categoryId.value ?? null)
const inStockOnly = ref(false)
const filtersActive = computed(() => activeCategory.value !== null || inStockOnly.value)

const visibleItems = computed(() => filterInStock(items.value, inStockOnly.value))
const resultsEmpty = computed(() => isEmpty.value || (!isLoading.value && visibleItems.value.length === 0))
// With «Con existencias» the server total no longer describes the list: count what is shown.
// (`total` is read defensively: partial composable doubles in older specs omit it.)
const resultCount = computed(() =>
  inStockOnly.value ? visibleItems.value.length : ((total as typeof total | undefined)?.value ?? visibleItems.value.length),
)

function setCategory(id: string | null) {
  categoryId.value = id ?? undefined
}

function clearFilters() {
  categoryId.value = undefined
  inStockOnly.value = false
}

// Real catalog count already exposed by the composable — the title row never
// invents a prototype literal or a second query. With a filter it reads
// «14 de 103 productos» (board 06 #4) and is announced.
const productCountLabel = computed(() =>
  filtersActive.value
    ? `${resultCount.value} de ${countLabel(totalUnfiltered.value)}`
    : countLabel(totalUnfiltered.value),
)

const variantModalOpen = ref(false)
const selectedItem = ref<PosCatalogItem | null>(null)

// S12: Venta cards open the existing product detail from their image/name.
const detailOpen = ref(false)
const detailProductId = ref<string | null>(null)

function handleViewDetail(item: PosCatalogItem) {
  detailProductId.value = item.id
  detailOpen.value = true
}

// Template ref kept exposed for page-level consumers that focus the search.
// T4e S7: the panel shows no shortcut hint and owns no key handler.
const searchInputRef = ref<HTMLInputElement | { focus: () => void } | null>(null)
defineExpose({ searchInputRef })

// ── Scanner flow: the search keeps focus after an add if it had it ───────────

const rootRef = ref<HTMLElement | null>(null)
let searchHadFocus = false

function searchEl(): HTMLInputElement | null {
  return rootRef.value?.querySelector<HTMLInputElement>('input[aria-label="Buscar producto"]') ?? null
}

// Captured before the press moves focus to the card button.
function rememberSearchFocus() {
  const input = searchEl()
  searchHadFocus = input !== null && globalThis.document?.activeElement === input
}

function restoreSearchFocus() {
  if (!searchHadFocus) return
  searchHadFocus = false
  nextTick(() => searchEl()?.focus())
}

// ── Handlers ──────────────────────────────────────────────────────────────────

function handleItemSelect(item: PosCatalogItem) {
  if (item.hasVariants) {
    selectedItem.value = item
    variantModalOpen.value = true
  } else {
    emit('add-product', item.id, null, item.mainImage)
    restoreSearchFocus()
  }
}

function handleAddVariant(productId: string, variantId: string) {
  const variant = selectedItem.value?.variants.find((v) => v.id === variantId)
  const imageUrl = variant?.mainImage ?? selectedItem.value?.mainImage ?? null
  emit('add-product', productId, variantId, imageUrl)
  variantModalOpen.value = false
  selectedItem.value = null
  restoreSearchFocus()
}
</script>

<template>
  <div ref="rootRef" class="h-full flex flex-col">
    <!-- Header section (sticky) -->
    <div
      class="sticky top-0 z-10 bg-(--hf-page)/80 backdrop-blur supports-[backdrop-filter]:bg-(--hf-page)/70 border-b border-default sales-pos-catalog-controls-surface"
    >
      <div class="px-5 py-4 space-y-3.5 sales-pos-catalog-controls">
        <!-- S8 (fidelity): the accepted v0 controls title row. Sale opt-in only. -->
        <div v-if="isSaleWorkspace" class="flex items-baseline justify-between gap-3">
          <h2 class="text-sm font-semibold text-highlighted sales-pos-catalog-title">
            Catálogo de productos
          </h2>
          <span class="text-xs text-muted tabular-nums sales-pos-catalog-count" role="status">
            {{ productCountLabel }}
          </span>
        </div>
        <!-- Search input (full width). T4e S7: no «CTRL K» hint — the shortcut
             never reached this field (the global palette took it). -->
        <UInput
          :id="isSaleWorkspace ? 'sales-pos-product-search' : undefined"
          ref="searchInputRef"
          v-model="query"
          icon="i-lucide-search"
          placeholder="Nombre, SKU o código"
          aria-label="Buscar producto"
          size="lg"
          class="w-full sales-pos-catalog-search"
          :ui="{ base: 'rounded-xl' }"
        />

        <!-- T4e S3/S4: «Categoría» + frequent chips + «Con existencias» (md+);
             «Filtros» + swipeable chips + sheet (phones). -->
        <CatalogFilterBar
          class="sales-pos-categories"
          :categories="categories"
          :category-id="activeCategory"
          :in-stock-only="inStockOnly"
          :total-unfiltered="totalUnfiltered"
          :result-count="resultCount"
          :portal-class="portalClass"
          @update:category-id="setCategory"
          @update:in-stock-only="inStockOnly = $event"
          @clear="clearFilters"
        />
      </div>
    </div>

    <!-- Results (card grid) -->
    <ProductSearchResults
      :items="visibleItems"
      :is-loading="isLoading"
      :is-empty="resultsEmpty"
      :has-query="hasQuery"
      :is-error="isError"
      :composition="isSaleWorkspace"
      :filters-active="filtersActive"
      @pointerdown.capture="rememberSearchFocus"
      @retry="refetch()"
      @select="handleItemSelect"
      @view-detail="handleViewDetail"
      @clear-filters="clearFilters"
    />

    <!-- S12: catalog product detail (Venta opt-in only). -->
    <ProductDetailModal
      v-if="isSaleWorkspace && detailProductId"
      v-model:open="detailOpen"
      :product-id="detailProductId"
      :variant-id="null"
      :portal-class="portalClass"
    />

    <!-- Variant picker modal -->
    <VariantPickerModal
      v-model:open="variantModalOpen"
      :product-id="selectedItem?.id || null"
      :product-name="selectedItem?.name || ''"
      :variants="selectedItem?.variants || []"
      :portal-class="portalClass"
      @add-variant="handleAddVariant"
    />
  </div>
</template>
