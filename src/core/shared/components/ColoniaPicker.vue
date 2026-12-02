<script lang="ts">
/**
 * Where the Sepomex lookup for the zip code stands. The owner (a feature
 * composable such as `useShippingLocations`) computes it; the picker only draws it.
 *   idle        — no 5-digit zip code yet, or the user may not look it up
 *   loading     — asking for the colonias of `zipCode`
 *   ready       — answered; `neighborhoods` may be empty (unknown zip code)
 *   unavailable — 503 LOCATIONS_UNAVAILABLE (Envíos Perros not connected)
 *   invalid     — 400 ZIP_CODE_INVALID
 *   error       — any other failure; offers Reintentar
 */
export type ColoniaPickerStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'invalid' | 'error'
</script>

<script setup lang="ts">
/**
 * ColoniaPicker — the colonia of an address, chosen from the Sepomex list of
 * its zip code (ODD pos-orders-shipping S10, backend handoff 34 §2; look of
 * design/pos-orders-shipping/02 address block). Reused by the shipping origin
 * form and the «Pasar a pedido» address.
 *
 * With a list it is an `HfCombobox` (search above 7 options); a stored colonia
 * missing from the list stays chosen, marked «(no está en la lista)», so an
 * existing address is never rewritten silently. In every other state it is a
 * free-text input, so the address can always be completed; a one-line notice
 * under the control says why there is no list. The visible label and the
 * error line belong to the surrounding `HfFormField`.
 *
 * Props: modelValue, zipCode, status, neighborhoods, id, name, label (accessible
 * name, default «Colonia»), placeholder, invalid, disabled, describedby.
 * Events: update:modelValue (string), retry (status error).
 */
import { computed } from 'vue'
import HfCombobox, { type HfComboboxItem } from './form/HfCombobox.vue'

const props = withDefaults(defineProps<{
  modelValue: string
  zipCode: string
  status: ColoniaPickerStatus
  neighborhoods: readonly string[]
  id?: string
  name?: string
  label?: string
  placeholder?: string
  invalid?: boolean
  disabled?: boolean
  describedby?: string
}>(), {
  id: 'colonia',
  name: 'neighborhood',
  label: 'Colonia',
  placeholder: 'Elige la colonia',
  describedby: undefined,
})

const emit = defineEmits<{ 'update:modelValue': [value: string]; retry: [] }>()

const listed = computed(() => props.status === 'ready' && props.neighborhoods.length > 0)

const items = computed<HfComboboxItem[]>(() => {
  const options = props.neighborhoods.map((name) => ({ label: name, value: name }))
  const current = props.modelValue.trim()
  if (current && !props.neighborhoods.includes(current)) {
    options.unshift({ label: `${current} (no está en la lista)`, value: current })
  }
  return options
})

const note = computed<{ text: string; tone: 'muted' | 'warning' } | null>(() => {
  const zip = props.zipCode.trim()
  switch (props.status) {
    case 'loading':
      return { text: `Buscando colonias del CP ${zip}…`, tone: 'muted' }
    case 'ready': {
      const count = props.neighborhoods.length
      if (count === 0) return { text: `No hay colonias para el CP ${zip}. Escribe la colonia.`, tone: 'muted' }
      return { text: `${count} ${count === 1 ? 'colonia' : 'colonias'} en el CP ${zip} (Sepomex).`, tone: 'muted' }
    }
    case 'unavailable':
      return { text: 'Selector de colonias no disponible: falta conectar Envíos Perros. Escribe la colonia.', tone: 'warning' }
    case 'invalid':
      return { text: 'El código postal no es válido; revisa los 5 dígitos.', tone: 'warning' }
    case 'error':
      return { text: 'No se pudieron cargar las colonias.', tone: 'warning' }
    default:
      return null
  }
})

const noteId = computed(() => `${props.id}-colonias`)
const describedBy = computed(() => [props.describedby, note.value ? noteId.value : null].filter(Boolean).join(' ') || undefined)

function onPick(value: string | string[] | null) {
  emit('update:modelValue', typeof value === 'string' ? value : '')
}
</script>

<template>
  <div class="colonia-picker" data-testid="colonia-picker" :aria-busy="status === 'loading' ? 'true' : undefined">
    <HfCombobox
      v-if="listed"
      :id="id"
      :items="items"
      :model-value="modelValue.trim() || null"
      :label="label"
      :placeholder="placeholder"
      :invalid="invalid"
      :disabled="disabled"
      :describedby="describedBy"
      @update:model-value="onPick"
    />
    <UInput
      v-else
      :id="id"
      :model-value="modelValue"
      :name="name"
      class="w-full"
      autocomplete="off"
      :disabled="disabled"
      :aria-describedby="describedBy"
      :aria-invalid="invalid ? 'true' : 'false'"
      :color="invalid ? 'error' : undefined"
      @update:model-value="emit('update:modelValue', String($event ?? ''))"
    />
    <p
      v-if="note"
      :id="noteId"
      class="colonia-picker__note"
      :data-tone="note.tone"
      data-testid="colonia-picker-note"
      aria-live="polite"
    >
      <UIcon
        :name="status === 'loading' ? 'i-lucide-loader-circle' : note.tone === 'warning' ? 'i-lucide-triangle-alert' : 'i-lucide-info'"
        class="colonia-picker__icon"
        :class="{ 'animate-spin': status === 'loading' }"
        aria-hidden="true"
      />
      <span>{{ note.text }}</span>
      <button
        v-if="status === 'error'"
        type="button"
        class="colonia-picker__retry"
        data-testid="colonia-picker-retry"
        @click="emit('retry')"
      >
        Reintentar
      </button>
    </p>
  </div>
</template>

<style scoped>
.colonia-picker { display: grid; gap: 6px; min-width: 0; }
/* Inline notice with icon (design/system.md): 12px, 14px icon on the first line. */
.colonia-picker__note { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-muted); font-size: 12px; line-height: 1.4; }
.colonia-picker__note[data-tone='warning'] { color: var(--hf-warning); font-weight: 600; }
.colonia-picker__icon { flex: none; width: 14px; height: 14px; margin-top: 1px; }
.colonia-picker__retry { margin-left: 4px; color: var(--hf-action); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.colonia-picker__retry:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
