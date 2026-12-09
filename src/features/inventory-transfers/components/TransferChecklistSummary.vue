<script setup lang="ts">
import type { ChecklistBlocker } from '@/features/procurement/receipts/utils/receipt-checklist'
import type { ReceiveSummary } from '../utils/transfer-receive'
import { missingText, plural } from '../utils/plural'

// Design 01 sticky summary in the transfer's own words (audit M6): «3 de 4 listos · Falta 1 pieza · Sobra 1», then a
// link to every row that blocks «Recibir». Same look as the receiving summary (.rc-summary).
defineProps<{ summary: ReceiveSummary; placement: 'top' | 'footer' }>()
const emit = defineEmits<{ go: [blocker: ChecklistBlocker] }>()
</script>

<template>
  <div data-testid="transfer-summary" class="rc-summary" :data-placement="placement" aria-live="polite">
    <span v-if="summary.total" class="rc-summary-item is-ok">
      <UIcon name="i-lucide-check" aria-hidden="true" /><b class="hf-figure">{{ summary.complete }} de {{ summary.total }}</b> {{ plural(summary.total, 'listo', 'listos') }}
    </span>
    <span v-if="summary.missingPieces" class="rc-summary-item is-warning">{{ missingText(summary.missingPieces) }}</span>
    <span v-if="summary.extraPieces" class="rc-summary-item is-warning">{{ plural(summary.extraPieces, 'Sobra', 'Sobran') }} {{ summary.extraPieces }}</span>
    <span v-for="blocker in summary.blockers" :key="blocker.key" class="rc-summary-item is-warning">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <button type="button" data-testid="summary-blocker" class="rc-link" @click="emit('go', blocker)">{{ blocker.text }}</button>
    </span>
  </div>
</template>
