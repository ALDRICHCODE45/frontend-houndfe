<script setup lang="ts">
import { decimalMoneyTitle, formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { OrderTotal } from '../interfaces/purchase-order.types'
import { taxBasisLabels } from '../utils/order-lines'
// The order total: one amount per tax basis (never added together), each labelled, and which lines it leaves out.
defineProps<{ totals: readonly OrderTotal[]; missing: number; hideLabel?: boolean }>()
</script>

<template>
  <div data-testid="order-totals" class="order-totals" aria-live="polite">
    <span v-if="!hideLabel" class="order-totals-label">Total</span>
    <span class="order-totals-values">
      <span v-for="total in totals" :key="total.taxBasis" class="order-totals-entry order-money" :title="decimalMoneyTitle(total.amount, total.currency)">{{ formatDecimalMoney(total.amount, total.currency) }} <small>{{ taxBasisLabels[total.taxBasis] }}</small></span>
      <span v-if="!totals.length" class="order-totals-entry">—</span>
      <small v-if="missing > 0" class="order-totals-missing">No incluye {{ missing }} {{ missing === 1 ? 'renglón incompleto' : 'renglones incompletos' }}</small>
    </span>
  </div>
</template>
