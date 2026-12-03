<script setup lang="ts">
/**
 * ShippingSupportWhy — why an order has the apoyo it has (handoff 41 §1, design 04): the cap note
 * («limitado al costo del envío» / «limitado por el tope por pedido») and a «Por qué este apoyo»
 * disclosure, closed by default (design 04 tradeoff: height on 768 px), listing every rule of the
 * policy version with what it gives before the MAX. The winning rule carries «Gana»; a rule the
 * policy does not apply to this delivery is greyed. Shared by the POS order summary and the sale
 * detail order block; the parent renders the «Apoyo · {regla}» line itself.
 */
import { computed, ref, useId } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { ShippingSupport } from '../interfaces/pos-order.types'
import { supportCapText, supportRuleLabel, supportRuleNote } from '../utils/shippingSupport'

const props = defineProps<{ support: ShippingSupport }>()

const open = ref(false)
const listId = useId()

const capText = computed(() => supportCapText(props.support.cappedBy))
/** The first rule of the winning type (the backend picks the first on ties). */
const winnerIndex = computed(() =>
  props.support.winningRule === null ? -1 : props.support.breakdown.findIndex((row) => row.type === props.support.winningRule),
)
const policyText = computed(() =>
  props.support.policyVersion != null
    ? `Política v${props.support.policyVersion} · se da la más alta, no se suman`
    : 'Se da la más alta, no se suman',
)
</script>

<template>
  <div class="hf-support-why">
    <p v-if="capText" class="hf-support-why__cap" data-testid="support-cap">
      <UIcon name="i-lucide-arrow-down-to-line" class="size-3.5 shrink-0" aria-hidden="true" />
      {{ capText }}
    </p>
    <template v-if="support.breakdown.length">
      <button
        type="button"
        class="hf-support-why__toggle"
        data-testid="support-why-toggle"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="listId"
        @click="open = !open"
      >
        <UIcon :name="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-4" aria-hidden="true" />
        Por qué este apoyo
      </button>
      <ul v-if="open" :id="listId" class="hf-support-why__list" data-testid="support-why">
        <li
          v-for="(row, index) in support.breakdown"
          :key="`${row.type}-${index}`"
          class="hf-support-why__rule"
          data-testid="support-why-rule"
          :data-applies="row.applies ? 'true' : 'false'"
          :data-winner="index === winnerIndex ? 'true' : undefined"
        >
          <span class="hf-support-why__label">
            {{ supportRuleLabel(row.type) }}
            <span v-if="supportRuleNote(row, support.freeShippingRemainingCents)" class="hf-support-why__why">
              {{ supportRuleNote(row, support.freeShippingRemainingCents) }}
            </span>
          </span>
          <span class="hf-support-why__fig">{{ row.amountCents > 0 ? formatCentsMXN(row.amountCents) : '—' }}</span>
          <span v-if="index === winnerIndex" class="hf-support-why__win">Gana</span>
        </li>
        <li class="hf-support-why__note">{{ policyText }}</li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.hf-support-why { display: grid; gap: 4px; justify-items: start; }
.hf-support-why__cap { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: var(--hf-warning); }
.hf-support-why__toggle {
  display: inline-flex; align-items: center; gap: 4px; min-height: 28px; padding: 0; border: 0; background: none;
  font-size: 12px; font-weight: 600; color: var(--hf-muted); cursor: pointer;
}
.hf-support-why__toggle:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; border-radius: 4px; }
.hf-support-why__list {
  display: grid; gap: 6px; width: 100%; padding: 10px 12px; border-radius: 8px; background: var(--hf-page); font-size: 12px;
}
.hf-support-why__rule { display: flex; align-items: baseline; gap: 8px; color: var(--hf-ink); }
.hf-support-why__rule[data-winner='true'] { font-weight: 600; color: var(--hf-heading); }
.hf-support-why__rule[data-applies='false'] { color: var(--hf-muted); }
.hf-support-why__label { flex: 1; min-width: 0; }
.hf-support-why__why { display: block; color: var(--hf-muted); font-weight: 400; }
.hf-support-why__fig { font-variant-numeric: tabular-nums; }
.hf-support-why__win {
  display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px;
  background: var(--hf-success); color: var(--hf-surface); font-size: 11px; font-weight: 600;
}
.hf-support-why__note { color: var(--hf-muted); }
</style>
