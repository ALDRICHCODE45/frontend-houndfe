<script setup lang="ts">
import { computed, nextTick, onMounted, shallowRef, watch } from 'vue'
export interface OrderReferenceOption { id: string; label: string }
const props = defineProps<{
  modelValue: OrderReferenceOption | null
  // Accessible name of the trigger; reka would otherwise announce «Show popup».
  label?: string
  items: OrderReferenceOption[]
  searchTerm: string
  placeholder: string
  searchPlaceholder: string
  clearLabel?: string
  loading?: boolean
  disabled?: boolean
  error?: boolean
  hasPrevious?: boolean
  hasNext?: boolean
  // Opens the list (and its search) right after mounting, for pickers shown on demand.
  autoOpen?: boolean
  // The search text `items` answer (null while none is current). When given, a choice counts only if the items
  // answer what is typed right now, so an Enter or a click on a stale page never adds the wrong option.
  resultsFor?: string | null
}>()
const emit = defineEmits<{
  'update:modelValue': [value: OrderReferenceOption | null]
  'update:searchTerm': [value: string]
  previous: []; next: []; retry: []
}>()
// Reka's ComboboxItem rejects an empty-string value at runtime, so the clear
// option uses a sentinel that can never collide with a server UUID.
const CLEAR = '__none__'
const open = shallowRef(false)
onMounted(async () => { if (props.autoOpen && !props.disabled) { await nextTick(); open.value = true } })
// The latest text in the search box: what the person typed (sync, before the owner's query catches up) or what the
// owner set (a scan that was not on the receipt).
const typed = shallowRef(props.searchTerm)
watch(() => props.searchTerm, value => { typed.value = value })
function typeSearch(value: string) {
  typed.value = value
  emit('update:searchTerm', value)
}
const current = computed(() => props.resultsFor === undefined || (props.resultsFor !== null && props.resultsFor.trim() === typed.value.trim()))
// A stale page is not listed either: «Buscando…» shows until the items answer the typed text.
// Keep the selected label even when server search or cursor pagination changes
// the page. Only the persisted supplier may contribute an archived option.
const shownItems = computed(() => current.value ? props.items : [])
const options = computed(() => [
  ...(props.clearLabel ? [{ id: CLEAR, label: props.clearLabel }] : []),
  ...(props.modelValue && !shownItems.value.some(item => item.id === props.modelValue?.id) ? [props.modelValue] : []),
  ...shownItems.value,
])
function select(id: string) {
  if (props.disabled) return
  if (id === CLEAR) return emit('update:modelValue', null)
  // Only an option listed for the typed text counts: a stale page (the cached unfiltered list after a reset, or the
  // results of an older text) is not a choice, so nothing is emitted for it.
  const option = options.value.find(item => item.id === id)
  if (option) emit('update:modelValue', option)
}
</script>

<template>
  <USelectMenu v-model:open="open" :model-value="modelValue?.id ?? (clearLabel ? CLEAR : undefined)" :search-term="searchTerm" :items="options"
    value-key="id" label-key="label" :ignore-filter="true" :reset-search-term-on-select="false" :loading="loading" :disabled="disabled"
    :aria-label="label" :placeholder="placeholder" :search-input="{ placeholder: searchPlaceholder }" class="w-full min-w-0"
    :ui="{ base: 'w-full min-w-0', value: 'truncate', placeholder: 'truncate', content: 'hf-theme hf-ui purchase-orders-portal' }"
    @update:model-value="select" @update:search-term="typeSearch">
    <template #empty><span>{{ loading ? 'Buscando…' : 'No hay resultados para esta búsqueda.' }}</span></template>
    <template #content-bottom>
      <div v-if="error" role="alert" class="order-picker-footer">No se pudieron cargar las opciones. <UButton type="button" color="neutral" variant="outline" :disabled="loading || disabled" @click="emit('retry')">Reintentar</UButton></div>
      <div v-if="hasPrevious || hasNext" class="order-picker-footer order-actions" aria-label="Páginas de opciones">
        <UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || loading || disabled" @click="emit('previous')">Anteriores</UButton>
        <UButton type="button" data-testid="picker-next" color="neutral" variant="outline" :disabled="!hasNext || loading || disabled" @click="emit('next')">Siguientes</UButton>
      </div>
    </template>
  </USelectMenu>
</template>
