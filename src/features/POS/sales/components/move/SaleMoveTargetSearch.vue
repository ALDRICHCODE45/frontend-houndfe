<script setup lang="ts">
/**
 * ODD move-sale T3 item 8 (doc 79 §3.1; system.md «Picker that accepts only results of the typed
 * text», «Picker result row as a listbox»): «Buscar uno de Norte» for «Vincular con uno existente».
 * Read only (`GET /sales/:id/move/target-products`). A list answers one text: while the answer is for
 * an older text nothing is listed. The list sits inline under the field (inside the review panel a
 * floating popover would be clipped by the scrolling body).
 *
 * T4 (L10 M1, doc 79 §4/§11): the list is variant-aware — plain products for a plain line, variants
 * for a variant line — and a pick carries the variant, so the row shown is exactly what the move uses.
 */
import { computed, onBeforeUnmount, ref, shallowRef, useId } from 'vue'
import { saleMoveApi, SaleMoveRequestError } from '../../api/saleMove.api'
import type { SaleMoveTargetProduct } from '../../interfaces/sale-move.types'
import { branchShortName, signedCount, targetRowFitsLine } from '../../utils/saleMove.utils'

const props = defineProps<{
  saleId: string
  targetTenantId: string
  targetName: string | null
  lineName: string
  /** T4 (M1): the line is a variant: only destination variants can take it. */
  variantLine?: boolean
}>()

const emit = defineEmits<{ pick: [product: { productId: string; variantId: string | null; name: string }] }>()

const uid = useId()
const short = computed(() => branchShortName(props.targetName))
const text = shallowRef('')
const term = computed(() => text.value.trim())
/** The text the items answer; null while nothing answered. */
const answered = shallowRef<string | null>(null)
const items = ref<SaleMoveTargetProduct[]>([])
const nextCursor = shallowRef<string | null>(null)
const failure = shallowRef<string | null>(null)
const loading = shallowRef(false)
/** «Cargar más» keeps the rows on screen while the next page loads. */
const loadingMore = shallowRef(false)
const active = shallowRef(-1)
let seq = 0
let timer: ReturnType<typeof setTimeout> | null = null

const resolved = computed(() => term.value !== '' && answered.value === term.value && !loading.value)
const results = computed(() => (resolved.value ? items.value.filter((row) => targetRowFitsLine(row, props.variantLine === true)) : []))
/** T4 (M1): what one row is called in the status line. */
const kind = computed(() =>
  props.variantLine === true
    ? { one: 'variante', many: 'variantes', none: `Ninguna variante de ${short.value}`, pick: 'Elige una de la lista.' }
    : { one: 'producto', many: 'productos', none: `Ningún producto sin variantes de ${short.value}`, pick: 'Elige uno de la lista.' },
)

const rowName = (row: SaleMoveTargetProduct) => (row.variantName ? `${row.name} · ${row.variantName}` : row.name)
const rowDetail = (row: SaleMoveTargetProduct) =>
  [row.sku ? `SKU ${row.sku}` : null, row.barcode ? `Código ${row.barcode}` : null, row.stock === null ? 'Sin stock que mostrar' : `Stock ${signedCount(row.stock)}`]
    .filter(Boolean)
    .join(' · ')

const status = computed(() => {
  if (!term.value) return ''
  if (failure.value && answered.value === term.value) return failure.value
  if (!resolved.value) return `Buscando «${term.value}» en ${short.value}…`
  if (results.value.length === 0) {
    // Rows came, but none of the kind this line takes (or more pages may still have some).
    if (items.value.length > 0 || nextCursor.value) return `${kind.value.none} coincide con «${term.value}» en esta página.`
    return `Ningún producto de ${short.value} coincide con «${term.value}».`
  }
  const count = results.value.length === 1 ? `1 ${kind.value.one}` : `${results.value.length} ${kind.value.many}`
  return `${count} para «${term.value}». ${kind.value.pick}`
})

function failureText(error: unknown): string {
  if (error instanceof SaleMoveRequestError) {
    if (error.status === 403) return `No puedes ver los productos de ${props.targetName ?? 'esa sucursal'}.`
    if (error.status === null) return 'Revisa tu conexión e intenta de nuevo.'
  }
  return 'No se pudo buscar. Intenta de nuevo.'
}

