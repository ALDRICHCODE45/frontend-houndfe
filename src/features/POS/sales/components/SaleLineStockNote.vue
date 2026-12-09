<script setup lang="ts">
/**
 * SaleLineStockNote — «Apartado: 1 · Falta: 2» under a sale line (handoff 70 §3, §8.3). Warning tone
 * when units are missing, muted otherwise.
 */
import type { LineStockNote } from '../utils/saleStock.utils'

defineProps<{ note: LineStockNote }>()
</script>

<template>
  <p
    class="text-xs tabular-nums"
    :class="note.shortage > 0 ? 'font-semibold text-(--hf-warning)' : 'text-(--hf-muted)'"
    :data-tone="note.shortage > 0 ? 'warning' : 'neutral'"
  >
    {{ note.text }}
  </p>
</template>
