<script setup lang="ts">
/**
 * CustomerCreditLine — the picked customer's credit in the POS (handoff 72 §4, customer-credit T1):
 * «Crédito disponible: $50.00 de $100.00 (vence a 15 días)» with «(de la sucursal)» when the limit is
 * the branch's, «Sin límite de crédito» or «Sin crédito», and «Deuda vencida: $30.00» in red. Text
 * always accompanies color. Presentational: the caller passes the block.
 */
import { computed } from 'vue'
import type { CustomerCreditBlock } from '@/features/POS/customers/interfaces/customer.types'
import { describeCustomerCredit } from '@/features/POS/customers/utils/customerCredit'

const props = withDefaults(defineProps<{ credit: CustomerCreditBlock; testId?: string }>(), {
  testId: 'customer-credit-line',
})

const summary = computed(() => describeCustomerCredit(props.credit))
</script>

<template>
  <div class="grid gap-0.5 text-[13px]" :data-testid="testId">
    <p class="text-(--hf-ink)">
      <span class="hf-figure">{{ summary.available }}</span>
      <span v-if="summary.source" class="text-(--hf-muted)"> {{ summary.source }}</span>
    </p>
    <p v-if="summary.overLimit" class="font-semibold text-(--hf-warning)" :data-testid="`${testId}-over-limit`">
      <span class="hf-figure">{{ summary.overLimit }}</span>
    </p>
    <p v-if="summary.overdue" class="font-semibold text-(--hf-danger)" :data-testid="`${testId}-overdue`">
      <span class="hf-figure">{{ summary.overdue }}</span>
    </p>
  </div>
</template>
