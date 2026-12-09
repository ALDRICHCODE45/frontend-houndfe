<script setup lang="ts">
/**
 * StockReadingLabel — «810 · 20 apartados» (handoff 70 §6): the physical figure and the reserved units,
 * then what can be sold («Disponible 790») and who holds the reserved part. Shown only when something
 * is reserved; the caller keeps its plain figure otherwise. Warning tone for the reserved part, never
 * red: the stock is not gone, it is promised.
 */
import { computed } from 'vue'
import { readingFigure, reservedBreakdownText, reservedUnitsText, stockReadingLabel, type StockReading } from '../utils/stockReading'

const props = defineProps<{ reading: StockReading }>()

const breakdown = computed(() => reservedBreakdownText(props.reading))
const label = computed(() => stockReadingLabel(props.reading))
</script>

<template>
  <span class="stock-reading" data-testid="reserved-stock" role="group" :aria-label="label">
    <span class="hf-figure" data-testid="stock-reading-main" aria-hidden="true">
      <span>{{ readingFigure(reading, 'onHand') }}</span> ·
      <span class="font-semibold text-(--hf-warning)">{{ reservedUnitsText(reading) }}</span>
    </span>
    <span class="stock-reading__detail" data-testid="stock-reading-detail" aria-hidden="true">
      <span class="hf-figure">Disponible {{ readingFigure(reading, 'available') }}</span>
      <template v-if="breakdown"> · {{ breakdown }}</template>
    </span>
  </span>
</template>

<style scoped>
.stock-reading { display: inline-flex; flex-direction: column; gap: 2px; min-width: 0; }
.stock-reading__detail { font-size: 12px; font-weight: 400; color: var(--hf-muted); }
</style>
