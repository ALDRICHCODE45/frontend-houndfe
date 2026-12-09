<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { lineName, shortDate, statusLabels, statusTones, warningText } from '../utils/transfer-presentation'
import { arrivedText, piecesText, plural } from '../utils/plural'

// Design 04 · 6 «Traspaso recibido»: what entered the stock, what was missing (the source decides) and the warnings.
const props = defineProps<{ transfer: BranchTransfer; now: Date }>()
const emit = defineEmits<{ view: []; back: [] }>()
const units = computed(() => props.transfer.lines.reduce((sum, line) => sum + (line.receivedQuantity ?? 0), 0))
const missing = computed(() => props.transfer.lines.reduce((sum, line) => sum + (line.shortageQuantity ?? 0), 0))
const extra = computed(() => props.transfer.lines.reduce((sum, line) => sum + (line.surplusQuantity ?? 0), 0))
const warnings = computed(() => props.transfer.lines.flatMap(line => line.warnings.map(code => ({ key: `${line.id}-${code}`, name: lineName(line), text: warningText(code) }))))
const meta = computed(() => [shortDate(props.transfer.receivedAt, props.now), props.transfer.destination.name, props.transfer.receivedBy?.displayName].filter(Boolean).join(' · '))
</script>

<template>
  <div data-testid="transfer-received" class="rc-done" role="status">
    <span class="rc-done-tile"><UIcon name="i-lucide-package-check" aria-hidden="true" /></span>
    <h2>Traspaso {{ transfer.folio }} recibido</h2>
    <p>{{ meta }}</p>
    <StatusBadge :label="statusLabels[transfer.status]" :tone="statusTones[transfer.status]" />
    <ul class="rc-done-list">
      <li><span><b>{{ piecesText(units) }} {{ plural(units, 'entró', 'entraron') }} a tu stock</b><br>«Entrada por traspaso» en el kardex de {{ transfer.destination.name }}.</span></li>
      <li v-if="missing"><span><b>{{ arrivedText(missing, 'missing') }}</b><br>Avisamos a {{ transfer.source.name }} para que decida qué pasa con {{ plural(missing, 'ella', 'ellas') }}.</span></li>
      <li v-if="extra"><span><b>{{ arrivedText(extra, 'extra') }}</b><br>{{ plural(extra, 'Entró', 'Entraron') }} sin lote, con la nota que escribiste.</span></li>
      <li v-for="warning in warnings" :key="warning.key"><span><b>{{ warning.name }}</b><br>{{ warning.text }}</span></li>
    </ul>
    <div class="rc-actions">
      <UButton type="button" color="neutral" variant="outline" @click="emit('back')">Volver a la lista</UButton>
      <button type="button" class="hf-primary-control" @click="emit('view')">Ver traspaso</button>
    </div>
  </div>
</template>
