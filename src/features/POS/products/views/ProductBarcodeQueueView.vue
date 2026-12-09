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
import { computed, nextTick, ref, watch } from 'vue'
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
  overallRemaining,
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

/**
 * UX audit 1.2 and 1.8: «132 productos sin código» without filters; with a filter the count is what
 * matches, never a «Faltan 0» that reads as done, plus the overall total when it is known.
 */
const progressLabel = computed(() => {
  const n = remaining.value
  const parts: string[] = []
  if (filtersActive.value) {
    parts.push(`${n} ${n === 1 ? 'coincide' : 'coinciden'} con los filtros`)
    if (overallRemaining.value !== null) parts.push(`faltan ${overallRemaining.value} en total`)
  } else {
    parts.push(`${n} ${n === 1 ? 'producto' : 'productos'} sin código`)
  }
  if (assignedCount.value > 0) {
    parts.push(`${assignedCount.value} ${assignedCount.value === 1 ? 'asignado' : 'asignados'} en esta sesión`)
  }
  return parts.join(' · ')
})

/** UX audit 1.3: the queue loads 50 lines at a time; say so instead of cutting the list silently. */
const truncationLabel = computed(() =>
  rows.value.length > 0 && rows.value.length < remaining.value
    ? `Mostrando ${rows.value.length} de ${remaining.value}. Al terminar estos se cargan los siguientes.`
    : null,
)

const scanCode = ref('')
const captureDisabled = computed(() => isLoading.value || rows.value.length === 0 || undoing.value)

/** UX audit 1.4: a disabled capture always says why. */
const disabledReason = computed(() => {
  if (isLoading.value || isError.value || undoing.value || rows.value.length > 0) return null
  if (filtersActive.value) return 'No hay producto resaltado: limpia la búsqueda o elige otra categoría.'
  return null
})

/** UX audit 1.5: one fixed feedback place under the field, with a tone. */
const feedback = computed<{ tone: 'danger' | 'success' | 'muted'; text: string } | null>(() => {
  if (errorMessage.value) return { tone: 'danger', text: errorMessage.value }
  if (lastMessage.value) return { tone: 'success', text: lastMessage.value }
  if (disabledReason.value) return { tone: 'muted', text: disabledReason.value }
  return null
})

const FEEDBACK_ICON = {
  danger: 'i-lucide-circle-alert',
  success: 'i-lucide-circle-check',
  muted: 'i-lucide-info',
} as const

function focusCapture() {
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Código escaneado"]')
    input?.focus()
  })
}

/**
 * UX audit 1.1: focus() on a disabled input does nothing, so the capture takes the focus when it
 * becomes usable (the queue arrived), unless the user is already typing somewhere else.
 */
