<script lang="ts">
export const STOCK_ADJUST_HINT = 'Se ajusta desde Inventario'
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { readStock, type StockFacts } from '../utils/stockReading'
import StockReadingLabel from './StockReadingLabel.vue'

/**
 * ReadOnlyStock — the stock of a saved product, variant or lot. Quantity is
 * create-only (O1 S1); on edit it changes through an adjustment, so this shows
 * the figure with the one-line hint next to it. With reserved units (handoff 70
 * §6) it reads «810 · 20 apartados» with the available figure and the breakdown.
 */
const props = defineProps<{
  /** The available figure (`quantity`). */
  value: number
  /** Handoff 73 §5: the ready text of a bulk figure («12.400 kg»); shown instead of the gram integer. */
  display?: string
  /** Names the figure for assistive tech, e.g. `Existencias de Chico · Azul`. */
  label?: string
  /** Right-aligns the figure and its hint, for a table cell. */
  compact?: boolean
  /** A table says the hint once in its heading instead of on every row. */
  hideHint?: boolean
  /** Units held for restock backorders (pre-handoff-70 callers): shown only when above 0. */
  reserved?: number | null
  /** The product's or variant's stock fields (`stockOnHand`, `reserved`, `reservedForBackorders`). */
  stock?: StockFacts | null
}>()

const reading = computed(() => readStock(props.value, props.stock ?? { reservedForBackorders: props.reserved }))
</script>

<template>
  <div :class="compact ? 'ml-auto flex flex-col items-end text-right' : 'flex flex-col'" :aria-label="label">
    <StockReadingLabel v-if="reading" class="text-sm text-highlighted" :reading="reading" />
    <span v-else class="hf-figure text-sm font-semibold text-highlighted">{{ display ?? value }}</span>
    <span v-if="!hideHint" class="text-xs text-muted">{{ STOCK_ADJUST_HINT }}</span>
  </div>
</template>
