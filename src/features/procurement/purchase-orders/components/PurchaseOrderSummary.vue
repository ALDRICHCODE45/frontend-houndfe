<script setup lang="ts">
import { computed } from 'vue'
import type { PurchaseOrder } from '../interfaces/purchase-order.types'
import { formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import { describeLines, locationLabel, orderTotalsOf, taxBasisLabels, unitCostText } from '../utils/order-lines'
import OrderTotals from './OrderTotals.vue'
const props = defineProps<{ order: PurchaseOrder }>()
const LIMIT = 5
const lines = computed(() => describeLines(props.order))
const shown = computed(() => lines.value.slice(0, LIMIT))
const rest = computed(() => lines.value.length - shown.value.length)
// What gets frozen: quantity × unit cost (as captured) = subtotal, then the total of every line (COMPRAS-05).
const costOf = (line: (typeof lines.value)[number]) => line.cost?.amount
  ? ` × ${unitCostText(line.cost.amount, line.cost.currency)}${line.cost.taxBasis ? ` ${taxBasisLabels[line.cost.taxBasis]}` : ''}${line.subtotal ? ` = ${formatDecimalMoney(line.subtotal.amount, line.subtotal.currency)}` : ''}`
  : ''
const totals = computed(() => orderTotalsOf(props.order))
</script>

<template>
  <dl data-testid="order-summary" class="order-summary">
    <div class="order-detail"><dt>Proveedor</dt><dd>{{ order.supplierDisplaySnapshot?.displayName || 'Sin proveedor' }}</dd></div>
    <div class="order-detail"><dt>Ubicación</dt><dd>{{ locationLabel(order) }}</dd></div>
    <div class="order-detail order-detail-wide">
      <dt>Renglones</dt><dd>{{ lines.length }}</dd>
      <dd v-if="!lines.length" class="order-summary-lines">Sin renglones</dd>
      <dd v-else class="order-summary-lines">
        <ul><li v-for="line in shown" :key="line.lineId">{{ line.product }}<template v-if="line.variant"> · {{ line.variant }}</template> — {{ line.quantity }} {{ line.unit }}{{ costOf(line) }}</li></ul>
        <p v-if="rest > 0">y {{ rest }} {{ rest === 1 ? 'renglón' : 'renglones' }} más</p>
      </dd>
    </div>
    <div v-if="lines.length" class="order-detail order-detail-wide"><dt>Total</dt><dd><OrderTotals v-bind="totals" hide-label /></dd></div>
  </dl>
</template>
