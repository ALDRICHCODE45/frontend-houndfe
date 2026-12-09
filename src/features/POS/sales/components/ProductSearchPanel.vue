<script setup lang="ts">
import { hasSalesEntryToken } from '../utils/salesEntryPortal'
import { ref, computed, nextTick } from 'vue'
import ProductSearchResults from './ProductSearchResults.vue'
import CatalogFilterBar from './catalog/CatalogFilterBar.vue'
import { productCountLabel as countLabel } from './catalog/catalogFilters'
import VariantPickerModal from './VariantPickerModal.vue'
import ProductDetailModal from './ProductDetailModal.vue'
import BarcodeAssignAction from './BarcodeAssignAction.vue'
import { useProductSearch } from '../composables/useProductSearch'
import { resolvePosCatalogCode, usePosCodeScan, type PosCodeMatch } from '../composables/usePosCodeScan'
import { LOOKUP_FAILED_MESSAGE, lookupPosProduct } from '../utils/posProductLookup'
import { fetchPosCatalog } from '../api/posCatalog'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { saleApi } from '../api/sale.api'
import type { PosCatalogItem } from '../interfaces/sale.types'
import { bulkTargetOf, type BulkAddTarget } from './bulk/bulkTarget'

// ── Emits ─────────────────────────────────────────────────────────────────────

const emit = defineEmits<{
  'add-product': [productId: string, variantId: string | null, imageUrl: string | null]
  /** bulk-selling T2 (handoff 73 §9.1): a bulk product asks how much (Peso / Monto / Presentación). */
  'add-bulk-product': [target: BulkAddTarget]
  /** bulk-selling T2: a scanned presentation code adds one package of that presentation. */
  'add-presentation': [productId: string, variantId: string | null, presentationId: string]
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

const search = useProductSearch()
const { query, items, isLoading, isError, isEmpty, hasQuery, categoryId, categories, totalUnfiltered, refetch } = search

// ── Filters (T4e S3/S4, T4j) ────────────────────────────────────────────────
// The category keeps writing the composable's `categoryId` (same query param
// and API as before). «Con existencias» writes `inStockOnly`, which the
// composable sends as `inStock=true`: the server filters, the list and the
// count come back as-is. Fields added by T4j are read defensively because
// partial composable doubles in older specs omit them.

const inStockOnly = search.inStockOnly ?? ref(false)
const allCategoriesTotal = computed(() => search.allCategoriesTotal?.value ?? totalUnfiltered.value)

const activeCategory = computed(() => categoryId.value ?? null)
const filtersActive = computed(() => activeCategory.value !== null || inStockOnly.value)

const resultCount = computed(() => search.total?.value ?? items.value.length)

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
// VENTAS-21: a typed search narrows the catalog too («1 de 103 productos»).
const productCountLabel = computed(() =>
  filtersActive.value || hasQuery.value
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
// T4e S7: the panel shows no shortcut hint and no Ctrl/⌘ K handler. Its only
// key handler is the scanner's Enter (pos-barcode-scan T1, below).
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
    return
  }
  // bulk-selling T2: a bulk product never adds «1» (that would be 1 gram): it asks how much.
  const bulk = bulkTargetOf(item)
  if (bulk) emit('add-bulk-product', bulk)
  else emit('add-product', item.id, null, item.mainImage)
  restoreSearchFocus()
}

// bulk-selling (verify item 1, L1, handoff 73 §5.2): a scanned product whose search row says
// `soldInBulk: false` adds at once. Otherwise the visible card, or the POS product (cached, see
// posProductLookup), decides: bulk asks how much. A failed lookup never adds (1 g) and asks to retry.
// Every scan outcome is handled in scan order, behind any lookup still pending.
let scanQueue: Promise<void> = Promise.resolve()
function inScanOrder(step: () => void | Promise<void>) {
  scanQueue = scanQueue.then(step, step)
}