watch(
  captureDisabled,
  (disabled) => {
    if (disabled) return
    const active = document.activeElement
    if (active && active !== document.body && active.id !== 'barcode-capture') return
    focusCapture()
  },
  { immediate: true, flush: 'post' },
)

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

    <section
      class="barcode-queue-surface w-full min-w-0 max-w-full rounded-(--hf-radius-card) border border-(--hf-border) bg-(--hf-surface) shadow-sm"
      aria-label="Carga de códigos"
    >
      <!-- Scanner field (system «Campo de captura por escáner»): sticky, feedback in a fixed place under it. -->
      <div
        data-testid="barcode-capture-block"
        class="sticky -top-4 z-10 flex flex-col gap-1 sm:-top-6 rounded-t-(--hf-radius-card) border-b border-(--hf-border) bg-(--hf-surface) px-3 pt-3 pb-1 sm:px-4 sm:pt-4"
      >
        <!-- Recheck N9: below sm the actions are 44px icon buttons on the field's row (labels stay for
             screen readers), so the sticky block stays short. -->
        <div class="flex flex-row items-end gap-2 md:gap-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <label for="barcode-capture" class="text-sm font-medium text-highlighted">Código escaneado</label>
            <UInput
              id="barcode-capture"
              v-model="scanCode"
              icon="i-lucide-scan-barcode"
              size="lg"
              placeholder="Escanea el código"
              aria-label="Código escaneado"
              aria-describedby="barcode-capture-feedback"
              autocomplete="off"
              class="w-full"
              :color="feedback?.tone === 'danger' ? 'error' : undefined"
              :highlight="feedback?.tone === 'danger'"
              :aria-invalid="feedback?.tone === 'danger' ? 'true' : undefined"
              :disabled="captureDisabled"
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
              class="min-h-(--hf-control-height) min-w-(--hf-control-height) justify-center"
              :disabled="rows.length < 2"
              @click="handleSkip"
            ><span class="max-sm:sr-only">Saltar</span></UButton>
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              icon="i-lucide-undo-2"
              size="lg"
              class="min-h-(--hf-control-height) min-w-(--hf-control-height) justify-center"
              :disabled="!canUndo"
              :loading="undoing"
              @click="handleUndo"
            ><span class="max-sm:sr-only">Deshacer</span></UButton>
          </div>
        </div>

        <div
          id="barcode-capture-feedback"
          data-testid="barcode-capture-feedback"
          class="barcode-feedback flex min-h-10 items-start gap-1.5 py-2 text-sm"
          :data-tone="feedback?.tone ?? 'none'"
        >
          <template v-if="feedback">
            <UIcon :name="FEEDBACK_ICON[feedback.tone]" class="barcode-feedback__icon mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p :role="feedback.tone === 'danger' ? 'alert' : 'status'">{{ feedback.text }}</p>
          </template>
        </div>
      </div>

      <div class="flex w-full min-w-0 flex-col gap-3 px-3 py-3 sm:px-4 sm:py-4">
        <p
          class="text-sm font-medium text-highlighted tabular-nums"
          role="status"
          aria-live="polite"
          data-testid="barcode-queue-progress"
        >
          {{ progressLabel }}
        </p>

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

        <p v-if="truncationLabel" class="text-[0.8125rem] text-muted tabular-nums">{{ truncationLabel }}</p>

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
        <!-- One list with hairlines (no card per row); the target row is tinted, its label on its own line on phones. -->
        <ul
          v-else
          class="-mx-3 flex flex-col divide-y divide-(--hf-border) border-y border-(--hf-border) sm:mx-0 sm:rounded-(--hf-radius-card) sm:border"
          aria-label="Productos sin código"
        >
          <li v-for="line in rows" :key="barcodeLineKey(line)">
            <button
              type="button"
              data-testid="barcode-queue-row"
              class="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--hf-focus)"
              :class="isHighlighted(line) ? 'bg-(--hf-active-soft)' : 'hover:bg-(--hf-surface-muted)'"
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
                <span class="text-sm font-semibold break-words" :class="isHighlighted(line) ? 'text-(--hf-active)' : 'text-highlighted'">
                  {{ line.name }}<template v-if="line.variantName"> · {{ line.variantName }}</template>
                </span>
                <span class="text-xs text-muted">
                  {{ line.sku ? `SKU ${line.sku}` : 'Sin SKU' }}<template v-if="line.categoryName"> · {{ line.categoryName }}</template>
                </span>
                <span v-if="isPending(line)" class="text-xs text-muted sm:hidden">Guardando…</span>
                <span v-else-if="isHighlighted(line)" class="text-xs font-semibold text-(--hf-active) sm:hidden">Siguiente escaneo</span>
              </span>
              <span v-if="isPending(line)" class="hidden shrink-0 text-xs text-muted sm:inline" aria-hidden="true">Guardando…</span>
              <span v-else-if="isHighlighted(line)" class="hidden shrink-0 text-xs font-semibold text-(--hf-active) sm:inline" aria-hidden="true">Siguiente escaneo</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<style scoped>
.barcode-feedback[data-tone='danger'] {
  color: var(--hf-danger);
  font-weight: 500;
}

.barcode-feedback[data-tone='success'] {
  color: var(--hf-success);
  font-weight: 500;
}

.barcode-feedback[data-tone='muted'] {
  color: var(--hf-muted);
}
</style>