async function load(query: string, cursor: string | null) {
  const mine = ++seq
  if (cursor) loadingMore.value = true
  else loading.value = true
  failure.value = null
  try {
    const page = await saleMoveApi.targetProducts(props.saleId, props.targetTenantId, query, cursor)
    if (mine !== seq) return
    items.value = cursor ? [...items.value, ...page.items] : page.items
    nextCursor.value = page.nextCursor
    answered.value = query
  } catch (error) {
    if (mine !== seq) return
    if (!cursor) items.value = []
    nextCursor.value = null
    failure.value = failureText(error)
    answered.value = query
  } finally {
    if (mine === seq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function onInput(event: Event) {
  text.value = (event.target as HTMLInputElement).value
  active.value = -1
  if (timer !== null) clearTimeout(timer)
  const query = term.value
  if (!query) {
    seq++
    loading.value = false
    loadingMore.value = false
    answered.value = null
    items.value = []
    return
  }
  // 1–100 characters (§3.1); a longer text is cut to what the server accepts.
  timer = setTimeout(() => void load(query.slice(0, 100), null), 300)
}

function more() {
  if (!nextCursor.value || loading.value || loadingMore.value || !resolved.value) return
  void load(term.value.slice(0, 100), nextCursor.value)
}

function pick(row: SaleMoveTargetProduct) {
  emit('pick', { productId: row.productId, variantId: row.variantId, name: rowName(row) })
}

function moveActive(step: number) {
  if (!results.value.length) return
  active.value = (active.value + step + results.value.length) % results.value.length
}

function enter() {
  const row = active.value >= 0 ? results.value[active.value] : results.value.length === 1 ? results.value[0] : undefined
  if (row) pick(row)
}

onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
  seq++
})
</script>

<template>
  <div class="sale-move-search">
    <label :for="`${uid}-input`" class="sale-move-label">Buscar uno de {{ short }}</label>
    <div class="sale-move-search-field">
      <UIcon name="i-lucide-search" class="sale-move-search-icon" aria-hidden="true" />
      <input
        :id="`${uid}-input`"
        class="sale-move-search-input"
        type="search"
        autocomplete="off"
        enterkeyhint="search"
        role="combobox"
        maxlength="100"
        :value="text"
        placeholder="Nombre, SKU o código de barras"
        :aria-expanded="results.length > 0"
        :aria-controls="`${uid}-results`"
        aria-autocomplete="list"
        :aria-activedescendant="active >= 0 ? `${uid}-option-${active}` : undefined"
        :aria-describedby="`${uid}-status`"
        data-testid="sale-move-target-search"
        @input="onInput"
        @keydown.enter.prevent="enter"
        @keydown.down.prevent="moveActive(1)"
        @keydown.up.prevent="moveActive(-1)"
      />
    </div>
    <p v-if="variantLine" class="sale-move-hint" data-testid="sale-move-target-variant-hint">Esta línea es una variante: solo se muestran variantes de {{ short }}.</p>
    <p :id="`${uid}-status`" class="sale-move-hint" role="status" aria-live="polite">{{ status }}</p>
    <ul
      v-if="results.length > 0"
      :id="`${uid}-results`"
      role="listbox"
      class="sale-move-search-results"
      :aria-label="`Productos de ${short} para vincular con ${lineName}`"
    >
      <li
        v-for="(row, index) in results"
        :id="`${uid}-option-${index}`"
        :key="`${row.productId}:${row.variantId ?? ''}`"
        role="option"
        class="sale-move-search-result"
        :aria-selected="index === active"
        data-testid="sale-move-target-result"
        @mousedown.prevent
        @click="pick(row)"
      >
        <span class="sale-move-nm">{{ rowName(row) }}</span>
        <span class="sale-move-sub">{{ rowDetail(row) }}</span>
        <span v-if="row.linked" class="sale-move-sub">Ya está vinculado con otras sucursales: al mover puede rechazarse.</span>
      </li>
    </ul>
    <UButton
      v-if="resolved && nextCursor"
      type="button"
      color="neutral"
      variant="outline"
      class="min-h-11 self-start"
      :loading="loadingMore"
      data-testid="sale-move-target-more"
      @click="more"
    >
      Cargar más
    </UButton>
  </div>
</template>