async function scannedProduct(productId: string, known?: PosCatalogItem): Promise<PosCatalogItem | null | 'failed'> {
  if (known) return known
  const card = items.value.find((i) => i.id === productId)
  if (card) return card
  const lookup = await lookupPosProduct(productId)
  return lookup.ok ? lookup.item : 'failed'
}

async function emitScannedAdd(match: Extract<PosCodeMatch, { kind: 'add' }>) {
  const { productId, variantId } = match
  if (match.soldInBulk === false && !match.item) {
    emit('add-product', productId, variantId, imageOf(productId, variantId))
    keepSearchFocus()
    return
  }
  const product = await scannedProduct(productId, match.item)
  if (product === 'failed') {
    setScanNotice(LOOKUP_FAILED_MESSAGE)
    return
  }
  const bulk = product ? bulkTargetOf(product, variantId) : null
  if (bulk) emit('add-bulk-product', bulk)
  else emit('add-product', productId, variantId, product?.mainImage ? imageOfItem(product, variantId) : imageOf(productId, variantId))
  keepSearchFocus()
}

function imageOfItem(product: PosCatalogItem, variantId: string | null): string | null {
  const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined
  return variant?.mainImage ?? product.mainImage ?? null
}

// Handoff 73 §5.1: without read:Product (no GET /search) the code goes through the POS catalog.
// Read per scan; without an auth store (isolated mounts) the scan keeps GET /search.
function canSearchProducts(): boolean {
  try {
    return useAuthStore().userCan('read', 'Product')
  } catch {
    return true
  }
}
async function resolveThroughPosCatalog(code: string): Promise<PosCodeMatch> {
  const response = await fetchPosCatalog({ q: code, limit: 10 })
  return resolvePosCatalogCode(code, response?.items ?? [])
}

// ── Scanner Enter (pos-barcode-scan T1, S1–S4) ───────────────────────────────
// Enter resolves the typed code through GET /search `exact` (usePosCodeScan).
// Only an exact product match adds; a name search never adds the first card.

const scanNotice = ref<string | null>(null)
// barcode-assignment T2 (S2): the code of the last «No encontramos ese código», offered to
// «Asignar a un producto» (shown only with the assign permission). Cleared with the notice.
const notFoundCode = ref<string | null>(null)

function setScanNotice(message: string | null, code: string | null = null) {
  scanNotice.value = message
  notFoundCode.value = code
}

function imageOf(productId: string, variantId: string | null): string | null {
  const card = items.value.find((i) => i.id === productId)
  if (!card) return null
  const variant = variantId ? card.variants.find((v) => v.id === variantId) : undefined
  return variant?.mainImage ?? card.mainImage ?? null
}

function keepSearchFocus() {
  nextTick(() => {
    const input = searchEl()
    const active = globalThis.document?.activeElement
    if (input && (!active || active === input || active === globalThis.document.body)) input.focus()
  })
}

async function openVariantPickerFor(productId: string) {
  const card = items.value.find((i) => i.id === productId && i.hasVariants)
  let product: PosCatalogItem | null = card ?? null
  if (!product) {
    try {
      product = await saleApi.getProductDetail(productId)
    } catch {
      setScanNotice('No se pudo abrir el producto para elegir la variante.')
      return
    }
  }
  selectedItem.value = product
  searchHadFocus = true
  variantModalOpen.value = true
}

function handleScanMatch(match: PosCodeMatch, code: string) {
  inScanOrder(() => applyScanMatch(match, code))
}

async function applyScanMatch(match: PosCodeMatch, code: string) {
  switch (match.kind) {
    case 'add':
      setScanNotice(null)
      await emitScannedAdd(match)
      break
    case 'add-presentation':
      setScanNotice(null)
      emit('add-presentation', match.productId, match.variantId, match.presentationId)
      keepSearchFocus()
      break
    case 'pick-variant':
      setScanNotice(null)
      void openVariantPickerFor(match.productId)
      break
    case 'not-addable':
      setScanNotice(
        match.outOfStock
          ? `No se puede agregar «${match.title}»: sin existencias.`
          : `No se puede agregar «${match.title}» a la venta.`,
      )
      break
    case 'not-found':
      // UX audit 2.1: one message of its own for codes (no red notice plus the generic «Ningún resultado»).
      setScanNotice(null, code)
      break
    case 'error':
      setScanNotice('No se pudo buscar el código. Intenta de nuevo.')
      break
  }
}

