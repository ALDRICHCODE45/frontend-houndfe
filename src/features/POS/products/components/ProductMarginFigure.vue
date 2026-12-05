<script setup lang="ts">
/**
 * ProductMarginFigure — Margin (percent) or gain (money) of a sale price over
 * the net purchase cost, computed without IVA (D7, utils/productMargin). Shows
 * `—` until both are known, and reads in danger text when the price without IVA
 * is below the cost. Presentational only.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { computeProductMargin, type MarginTaxes } from '../utils/productMargin'

const props = withDefaults(defineProps<{
  priceCents: number
  /** Net purchase cost (without taxes). */
  costCents: number
  kind: 'percent' | 'gain'
  /** Taxes of the product; without them the price is read as having no IVA. */
  taxes?: MarginTaxes
}>(), {
  taxes: () => ({ chargeProductTaxes: false, ivaRate: 'IVA_0', iepsRate: 'NO_APLICA' }),
})

const margin = computed(() =>
  computeProductMargin({ priceCents: props.priceCents, netCostCents: props.costCents, taxes: props.taxes }),
)
const text = computed(() => {
  if (!margin.value) return ''
  return props.kind === 'percent' ? `${margin.value.percent}%` : formatCentsMXN(margin.value.amountCents)
})
</script>

<template>
  <span
    v-if="margin"
    class="hf-figure font-semibold"
    :class="margin.amountCents >= 0 ? 'text-success' : 'text-error'"
  >
    {{ text }}
  </span>
  <span v-else class="text-muted">—</span>
</template>
