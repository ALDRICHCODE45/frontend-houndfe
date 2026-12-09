<script setup lang="ts">
import { computed } from 'vue'
import { decimalMoneyTitle, formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { PurchaseOrder } from '../interfaces/purchase-order.types'
import { closeShortfallOf, taxBasisLabels } from '../utils/order-lines'
// Report 7.5: «Cerrar con faltante» says exactly what it cancels: each pending line with its units and approximate
// amount, then the cancelled total. `lineIds` null = the whole order; an array = only the chosen lines.
const props = defineProps<{ order: PurchaseOrder; lineIds: readonly string[] | null }>()
const shortfall = computed(() => closeShortfallOf(props.order, props.lineIds))
const money = (amount: string, currency: string) => formatDecimalMoney(amount, currency)
const waitingForLines = computed(() => props.lineIds !== null && props.lineIds.length === 0)
</script>

<template>
  <section data-testid="close-shortfall" class="order-shortfall" aria-labelledby="order-shortfall-title">
    <h3 id="order-shortfall-title" class="order-shortfall-title">Se cancela</h3>
    <p v-if="waitingForLines" data-testid="close-shortfall-empty" class="order-hint">Elige los renglones para ver lo que se cancela.</p>
    <p v-else-if="!shortfall.lines.length" data-testid="close-shortfall-empty" class="order-hint">No queda nada pendiente por cancelar.</p>
    <template v-else>
      <ul class="order-shortfall-lines">
        <li v-for="line in shortfall.lines" :key="line.lineId" data-testid="close-shortfall-line" class="order-shortfall-line">
          <span class="order-shortfall-name">{{ line.name }}</span>
          <span class="order-shortfall-qty order-money">{{ line.quantity }}</span>
          <span class="order-shortfall-amount order-money" :title="line.amount ? decimalMoneyTitle(line.amount.amount, line.amount.currency) : undefined">
            <template v-if="line.amount">≈ {{ money(line.amount.amount, line.amount.currency) }} <small>{{ taxBasisLabels[line.amount.taxBasis] }}</small></template>
            <template v-else>Sin costo</template>
          </span>
        </li>
      </ul>
      <div data-testid="close-shortfall-total" class="order-shortfall-total">
        <span>Total cancelado</span>
        <span class="order-shortfall-totals">
          <span v-for="total in shortfall.totals" :key="total.taxBasis" class="order-money">≈ {{ money(total.amount, total.currency) }} <small>{{ taxBasisLabels[total.taxBasis] }}</small></span>
          <span v-if="!shortfall.totals.length" class="order-money">—</span>
          <small v-if="shortfall.missing > 0" class="order-hint">No incluye {{ shortfall.missing }} {{ shortfall.missing === 1 ? 'renglón sin costo' : 'renglones sin costo' }}</small>
        </span>
      </div>
      <p class="order-hint">Importe aproximado: lo pendiente por el costo informado en la orden.</p>
    </template>
  </section>
</template>

<style scoped>
.order-shortfall { display: grid; gap: 8px; font-size: 14px; }
.order-shortfall-title { margin: 0; color: var(--hf-heading); font-size: 14px; font-weight: 600; }
.order-shortfall-lines { display: grid; margin: 0; padding: 0; list-style: none; border: 1px solid var(--hf-border); border-radius: 10px; }
.order-shortfall-line { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; align-items: baseline; padding: 10px 12px; border-bottom: 1px solid var(--hf-border); }
.order-shortfall-line:last-child { border-bottom: 0; }
.order-shortfall-name { grid-column: 1 / -1; min-width: 0; color: var(--hf-heading); font-weight: 600; overflow-wrap: anywhere; }
.order-shortfall-qty { color: var(--hf-muted); text-align: left; }
.order-shortfall-amount { white-space: nowrap; }
.order-shortfall-amount small, .order-shortfall-totals small { color: var(--hf-muted); font-size: 12px; font-weight: 400; }
.order-shortfall-total { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 0 12px; color: var(--hf-heading); font-weight: 600; }
.order-shortfall-totals { display: grid; justify-items: end; gap: 2px; white-space: nowrap; }
.order-hint { margin: 0; }
@media (min-width: 640px) {
  /* N12: the name takes the free width; quantity and amount only what they need. */
  .order-shortfall-line { grid-template-columns: minmax(0, 1fr) auto auto; }
  .order-shortfall-name { grid-column: auto; }
  .order-shortfall-qty { text-align: right; }
  .order-shortfall-amount { text-align: right; }
}
</style>
