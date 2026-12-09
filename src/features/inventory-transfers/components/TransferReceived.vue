<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { amountSummary, isBulkLine, lineAmount, lineName, shortDate, statusLabels, statusTones, warningText } from '../utils/transfer-presentation'
import { arrivedText, piecesText, plural } from '../utils/plural'

// Design 04 · 6 «Traspaso recibido» (audit A3): a centered head, then a list where every outcome is a 20px icon in its
// tone, a title and a muted description, left aligned, about 32rem wide: what entered the stock, the copies created,
// what was missing (the source decides), the extra pieces and each warning.
const props = withDefaults(defineProps<{ transfer: BranchTransfer; now: Date; copies?: string[]; copyPrices?: boolean | null }>(), { copies: () => [], copyPrices: null })
const emit = defineEmits<{ view: []; back: [] }>()
type Tone = 'success' | 'warning'
interface Item { key: string; tone: Tone; icon: string; title: string; text: string }
const items = computed<Item[]>(() => {
  const transfer = props.transfer
  // Handoff 73 §10.2 / §12.15: grams of a bulk line are never added to pieces; they read «0.400 kg de Croqueta».
  const unitLines = transfer.lines.filter(line => !isBulkLine(line))
  const bulkLines = transfer.lines.filter(isBulkLine)
  const units = unitLines.reduce((sum, line) => sum + (line.receivedQuantity ?? 0), 0)
  const missing = unitLines.reduce((sum, line) => sum + (line.shortageQuantity ?? 0), 0)
  const extra = unitLines.reduce((sum, line) => sum + (line.surplusQuantity ?? 0), 0)
  const arrivedBulk = bulkLines.filter(line => (line.receivedQuantity ?? 0) > 0)
  const entered = amountSummary([...unitLines, ...arrivedBulk], line => ({ value: line.receivedQuantity ?? 0, display: line.receivedQuantityDisplay })) || piecesText(0)
  const many = arrivedBulk.length > 0 || units !== 1
  const out: Item[] = [{ key: 'in', tone: 'success', icon: 'i-lucide-check', title: `${entered} ${many ? 'entraron' : 'entró'} a tu stock`, text: `«Entrada por traspaso» en el kardex de ${transfer.destination.name}.` }]
  const prices = props.copyPrices === true ? `Con los precios de ${transfer.source.name}` : props.copyPrices === false ? `Sin los precios de ${transfer.source.name}` : `Con los datos de ${transfer.source.name}`
  for (const line of transfer.lines.filter(item => props.copies.includes(item.id) && (item.receivedQuantity ?? 0) > 0)) {
    const name = line.destinationProductName ? [line.destinationProductName, line.destinationVariantName].filter(Boolean).join(' · ') : lineName(line)
    out.push({ key: `copy-${line.id}`, tone: 'success', icon: 'i-lucide-copy', title: `Se creó ${name}`, text: `${prices}. El próximo traspaso de este producto se guarda ahí solo.` })
  }
  if (missing) out.push({ key: 'missing', tone: 'warning', icon: 'i-lucide-triangle-alert', title: arrivedText(missing, 'missing'), text: `Avisamos a ${transfer.source.name} para que decida qué pasa con ${plural(missing, 'ella', 'ellas')}.` })
  if (extra) out.push({ key: 'extra', tone: 'warning', icon: 'i-lucide-triangle-alert', title: arrivedText(extra, 'extra'), text: `${plural(extra, 'Entró', 'Entraron')} sin lote, con la nota que escribiste.` })
  for (const line of bulkLines) {
    if ((line.shortageQuantity ?? 0) > 0) out.push({ key: `missing-${line.id}`, tone: 'warning', icon: 'i-lucide-triangle-alert', title: `Faltaron ${lineAmount(line, line.shortageQuantity, line.shortageQuantityDisplay)} de ${lineName(line)}`, text: `Avisamos a ${transfer.source.name} para que decida qué pasa con ellos.` })
    if ((line.surplusQuantity ?? 0) > 0) out.push({ key: `extra-${line.id}`, tone: 'warning', icon: 'i-lucide-triangle-alert', title: `Sobraron ${lineAmount(line, line.surplusQuantity, line.surplusQuantityDisplay)} de ${lineName(line)}`, text: 'Entraron sin lote, con la nota que escribiste.' })
  }
  for (const line of transfer.lines) for (const code of line.warnings.filter(item => item !== 'NOT_RECEIVED'))
    out.push({ key: `${line.id}-${code}`, tone: 'warning', icon: 'i-lucide-triangle-alert', title: lineName(line), text: warningText(code) })
  return out
})
const meta = computed(() => [shortDate(props.transfer.receivedAt, props.now), props.transfer.destination.name, props.transfer.receivedBy?.displayName].filter(Boolean).join(' · '))
</script>

<template>
  <div data-testid="transfer-received" class="rc-done tr-done" role="status">
    <span class="rc-done-tile"><UIcon name="i-lucide-package-check" aria-hidden="true" /></span>
    <h2>Traspaso {{ transfer.folio }} recibido</h2>
    <p>{{ meta }}</p>
    <StatusBadge :label="statusLabels[transfer.status]" :tone="statusTones[transfer.status]" />
    <ul class="tr-done-list">
      <li v-for="item in items" :key="item.key" data-testid="received-item" class="tr-done-item" :data-tone="item.tone">
        <UIcon :name="item.icon" class="tr-done-icon" aria-hidden="true" />
        <span class="tr-done-copy"><b class="tr-done-title">{{ item.title }}</b><span class="tr-done-text">{{ item.text }}</span></span>
      </li>
    </ul>
    <div class="rc-actions tr-done-actions">
      <UButton type="button" color="neutral" variant="outline" @click="emit('back')">Volver a la lista</UButton>
      <button type="button" class="hf-primary-control" @click="emit('view')">Ver traspaso</button>
    </div>
  </div>
</template>
