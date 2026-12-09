<script setup lang="ts">
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { quantityText } from '@/features/POS/products/utils/bulk'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import type { TransferProduct } from '../api/transfer-products.api'
import { useTransferProducts } from '../composables/useTransferProducts'
import { productsText } from '../utils/plural'

// Design 01 «Escanea o busca para agregar». Replaces the select-menu picker for transfers (live L3): that picker chose
// the highlighted option of whatever list was on screen, and choosing reset its search to the cached unfiltered page,
// so a second search could add a product that was never chosen. Here a list shows only once it answers the exact
// term typed; a click adds the row clicked; Enter adds the highlighted option, or the single result of the resolved
// term (and waits for it). Audit M7/M8: a listbox of two-line options (name, then SKU · Disponible) that floats over
// the form, and the focus stays in the field after any add, so scanning keeps working.
const props = defineProps<{ context: OrderProductReadContext; label: string; placeholder: string; disabled?: boolean }>()
const emit = defineEmits<{ pick: [product: TransferProduct] }>()
const uid = useId()
const inputRef = useTemplateRef<HTMLInputElement>('input')
const products = useTransferProducts(() => props.context)
const { search, items, isFetching, error, hasNext, hasPrevious } = products
const text = shallowRef('')
const term = computed(() => text.value.trim())
const resolved = computed(() => term.value !== '' && search.value === term.value && !isFetching.value)
// §3.1: only products that keep stock can travel; services answer TRANSFER_PRODUCT_NOT_STOCKED.
const results = computed(() => resolved.value ? items.value.filter(item => item.useStock && item.type === 'PRODUCT') : [])
const active = shallowRef(-1)
const added = shallowRef('')
const asked = shallowRef(false)
let pendingEnter: string | null = null
watch(results, () => { active.value = -1 })

const status = computed(() => {
  if (!term.value) return added.value
  if (!resolved.value) return `Buscando «${term.value}»…`
  if (error.value) return 'No se pudo buscar. Intenta de nuevo.'
  if (!results.value.length) return `Ningún producto con stock coincide con «${term.value}».`
  return `${productsText(results.value.length)} para «${term.value}».${results.value.length > 1 && asked.value ? ' Elige uno de la lista.' : ''}`
})
const optionId = (index: number) => `${uid}-option-${index}`
// Handoff 73 §10.2: a bulk product reads its availability in kg («Disponible 12.400 kg · A granel»).
const availableText = (product: TransferProduct) => product.bulk
  ? quantityText({ value: product.available ?? 0, display: product.availableDisplay, scale: product.bulk.scale, unit: product.bulk.unit })
  : String(product.available)
const secondary = (product: TransferProduct) => [product.sku, typeof product.available === 'number' ? `Disponible ${availableText(product)}` : null, product.bulk ? 'A granel' : null, product.hasVariants ? 'Con variantes' : null].filter(Boolean).join(' · ')
function onInput(event: Event) {
  text.value = (event.target as HTMLInputElement).value
  search.value = term.value
  pendingEnter = null
  asked.value = false
  added.value = ''
}
async function pick(product: TransferProduct) {
  if (props.disabled) return
  emit('pick', product)
  added.value = `Se agregó ${product.name}.`
  text.value = ''
  search.value = ''
  pendingEnter = null
  asked.value = false
  await nextTick()
  inputRef.value?.focus()
}
function enter() {
  if (!term.value || props.disabled) return
  if (!resolved.value) { pendingEnter = term.value; return }
  if (active.value >= 0 && results.value[active.value]) { void pick(results.value[active.value]!); return }
  if (results.value.length === 1) void pick(results.value[0]!)
  else asked.value = results.value.length > 1
}
function move(step: number) {
  if (!results.value.length) return
  active.value = (active.value + step + results.value.length) % results.value.length
}
function escape() { if (term.value) { text.value = ''; search.value = '' } }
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
      <input :id="`${uid}-input`" ref="input" data-testid="product-search" class="rc-scan-input" type="search" enterkeyhint="search" autocomplete="off" role="combobox"
        :value="text" :placeholder="placeholder" :disabled="disabled" :aria-expanded="results.length > 0" :aria-controls="`${uid}-results`" aria-autocomplete="list"
        :aria-activedescendant="active >= 0 ? optionId(active) : undefined" :aria-describedby="`${uid}-status`"
        @input="onInput" @keydown.enter.prevent="enter" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.esc="escape" />
    </div>
    <p :id="`${uid}-status`" data-testid="product-search-status" class="order-hint tr-search-status" role="status" aria-live="polite">{{ status }}</p>
    <div v-if="results.length" class="tr-search-popover">
      <ul :id="`${uid}-results`" role="listbox" class="tr-search-results" :aria-label="`Resultados para ${term}`">
        <li v-for="(product, index) in results" :id="optionId(index)" :key="product.id" role="option" data-testid="product-result" :data-id="product.id"
          class="tr-search-result" :aria-selected="index === active" @mousedown.prevent @click="pick(product)">
          <span class="tr-search-name">{{ product.name }}</span><small v-if="secondary(product)">{{ secondary(product) }}</small>
        </li>
      </ul>
      <div v-if="hasNext || hasPrevious" class="order-actions tr-search-pages">
        <UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || isFetching" @mousedown.prevent @click="products.back">Anteriores</UButton>
        <UButton type="button" color="neutral" variant="outline" :disabled="!hasNext || isFetching" @mousedown.prevent @click="products.next">Siguientes</UButton>
      </div>
    </div>
  </div>
</template>
