<script setup lang="ts">
/**
 * ODD barcode-assignment T2 (S2, S4) — «Asignar a un producto» under «No encontramos ese código».
 *
 * Shown only with read:Product AND (update:ProductBarcode OR update:Product) (never by role).
 * Opens a picker over the same POS catalog search the panel uses: pick the product, or the variant
 * when it has variants (radio cards, no checkboxes). Confirm → PATCH the code on that line → emit
 * `assigned` so the panel adds it with its add-product event. Any error (409 BARCODE_IN_USE with
 * the owner, format, wrong target) is shown in Spanish and nothing changes.
 */
import { computed, ref, watch } from 'vue'
import { watchDebounced } from '@vueuse/core'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { canAssignBarcodes } from '@/features/POS/products/authorization/barcode-assign-access'
import { productBarcodeApi } from '@/features/POS/products/api/product-barcode.api'
import { barcodeAssignErrorMessage } from '@/features/POS/products/utils/barcodeAssignErrors'
import { fetchPosCatalog } from '../api/posCatalog'
import type { PosCatalogItem } from '../interfaces/sale.types'

const props = defineProps<{
  code: string
  portalClass?: string
}>()

const emit = defineEmits<{
  assigned: [productId: string, variantId: string | null, imageUrl: string | null]
}>()

const authStore = useAuthStore()
const canAssign = computed(() => canAssignBarcodes((action, subject) => authStore.userCan(action, subject)))

const RESULT_LIMIT = 6

const open = ref(false)
const term = ref('')
const results = ref<PosCatalogItem[]>([])
const searching = ref(false)
const searchFailed = ref(false)
const productId = ref<string | null>(null)
const variantId = ref<string | null>(null)
const saving = ref(false)
const errorMessage = ref<string | null>(null)
let searchSeq = 0

const product = computed(() => results.value.find((item) => item.id === productId.value) ?? null)
const variant = computed(() => product.value?.variants.find((v) => v.id === variantId.value) ?? null)
const ready = computed(() => !!product.value && (!product.value.hasVariants || !!variant.value))
const currentCode = computed(() => (product.value?.hasVariants ? variant.value?.barcode : product.value?.barcode) ?? null)

function describe(sku: string | null, barcode: string | null): string {
  return [sku ? `SKU ${sku}` : null, barcode ? `Código ${barcode}` : 'Sin código'].filter(Boolean).join(' · ')
}

const productItems = computed<HfRadioCardItem[]>(() =>
  results.value.map((item) => ({
    value: item.id,
    label: item.name,
    description: item.hasVariants
      ? `${item.variants.length} ${item.variants.length === 1 ? 'variante' : 'variantes'}`
      : describe(item.sku, item.barcode),
  })),
)

const variantItems = computed<HfRadioCardItem[]>(() =>
  (product.value?.variants ?? []).map((v) => ({ value: v.id, label: v.name, description: describe(v.sku, v.barcode) })),
)

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))

function openPicker() {
  term.value = ''
  results.value = []
  productId.value = null
  variantId.value = null
  errorMessage.value = null
  searchFailed.value = false
  open.value = true
}

async function search(value: string) {
  const q = value.trim()
  const seq = ++searchSeq
  if (!q) {
    results.value = []
    searching.value = false
    return
  }
  searching.value = true
  searchFailed.value = false
  try {
    const response = await fetchPosCatalog({ q, limit: RESULT_LIMIT, offset: 0 })
    if (seq !== searchSeq) return
    results.value = response.items
  } catch {
    if (seq !== searchSeq) return
    results.value = []
    searchFailed.value = true
  } finally {
    if (seq === searchSeq) searching.value = false
  }
}

watchDebounced(term, (value) => void search(value), { debounce: 250 })

watch(productId, () => {
  variantId.value = null
  errorMessage.value = null
})
watch(variantId, () => {
  errorMessage.value = null
})

async function confirm() {
  const chosen = product.value
  if (!chosen || !ready.value || saving.value) return
  const target = { productId: chosen.id, variantId: chosen.hasVariants ? variantId.value : null }
  saving.value = true
  errorMessage.value = null
  try {
    await productBarcodeApi.assign(target, props.code)
    const imageUrl = (target.variantId ? variant.value?.mainImage : null) ?? chosen.mainImage ?? null
    open.value = false
    emit('assigned', target.productId, target.variantId, imageUrl)
  } catch (error) {
    errorMessage.value = barcodeAssignErrorMessage(error)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="canAssign" class="sales-pos-barcode-assign">
    <UButton
      type="button"
      variant="outline"
      color="neutral"
      icon="i-lucide-barcode"
      label="Asignar a un producto"
      class="min-h-(--hf-control-height) w-full justify-center sm:w-auto"
      @click="openPicker"
    />

    <UModal
      v-model:open="open"
      class="hf-dialog"
      :title="`Asignar el código «${code}»`"
      description="El código se guarda en el producto que elijas y el producto se agrega."
      :dismissible="!saving"
      :ui="modalUi"
    >
      <template #body>
        <div class="space-y-4">
          <div class="flex flex-col gap-1">
            <label for="barcode-assign-search" class="text-sm font-medium text-highlighted">Producto</label>
            <UInput
              id="barcode-assign-search"
              v-model="term"
              icon="i-lucide-search"
              placeholder="Nombre o SKU"
              aria-label="Buscar el producto del código"
              autofocus
              class="w-full"
            />
          </div>

          <p v-if="!term.trim() && !searching" class="text-sm text-muted" data-testid="barcode-assign-hint">
            Escribe el nombre o el SKU del producto que lleva este código.
          </p>
          <p v-else-if="searching" class="text-sm text-muted" role="status">Buscando…</p>
          <p v-else-if="searchFailed" class="text-sm text-error" role="status">
            No se pudo buscar. Intenta de nuevo.
          </p>
          <p v-else-if="term.trim() && results.length === 0" class="text-sm text-muted" role="status">
            No hay productos con esa búsqueda.
          </p>

          <HfRadioCards
            v-if="productItems.length"
            v-model="productId"
            :items="productItems"
            label="Resultados"
            :selected-label="''"
          />

          <!-- UX audit 2.3: the variant step is its own indented group under the chosen product. -->
          <div
            v-if="product?.hasVariants"
            class="space-y-2 border-s-2 border-(--hf-border) ps-3 sm:ps-4"
            data-testid="barcode-assign-variants"
          >
            <p id="barcode-assign-variant-label" class="text-sm font-medium text-highlighted">
              ¿A qué variante de «{{ product.name }}»?
            </p>
            <HfRadioCards
              v-model="variantId"
              :items="variantItems"
              labelledby="barcode-assign-variant-label"
              :selected-label="''"
            />
          </div>

          <p v-if="ready && currentCode" class="text-sm text-warning">
            Reemplaza su código actual «{{ currentCode }}».
          </p>
          <p v-if="errorMessage" class="text-sm text-error" role="alert">{{ errorMessage }}</p>
        </div>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton type="button" color="neutral" variant="outline" label="Cancelar" :disabled="saving" @click="open = false" />
          <UButton
            type="button"
            color="primary"
            label="Asignar y agregar"
            data-testid="barcode-assign-confirm"
            :disabled="!ready || saving"
            :loading="saving"
            @click="confirm"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
