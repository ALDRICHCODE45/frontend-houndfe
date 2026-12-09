<script setup lang="ts">
import { computed, shallowRef, useId, watch } from 'vue'
import { usePurchaseOrderProducts, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import type { OrderPickerProduct } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import { productsText } from '../utils/plural'

// Design 01 «Escanea o busca para agregar». Replaces the select-menu picker for transfers (live L3): that picker chose
// the highlighted option of whatever list was on screen, and choosing reset its search to the cached unfiltered page,
// so a second search could add a product that was never chosen. Here a list shows only once it answers the exact
// term typed; a click adds the row clicked; Enter adds only a single result of the resolved term (and waits for it).
const props = defineProps<{ context: OrderProductReadContext; label: string; placeholder: string; disabled?: boolean }>()
const emit = defineEmits<{ pick: [product: OrderPickerProduct] }>()
const uid = useId()
const products = usePurchaseOrderProducts(() => props.context)
const { search, items, isFetching, error, hasNext, hasPrevious } = products
const text = shallowRef('')
const term = computed(() => text.value.trim())
const resolved = computed(() => term.value !== '' && search.value === term.value && !isFetching.value)
// §3.1: only products that keep stock can travel; services answer TRANSFER_PRODUCT_NOT_STOCKED.
const results = computed(() => resolved.value ? items.value.filter(item => item.useStock && item.type === 'PRODUCT') : [])
const added = shallowRef('')
const asked = shallowRef(false)
let pendingEnter: string | null = null

const status = computed(() => {
  if (!term.value) return added.value
  if (!resolved.value) return `Buscando «${term.value}»…`
  if (error.value) return 'No se pudo buscar. Intenta de nuevo.'
  if (!results.value.length) return `Ningún producto con stock coincide con «${term.value}».`
  return `${productsText(results.value.length)} para «${term.value}».${results.value.length > 1 && asked.value ? ' Elige uno de la lista.' : ''}`
})
function onInput(event: Event) {
  text.value = (event.target as HTMLInputElement).value
  search.value = term.value
  pendingEnter = null
  asked.value = false
  added.value = ''
}
function pick(product: OrderPickerProduct) {
  if (props.disabled) return
  emit('pick', product)
  added.value = `Se agregó ${product.name}.`
  text.value = ''
  search.value = ''
  pendingEnter = null
  asked.value = false
}
function enter() {
  if (!term.value || props.disabled) return
  if (!resolved.value) { pendingEnter = term.value; return }
  if (results.value.length === 1) pick(results.value[0]!)
  else asked.value = results.value.length > 1
}
// An Enter typed before the results arrived applies to that same term only.
watch(results, () => {
  if (pendingEnter === null || !resolved.value || pendingEnter !== term.value) return
  pendingEnter = null
  enter()
})
</script>

<template>
  <div class="tr-search">
    <label :for="`${uid}-input`" class="sr-only">{{ label }}</label>
    <div class="rc-scan">
      <UIcon name="i-lucide-scan-barcode" class="rc-scan-icon" aria-hidden="true" />
      <input :id="`${uid}-input`" data-testid="product-search" class="rc-scan-input" type="search" enterkeyhint="search" autocomplete="off" :value="text" :placeholder="placeholder"
        :disabled="disabled" :aria-describedby="`${uid}-status`" :aria-controls="`${uid}-results`" @input="onInput" @keydown.enter.prevent="enter" />
    </div>
    <p :id="`${uid}-status`" data-testid="product-search-status" class="order-hint tr-search-status" role="status" aria-live="polite">{{ status }}</p>
    <ul v-if="results.length" :id="`${uid}-results`" class="tr-search-results" :aria-label="`Resultados para ${term}`">
      <li v-for="product in results" :key="product.id">
        <button type="button" data-testid="product-result" :data-id="product.id" class="tr-search-result" :disabled="disabled" @click="pick(product)">
          <span>{{ product.name }}</span><small v-if="product.hasVariants">Con variantes</small>
        </button>
      </li>
    </ul>
    <div v-if="results.length && (hasNext || hasPrevious)" class="order-actions">
      <UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || isFetching" @click="products.back">Anteriores</UButton>
      <UButton type="button" color="neutral" variant="outline" :disabled="!hasNext || isFetching" @click="products.next">Siguientes</UButton>
    </div>
  </div>
</template>
