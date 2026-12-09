<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import HfRadioCards from '@/core/shared/components/selection/HfRadioCards.vue'
import type { ShortageAction, TransferLine } from '../interfaces/transfer.types'
import { isBulkLine, lineAmount, lineName } from '../utils/transfer-presentation'
import { missingText, plural, thePiecesText } from '../utils/plural'

// Handoff 71 §10.3 and design 01 «Resolver faltante»: the source decides, one line per request, reason required.
const props = defineProps<{ line: TransferLine; sourceName: string; disabled?: boolean; primary: boolean }>()
const emit = defineEmits<{ resolve: [action: ShortageAction, reason: string] }>()
const action = shallowRef<ShortageAction | null>(null)
const reason = shallowRef('')
const missing = computed(() => props.line.shortageQuantity ?? 0)
// Handoff 73 §10.2: the missing kg of a bulk line, always in plural («Faltan 0.100 kg … ¿Qué pasa con ellos?»).
const bulk = computed(() => isBulkLine(props.line))
const kg = computed(() => lineAmount(props.line, missing.value, props.line.shortageQuantityDisplay))
const many = computed(() => bulk.value ? 2 : missing.value)
const title = computed(() => bulk.value ? `Faltan ${kg.value} de ${lineName(props.line)}. ¿Qué pasa con ellos?` : `${missingText(missing.value)} de ${lineName(props.line)}. ¿Qué pasa con ${plural(missing.value, 'ella', 'ellas')}?`)
// Audit M10: «al mismo lote» only when lots left with the line.
const lotCount = computed(() => props.line.sentLots?.length ?? 0)
const where = computed(() => {
  if (!lotCount.value) return ''
  if (bulk.value) return lotCount.value > 1 ? ', a los mismos lotes de donde salieron' : ', al mismo lote de donde salieron'
  return `, ${plural(missing.value, 'al mismo lote de donde salió', 'a los mismos lotes de donde salieron')}`
})
const items = computed(() => [
  { value: 'RETURN_TO_SOURCE', label: `Devolver a ${props.sourceName}`, description: `${bulk.value ? `Los ${kg.value} regresan` : thePiecesText(missing.value, 'regresa', 'regresan')} a tu stock${where.value}. Úsalo si nunca ${plural(many.value, 'salió o vuelve', 'salieron o vuelven')} en el próximo viaje.` },
  { value: 'WRITE_OFF', label: 'Dar de baja', description: `${bulk.value ? 'Se dan por perdidos' : plural(missing.value, 'Se da por perdida', 'Se dan por perdidas')}. No ${plural(many.value, 'regresa', 'regresan')} a ningún stock; queda quién, cuándo y por qué.` },
])
const reasonLength = computed(() => [...reason.value.trim()].length)
const ready = computed(() => action.value !== null && reasonLength.value >= 1 && reasonLength.value <= 500)
// Audit M10: the disabled button says what is missing (design/system.md issue checklist).
const pendingText = computed(() => {
  const parts = [action.value === null ? 'elige qué pasa' : null, reasonLength.value < 1 ? 'escribe el motivo' : null].filter(Boolean)
  return parts.length ? `Falta: ${parts.join(' · ')}` : ''
})
function pick(value: string) { if (value === 'RETURN_TO_SOURCE' || value === 'WRITE_OFF') action.value = value }
function submit() { if (ready.value && !props.disabled) emit('resolve', action.value!, reason.value.trim()) }
const uid = computed(() => `shortage-${props.line.id}`)
</script>

<template>
  <section data-testid="shortage-block" class="tr-shortage" :aria-labelledby="`${uid}-title`">
    <p :id="`${uid}-title`" class="tr-detail-title is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ title }}</p>
    <HfRadioCards class="tr-choices is-two" :items="items" :model-value="action" label="Qué hacer con el faltante" selected-label="" :disabled="disabled" @update:model-value="pick" />
    <label class="order-field"><span class="tr-label">Motivo <span class="tr-hint">(obligatorio)</span></span>
      <input v-model="reason" data-testid="shortage-reason" type="text" maxlength="500" placeholder="Ej. Se quedaron en el camión" :disabled="disabled" />
    </label>
    <p class="tr-notice"><UIcon name="i-lucide-history" aria-hidden="true" />Devolver escribe «Devolución de faltante» en el kardex de {{ sourceName }}. Dar de baja no mueve stock: ya salió al enviar.</p>
    <div class="tr-shortage-actions">
      <span v-if="pendingText" data-testid="shortage-pending" class="tr-pending">{{ pendingText }}</span>
      <button v-if="primary" type="button" data-testid="resolve-shortage" class="hf-primary-control" :disabled="disabled || !ready" @click="submit">Resolver faltante</button>
      <UButton v-else type="button" data-testid="resolve-shortage" color="neutral" variant="outline" :disabled="disabled || !ready" @click="submit">Resolver faltante</UButton>
    </div>
  </section>
</template>
