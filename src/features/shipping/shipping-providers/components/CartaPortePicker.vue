<script setup lang="ts">
/**
 * CartaPortePicker — one Carta Porte code (handoff 37 §10; ODD pos-orders-shipping T9, S9), chosen
 * from the catalogs instead of typed: «Never ask the cashier to type a SAT code». Shows
 * `code · description`, emits only the code. Shared by «Generar guía» and Envíos → Origen.
 *
 * - `product` (SAT c_ClaveProdServCP): searched on the server from 2 characters (debounced 300 ms;
 *   a shorter text is never sent, so no 400 QUERY_TOO_SHORT); a stored code is named with the exact
 *   8-digit lookup; before any search the pet-store presets are offered.
 * - `packaging` (Skydropx): the whole catalog once, searched locally (HfCombobox).
 * - `unit` (SAT c_ClaveUnidad): the static list; when it cannot be read the same list ships here.
 *
 * A stored code missing from a list stays chosen, marked «(no está en la lista)», so nothing is
 * rewritten silently. When the catalog cannot answer (503 CARTA_PORTE_CATALOG_UNAVAILABLE or any
 * failure) the control falls back to the free-text input it replaces, with a notice and
 * «Reintentar»; without `enabled` (no read:Shipment) it is that input from the start. The caller
 * keeps its own validation and save rules: the value is always a plain string.
 */