// barcode-assignment T2 (S2): the code is now on the chosen product/variant → add it like a scan,
// drop the code from the search and put the cursor back for the next scan.
function handleBarcodeAssigned(productId: string, variantId: string | null, imageUrl: string | null) {
  const code = notFoundCode.value
  setScanNotice(null)
  if (code !== null && query.value.trim() === code) query.value = ''
  // bulk-selling: the product may be bulk, so it goes through the same check as a scan.
  inScanOrder(async () => {
    const product = await scannedProduct(productId)
    if (product === 'failed') {
      setScanNotice(LOOKUP_FAILED_MESSAGE)
      return
    }
    const bulk = product ? bulkTargetOf(product, variantId) : null
    if (bulk) emit('add-bulk-product', bulk)
    else emit('add-product', productId, variantId, imageUrl)
    nextTick(() => searchEl()?.focus())
  })
}

const codeScan = usePosCodeScan(query, {
  onMatch: handleScanMatch,
  resolve: () => (canSearchProducts() ? null : resolveThroughPosCatalog),
})

function handleSearchEnter(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  if (codeScan.submit()) setScanNotice(null)
}

function handleAddVariant(productId: string, variantId: string) {
  const variant = selectedItem.value?.variants.find((v) => v.id === variantId)
  const imageUrl = variant?.mainImage ?? selectedItem.value?.mainImage ?? null
  const bulk = selectedItem.value ? bulkTargetOf(selectedItem.value, variantId) : null
  if (bulk) emit('add-bulk-product', bulk)
  else emit('add-product', productId, variantId, imageUrl)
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
          @keydown.enter="handleSearchEnter"
          @update:model-value="setScanNotice(null)"
        />
        <p
          v-if="scanNotice"
          class="text-sm text-error sales-pos-scan-notice"
          role="status"
          aria-live="polite"
        >
          {{ scanNotice }}
        </p>
        <!-- UX audit 2.1: the unknown-code state. «Asignar a un producto» renders nothing without the
             assign permission (barcode-assignment T2). -->
        <div
          v-if="notFoundCode"
          class="flex flex-col gap-2 rounded-(--hf-radius-card) border border-(--hf-border) bg-(--hf-surface) p-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="pos-code-not-found"
        >
          <p class="flex min-w-0 items-start gap-2 text-sm text-highlighted" role="status" aria-live="polite">
            <UIcon name="i-lucide-scan-barcode" class="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
            <span class="min-w-0 break-words">El código «{{ notFoundCode }}» no está en ningún producto.</span>
          </p>
          <BarcodeAssignAction
            :code="notFoundCode"
            :portal-class="portalClass"
            class="shrink-0"
            @assigned="handleBarcodeAssigned"
          />
        </div>

        <!-- T4e S3/S4: «Categoría» + frequent chips + «Con existencias» (md+);
             «Filtros» + swipeable chips + sheet (phones). -->
        <CatalogFilterBar
          class="sales-pos-categories"
          :categories="categories"
          :category-id="activeCategory"
          :in-stock-only="inStockOnly"
          :all-categories-total="allCategoriesTotal"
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
      :items="items"
      :is-loading="isLoading"
      :is-empty="isEmpty"
      :has-query="hasQuery"
      :is-error="isError"
      :composition="isSaleWorkspace"
      :filters-active="filtersActive"
      :code-not-found="!!notFoundCode"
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
      :display-unit="selectedItem?.soldInBulk ? (selectedItem.displayUnit ?? 'kg') : null"
      :quantity-scale="selectedItem?.quantityScale ?? null"
      :portal-class="portalClass"
      @add-variant="handleAddVariant"
    />
  </div>
</template>
