<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { BranchTransfer, ShortageAction, TransferLine } from '../interfaces/transfer.types'
import { lineName, shortageActionLabels, warningText, type Tone } from '../utils/transfer-presentation'
import TransferShortageResolver from './TransferShortageResolver.vue'

// What was sent and, once received, what arrived (design 01 «Resolver faltante» rows): Enviado · Llegó · Resultado ·
// Avisos. The source resolves each pending shortage here.
const props = defineProps<{ transfer: BranchTransfer; mobile: boolean; canResolve: boolean; disabled?: boolean }>()
const emit = defineEmits<{ resolve: [lineId: string, action: ShortageAction, reason: string] }>()
const received = computed(() => props.transfer.receivedAt !== null)
const lines = computed(() => [...props.transfer.lines].sort((a, b) => a.position - b.position))
const resolvable = computed(() => props.canResolve && props.transfer.direction === 'OUTGOING' && props.transfer.status === 'RECEIVED_WITH_DIFFERENCES')
const pendingLines = computed(() => lines.value.filter(line => (line.shortageQuantity ?? 0) > 0 && !line.shortageResolution))

function result(line: TransferLine): { label: string; tone: Tone } {
  if (props.transfer.status === 'CANCELLED') return { label: 'Cancelado', tone: 'neutral' }
  if (!received.value) return props.transfer.status === 'DRAFT' ? { label: 'Borrador', tone: 'neutral' } : { label: 'En camino', tone: 'info' }
  const short = line.shortageQuantity ?? 0
  const over = line.surplusQuantity ?? 0
  if (short > 0) return line.shortageResolution
    ? { label: `Faltó ${short} · ${shortageActionLabels[line.shortageResolution.action].toLowerCase()}`, tone: 'neutral' }
    : { label: `Falta ${short} · por resolver`, tone: 'warning' }
  // Audit B10: once closed, a surplus is a fact, not something to act on.
  if (over > 0) return { label: `Sobró ${over}`, tone: props.transfer.status === 'RECEIVED' ? 'neutral' : 'warning' }
  return { label: 'Completo', tone: 'success' }
}
// Read gap §4.2: names frozen at receive, both branches see them («Se guardó en …»).
// §11: a line received as 0 (NOT_RECEIVED) has no destination and reads «No llegó» there.
const notReceived = (line: TransferLine) => line.warnings.includes('NOT_RECEIVED')
const savedIn = (line: TransferLine) => line.destinationProductName ? [line.destinationProductName, line.destinationVariantName].filter(Boolean).join(' · ') : notReceived(line) ? warningText('NOT_RECEIVED') : ''
// NOT_RECEIVED already shows in «Se guardó en» when that column is on screen.
const warningsOf = (line: TransferLine) => showDestination.value ? line.warnings.filter(code => code !== 'NOT_RECEIVED') : line.warnings
const showDestination = computed(() => lines.value.some(line => Boolean(line.destinationProductName)))
const lots = (line: TransferLine) => (line.sentLots ?? []).map(lot => `${lot.lotNumber} × ${lot.quantity}`).join(' · ')
</script>

<template>
  <div class="tr-result">
    <ul v-if="mobile" class="tr-cards" aria-label="Productos del traspaso">
      <li v-for="line in lines" :key="line.id" :class="{ 'is-flagged': (line.shortageQuantity ?? 0) > 0 && !line.shortageResolution }">
        <div class="tr-card-top">
          <div class="min-w-0">
            <p class="rc-name">{{ lineName(line) }}</p>
            <p class="rc-sub">Enviado <b class="hf-figure">{{ line.quantity }}</b><template v-if="received"> · llegó <b class="hf-figure">{{ line.receivedQuantity ?? 0 }}</b></template><template v-if="lots(line)"> · {{ lots(line) }}</template></p>
          </div>
          <StatusBadge :label="result(line).label" :tone="result(line).tone" aria-prefix="Resultado:" />
        </div>
        <p v-if="line.destinationProductName" class="rc-sub">Se guardó en <b>{{ savedIn(line) }}</b></p>
        <p v-if="line.surplusNote" class="tr-note">«{{ line.surplusNote }}»</p>
        <p v-if="line.shortageResolution" class="tr-note">«{{ line.shortageResolution.reason }}»<template v-if="line.shortageResolution.resolvedBy"> · {{ line.shortageResolution.resolvedBy.displayName }}</template></p>
        <p v-for="warning in line.warnings" :key="warning" class="tr-notice is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ warningText(warning) }}</p>
        <TransferShortageResolver v-if="resolvable && pendingLines.includes(line)" :line="line" :source-name="transfer.source.name" :disabled="disabled" :primary="pendingLines.length === 1" @resolve="(action, reason) => emit('resolve', line.id, action, reason)" />
      </li>
    </ul>
    <div v-else class="rc-lines" role="table" aria-label="Productos del traspaso">
      <div class="tr-row is-result tr-head" :class="{ 'has-destination': showDestination }" role="row">
        <span role="columnheader">Producto</span><span role="columnheader" class="rc-num">Enviado</span><span role="columnheader" class="rc-num">Llegó</span><span role="columnheader">Resultado</span>
        <span v-if="showDestination" role="columnheader">Se guardó en {{ transfer.destination.name }}</span><span role="columnheader">Avisos</span>
      </div>
      <div v-for="line in lines" :key="line.id" class="tr-line" role="rowgroup">
        <div class="tr-row is-result" :class="{ 'is-flagged': (line.shortageQuantity ?? 0) > 0 && !line.shortageResolution, 'has-destination': showDestination }" role="row">
          <div role="cell" class="rc-cell">
            <span class="rc-name">{{ lineName(line) }}</span>
            <span class="rc-sub"><span v-if="line.sku">{{ line.sku }}</span><span v-if="lots(line)" class="rc-tag"><UIcon name="i-lucide-tag" aria-hidden="true" />{{ lots(line) }}</span></span>
          </div>
          <div role="cell" class="rc-cell rc-num"><span class="rc-fig hf-figure">{{ line.quantity }}</span></div>
          <div role="cell" class="rc-cell rc-num"><span class="rc-fig hf-figure">{{ received ? line.receivedQuantity ?? 0 : '—' }}</span></div>
          <div role="cell" class="rc-cell">
            <StatusBadge :label="result(line).label" :tone="result(line).tone" aria-prefix="Resultado:" />
            <span v-if="line.surplusNote" class="tr-note">«{{ line.surplusNote }}»</span>
            <span v-if="line.shortageResolution" class="tr-note">«{{ line.shortageResolution.reason }}»<template v-if="line.shortageResolution.resolvedBy"> · {{ line.shortageResolution.resolvedBy.displayName }}</template></span>
          </div>
          <div v-if="showDestination" role="cell" class="rc-cell"><span class="tr-dest"><b :title="savedIn(line)">{{ savedIn(line) || '—' }}</b></span></div>
          <div role="cell" class="rc-cell">
            <span v-for="warning in warningsOf(line)" :key="warning" class="tr-notice is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ warningText(warning) }}</span>
            <span v-if="!warningsOf(line).length" class="rc-sub">—</span>
          </div>
        </div>
        <div v-if="resolvable && pendingLines.includes(line)" class="rc-detail-row" role="row">
          <div role="cell" class="tr-detail is-attention">
            <TransferShortageResolver :line="line" :source-name="transfer.source.name" :disabled="disabled" :primary="pendingLines.length === 1" @resolve="(action, reason) => emit('resolve', line.id, action, reason)" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