import { computed, ref, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import HfCombobox, { type HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import '@/core/shared/components/form/hf-form.css'
import {
  useCartaPortePackagings,
  useCartaPorteProductCodes,
  useCartaPorteUnitCodes,
} from '../composables/useCartaPorteCatalogs'
import {
  CARTA_PORTE_PRODUCT_PRESETS,
  CARTA_PORTE_UNIT_CODES,
  cartaPorteCatalogFailure,
  cartaPorteItemLabel,
  cartaPorteNotice,
  isProductCodeQuery,
  SAT_PRODUCT_CODE,
  type CartaPorteCatalogFailure,
  type CartaPorteKind,
} from '../utils/cartaPorteCatalog'

const props = withDefaults(
  defineProps<{
    kind: CartaPorteKind
    modelValue: string
    /** Accessible name of the control (the visible label belongs to the surrounding field). */
    label: string
    /** Prefix of the test ids: `${testId}-picker`, `${testId}` (free-text input), `${testId}-notice`. */
    testId: string
    /** read:Shipment: the catalogs may be read. */
    enabled?: boolean
    id?: string
    name?: string
    disabled?: boolean
    invalid?: boolean
    describedby?: string
    /** Adds an option that empties the value (origin defaults: «Sin valor por defecto»). */
    clearLabel?: string
    placeholder?: string
    /** Free-text fallback. */
    maxlength?: number
    inputmode?: 'numeric' | 'text'
    inputClass?: string | Record<string, boolean>
  }>(),
  {
    enabled: true,
    id: undefined,
    name: undefined,
    describedby: undefined,
    clearLabel: undefined,
    placeholder: 'Elige una clave',
    maxlength: undefined,
    inputmode: undefined,
    inputClass: undefined,
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

/** Reka rejects an empty-string item value: the clear option travels under this key. */
const CLEAR = '__carta-porte-none__'

const current = computed(() => props.modelValue.trim().toUpperCase())
const isProduct = computed(() => props.kind === 'product')

// ─── Product codes (server search) ───────────────────────────────────────────

const searchTerm = ref('')
const debouncedTerm = refDebounced(searchTerm, 300)
const lookup = useCartaPorteProductCodes(current, () => props.enabled && isProduct.value && SAT_PRODUCT_CODE.test(current.value))
const search = useCartaPorteProductCodes(debouncedTerm, () => props.enabled && isProduct.value)
const searching = computed(() => isProductCodeQuery(debouncedTerm.value))

// ─── Packagings / unit codes (whole lists) ───────────────────────────────────

const packagings = useCartaPortePackagings(() => props.enabled && props.kind === 'packaging')
const units = useCartaPorteUnitCodes(() => props.enabled && props.kind === 'unit')

// ─── Mode ────────────────────────────────────────────────────────────────────

const failedQuery = computed(() => {
  if (!props.enabled) return null
  if (isProduct.value) return lookup.isError.value ? lookup : search.isError.value ? search : null
  if (props.kind === 'packaging') return packagings.isError.value ? packagings : null
  // Unit codes never fall back to text: the static list covers a failed read.
  return null
})
/**
 * Latched: once the catalog failed, the field stays free text while the user types (a new code
 * would start a fresh lookup and flip the control back mid-typing) until «Reintentar».
 */
const failure = ref<CartaPorteCatalogFailure | null>(null)
watch(
  () => (failedQuery.value ? failedQuery.value.error.value : null),
  (error) => {
    if (error) failure.value = cartaPorteCatalogFailure(error)
  },
  { immediate: true },
)
const textMode = computed(() => !props.enabled || failure.value !== null)
const notice = computed(() => (props.enabled && failure.value ? cartaPorteNotice(props.kind, failure.value) : null))
const noticeId = computed(() => `${props.id ?? props.testId}-catalog`)
const describedBy = computed(() => [props.describedby, notice.value ? noticeId.value : null].filter(Boolean).join(' ') || undefined)

function retry() {
  failure.value = null
  if (props.kind === 'packaging') void packagings.refetch()
  else if (isProduct.value) {
    if (SAT_PRODUCT_CODE.test(current.value)) void lookup.refetch()
    if (searching.value) void search.refetch()
  }
}

// ─── Items ─────────────────────────────────────────────────────────────────────

function withCurrent(list: HfComboboxItem[], currentLabel: string | null): HfComboboxItem[] {
  const items = [...list]
  const code = current.value
  if (code && !items.some((item) => item.value === code)) items.unshift({ label: currentLabel ?? `${code} (no está en la lista)`, value: code })
  if (props.clearLabel) items.push({ label: props.clearLabel, value: CLEAR })
  return items
}

const productItems = computed<HfComboboxItem[]>(() => {
  const found = searching.value ? search.data.value ?? [] : CARTA_PORTE_PRODUCT_PRESETS
  const list = found.map((row) => ({ label: cartaPorteItemLabel(row.code, row.description), value: row.code }))
  const code = current.value
  const known = (lookup.data.value ?? []).find((row) => row.code === code) ?? CARTA_PORTE_PRODUCT_PRESETS.find((row) => row.code === code)
  return withCurrent(list, code ? cartaPorteItemLabel(code, known?.description) : null)
})

const listItems = computed<HfComboboxItem[]>(() => {
  if (props.kind === 'packaging') {
    const rows = packagings.data.value
    // Until the catalog answers, the stored code reads as itself (never «no está en la lista»).
    if (!rows) return withCurrent([], current.value || null)
    return withCurrent(rows.map((row) => ({ label: cartaPorteItemLabel(row.code, row.name), value: row.code })), null)
  }
  const rows = units.data.value ?? (units.isError.value ? CARTA_PORTE_UNIT_CODES : null)
  if (!rows) {
    const known = CARTA_PORTE_UNIT_CODES.find((row) => row.code === current.value)
    return withCurrent([], current.value ? cartaPorteItemLabel(current.value, known?.name) : null)
  }
  return withCurrent(rows.map((row) => ({ label: cartaPorteItemLabel(row.code, row.name), value: row.code })), null)
})

const productMenuItems = computed(() => productItems.value.map((item) => ({ ...item, class: 'hf-combobox__option' })))
const productLoading = computed(() => searching.value && search.isFetching.value)
const productEmpty = computed(() => {
  if (productLoading.value) return 'Buscando…'
  if (searching.value) return `Sin claves para «${debouncedTerm.value.trim()}»`
  return 'Escribe al menos 2 letras o la clave'
})

const ui = computed(() => ({
  base: ['hf-combobox__trigger', props.invalid && 'hf-combobox__trigger--invalid'],
  content: 'hf-theme hf-ui hf-combobox__content carta-porte-picker__content',
  input: 'hf-combobox__search',
  viewport: 'hf-combobox__viewport',
  trailingIcon: 'hf-combobox__chevron',
}))

function pick(value: unknown) {
  const code = typeof value === 'string' ? value : ''
  emit('update:modelValue', code === CLEAR ? '' : code)
  searchTerm.value = ''
}
</script>

<template>
  <div class="carta-porte-picker hf-ui">
    <template v-if="!textMode">
      <div :data-testid="`${testId}-picker`" class="min-w-0">
        <USelectMenu
          v-if="isProduct"
          :id="id"
          v-model:search-term="searchTerm"
          :model-value="current || undefined"
          :items="productMenuItems"
          value-key="value"
          label-key="label"
          variant="none"
          ignore-filter
          :loading="productLoading"
          :search-input="{ placeholder: 'Busca por nombre o clave', icon: 'i-lucide-search', 'aria-label': `Buscar en ${label.toLowerCase()}` }"
          :placeholder="placeholder"
          :disabled="disabled"
          :aria-label="label"
          :aria-invalid="invalid || undefined"
          :aria-describedby="describedBy"
          class="w-full"
          :ui="ui"
          @update:model-value="pick"
        >
          <template #empty>{{ productEmpty }}</template>
        </USelectMenu>
        <HfCombobox
          v-else
          :id="id"
          :items="listItems"
          :model-value="current || null"
          :label="label"
          :placeholder="placeholder"
          :invalid="invalid"
          :disabled="disabled"
          :describedby="describedBy"
          @update:model-value="pick"
        />
      </div>
    </template>
    <UInput
      v-else
      :id="id"
      :model-value="modelValue"
      :name="name"
      class="w-full"
      :class="inputClass"
      autocomplete="off"
      :inputmode="inputmode"
      :maxlength="maxlength"
      :disabled="disabled"
      :aria-describedby="describedBy"
      :aria-invalid="invalid ? 'true' : 'false'"
      :color="invalid ? 'error' : undefined"
      :data-testid="testId"
      @update:model-value="emit('update:modelValue', String($event ?? ''))"
    />
    <p v-if="notice" :id="noticeId" class="carta-porte-picker__note" :data-testid="`${testId}-notice`" aria-live="polite">
      <UIcon name="i-lucide-triangle-alert" class="carta-porte-picker__icon" aria-hidden="true" />
      <span>{{ notice }}</span>
      <button type="button" class="carta-porte-picker__retry" :data-testid="`${testId}-retry`" @click="retry">Reintentar</button>
    </p>
  </div>
</template>

<style scoped>
.carta-porte-picker { display: grid; gap: 6px; min-width: 0; }
/* Inline notice with icon (design/system.md), like the colonia picker. */
.carta-porte-picker__note { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-warning); font-size: 12px; font-weight: 600; line-height: 1.4; }
.carta-porte-picker__icon { flex: none; width: 14px; height: 14px; margin-top: 1px; }
.carta-porte-picker__retry { margin-left: 4px; color: var(--hf-action); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.carta-porte-picker__retry:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
