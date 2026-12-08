<script setup lang="ts">
/**
 * ODD barcode-assignment T3 (S3, S4) — «Cargar códigos de barras».
 *
 * The lines (products without variants, and variants) that still lack a barcode. The highlighted
 * row receives the next scan typed into «Código escaneado» (a scanner types the code and Enter);
 * the code is saved, the row leaves and the next one is highlighted. «Saltar» moves on without
 * saving, «Deshacer» removes the last code. Route guarded by read:Product AND
 * (update:ProductBarcode OR update:Product). Rows are buttons with aria-pressed: no checkboxes.
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useQuery } from '@tanstack/vue-query'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productApi } from '../api/product.api'
import { barcodeLineKey, useBarcodeQueue } from '../composables/useBarcodeQueue'
import type { BarcodeQueueItem } from '../api/product-barcode.api'
import '../styles/products-visual.css'

const ALL_CATEGORIES = 'all'

const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)

const searchTerm = ref('')
const debouncedSearch = refDebounced(searchTerm, 300)
const categoryValue = ref<string>(ALL_CATEGORIES)
const categoryId = computed(() => (categoryValue.value === ALL_CATEGORIES ? null : categoryValue.value))

const { data: categories } = useQuery({
  queryKey: computed(() => productQueryKeys.categories(tenantId.value)),
  queryFn: productApi.getCategories,
  refetchOnWindowFocus: false,
})

const categoryItems = computed(() => [
  { label: 'Todas las categorías', value: ALL_CATEGORIES },
  ...(categories.value ?? []).map((c) => ({ label: c.name, value: c.id })),
])

const queue = useBarcodeQueue({ search: debouncedSearch, categoryId })
const {
  rows,
  remaining,
  assignedCount,
  highlightKey,
  pending,
  errorMessage,
  lastMessage,
  isLoading,
  isError,
  isEmpty,
  canUndo,
  undoing,
} = queue

const filtersActive = computed(() => debouncedSearch.value.trim() !== '' || categoryId.value !== null)

const progressLabel = computed(() => {
  const left = `Faltan ${remaining.value} sin código`
  if (assignedCount.value === 0) return left
  return `${left} · ${assignedCount.value} ${assignedCount.value === 1 ? 'asignado' : 'asignados'} en esta sesión`
})

const scanCode = ref('')

function focusCapture() {
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Código escaneado"]')
    input?.focus()
  })
}

onMounted(focusCapture)

function handleScanEnter(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  // An ignored (busy) scan is cleared too, so it never sticks to the next code.
  if (queue.submitScan(scanCode.value) !== 'none') scanCode.value = ''
}

function selectRow(line: BarcodeQueueItem) {
  queue.highlight(line)
  focusCapture()
}

function handleSkip() {
  queue.skip()
  focusCapture()
}

async function handleUndo() {
  await queue.undo()
  focusCapture()
}

function isHighlighted(line: BarcodeQueueItem) {
  return barcodeLineKey(line) === highlightKey.value
}

function isPending(line: BarcodeQueueItem) {
  return pending.value.has(barcodeLineKey(line))
}

const brokenImages = ref(new Set<string>())
function markBroken(line: BarcodeQueueItem) {
  brokenImages.value = new Set(brokenImages.value).add(barcodeLineKey(line))
}

function clearFilters() {
  searchTerm.value = ''
  categoryValue.value = ALL_CATEGORIES
}
</script>

<template>
  <div class="hf-theme hf-ui products-visual flex w-full min-w-0 flex-col gap-6 md:px-10">
    <header class="hf-page-header">
      <UButton
        to="/pos/products"
        color="neutral"
        variant="link"
        icon="i-lucide-arrow-left"
        class="self-start px-0"
      >
        Productos
      </UButton>
      <h1 class="hf-page-title">Cargar códigos de barras</h1>
      <p class="hf-page-subtitle">
        Escanea el código del producto resaltado. Se guarda y pasa al siguiente.
      </p>
    </header>

    <UCard class="hf-table-surface w-full min-w-0 max-w-full shadow-sm" :ui="{ body: 'p-0 sm:p-0' }">
      <div class="flex w-full min-w-0 flex-col gap-4 px-3 py-3 sm:px-4 sm:py-4">
        <!-- Capture: the scanner types into this field and presses Enter. -->
        <div class="flex flex-col gap-3 md:flex-row md:items-end">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <label for="barcode-capture" class="text-sm font-medium text-highlighted">Código escaneado</label>
            <UInput
              id="barcode-capture"
              v-model="scanCode"
              icon="i-lucide-scan-barcode"
              size="lg"
              placeholder="Escanea aquí el código del producto resaltado"
              aria-label="Código escaneado"
              autocomplete="off"
              class="w-full"
              :disabled="isLoading || rows.length === 0 || undoing"
              @keydown.enter="handleScanEnter"
            />
          </div>
          <div class="flex gap-2">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              icon="i-lucide-skip-forward"
              size="lg"
              :disabled="rows.length < 2"
              @click="handleSkip"
            >Saltar</UButton>
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              icon="i-lucide-undo-2"
              size="lg"
              :disabled="!canUndo"
              :loading="undoing"
              @click="handleUndo"
            >Deshacer</UButton>
          </div>
        </div>

        <p class="text-sm font-medium text-highlighted tabular-nums" role="status" aria-live="polite">
          {{ progressLabel }}
        </p>
        <p v-if="errorMessage" class="text-sm text-error" role="alert">{{ errorMessage }}</p>
        <p v-else-if="lastMessage" class="text-sm text-muted" role="status">{{ lastMessage }}</p>

        <!-- Filters -->
        <div class="flex flex-col gap-2 md:flex-row">
          <UInput
            v-model="searchTerm"
            icon="i-lucide-search"
            placeholder="Nombre, variante o SKU"
            aria-label="Buscar producto sin código"
            class="w-full md:max-w-sm"
          />
          <USelect
            v-model="categoryValue"
            :items="categoryItems"
            aria-label="Categoría"
            class="w-full md:w-60"
            :ui="{ content: 'hf-theme hf-ui hf-shell-products-portal' }"
          />
        </div>

        <!-- List -->
        <p v-if="isLoading" class="py-6 text-center text-sm text-muted" role="status">Cargando productos…</p>
        <EmptyState
          v-else-if="isError"
          kind="error"
          title="No se pudo cargar la lista"
          action-label="Reintentar"
          @action="queue.refetch()"
        />
        <EmptyState
          v-else-if="isEmpty && filtersActive"
          kind="no-match"
          title="No hay productos sin código con estos filtros"
          action-label="Limpiar filtros"
          @action="clearFilters"
        />
        <EmptyState
          v-else-if="isEmpty"
          kind="empty"
          icon="i-lucide-badge-check"
          title="Todos los productos tienen código de barras"
          description="Cuando haya productos o variantes sin código aparecerán aquí."
        />
        <ul v-else class="flex flex-col gap-2" aria-label="Productos sin código">
          <li v-for="line in rows" :key="barcodeLineKey(line)">
            <button
              type="button"
              data-testid="barcode-queue-row"
              class="flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hf-focus)"
              :class="
                isHighlighted(line)
                  ? 'border-(--hf-active) bg-(--hf-active-soft)'
                  : 'border-(--hf-border) hover:bg-(--hf-surface-muted)'
              "
              :aria-pressed="isHighlighted(line) ? 'true' : 'false'"
              :aria-busy="isPending(line) ? 'true' : undefined"
              @click="selectRow(line)"
            >
              <img
                v-if="line.imageUrl && !brokenImages.has(barcodeLineKey(line))"
                :src="line.imageUrl"
                alt=""
                class="size-10 shrink-0 rounded-md object-cover"
                @error="markBroken(line)"
              />
              <span v-else class="flex size-10 shrink-0 items-center justify-center rounded-md bg-(--hf-surface-muted)" aria-hidden="true">
                <UIcon name="i-lucide-package" class="size-5 text-muted" />
              </span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium" :class="isHighlighted(line) ? 'text-(--hf-active)' : 'text-highlighted'">
                  {{ line.name }}<template v-if="line.variantName"> · {{ line.variantName }}</template>
                </span>
                <span class="truncate text-xs text-muted">
                  {{ line.sku ? `SKU ${line.sku}` : 'Sin SKU' }}<template v-if="line.categoryName"> · {{ line.categoryName }}</template>
                </span>
              </span>
              <span v-if="isPending(line)" class="text-xs text-muted">Guardando…</span>
              <span v-else-if="isHighlighted(line)" class="text-xs font-semibold text-(--hf-active)">Siguiente escaneo</span>
            </button>
          </li>
        </ul>
      </div>
    </UCard>
  </div>
</template>
