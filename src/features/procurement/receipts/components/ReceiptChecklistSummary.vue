<script setup lang="ts">
import type { ChecklistBlocker, ChecklistSummary } from '../utils/receipt-checklist'
// «2 de 4 productos completos · Falta mercancía en 1 producto · Costo cambia en 1», then a link to every row that blocks.
defineProps<{ summary: ChecklistSummary; placement: 'top' | 'footer' }>()
const emit = defineEmits<{ go: [blocker: ChecklistBlocker] }>()
</script>

<template>
  <div data-testid="receipt-summary" class="rc-summary" :data-placement="placement" aria-live="polite">
    <!-- Report 7.7: the green check only when every product is complete; «0 de 1» is a plain count. -->
    <span v-if="summary.total" data-testid="summary-complete" class="rc-summary-item" :class="summary.complete === summary.total ? 'is-ok' : 'is-count'">
      <UIcon v-if="summary.complete === summary.total" name="i-lucide-check" aria-hidden="true" /><b class="hf-figure">{{ summary.complete }} de {{ summary.total }}</b> {{ summary.total === 1 ? 'producto completo' : 'productos completos' }}
    </span>
    <span v-if="summary.short" data-testid="summary-short" class="rc-summary-item is-warning">Falta mercancía en {{ summary.short }} {{ summary.short === 1 ? 'producto' : 'productos' }}</span>
    <span v-if="summary.over" data-testid="summary-over" class="rc-summary-item is-warning">Sobra mercancía en {{ summary.over }} {{ summary.over === 1 ? 'producto' : 'productos' }}</span>
    <span v-if="summary.costChanges" data-testid="summary-cost" class="rc-summary-item is-warning">Costo cambia en {{ summary.costChanges }}</span>
    <span v-for="blocker in summary.blockers" :key="blocker.key" class="rc-summary-item is-warning">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <button type="button" data-testid="summary-blocker" class="rc-link" @click="emit('go', blocker)">{{ blocker.text }}</button>
    </span>
  </div>
</template>
