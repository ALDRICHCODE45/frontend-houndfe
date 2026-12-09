<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import HfRadioCards from '@/core/shared/components/selection/HfRadioCards.vue'
import type { ShortageAction, TransferLine } from '../interfaces/transfer.types'
import { lineName } from '../utils/transfer-presentation'

// Handoff 71 §10.3 and design 01 «Resolver faltante»: the source decides, one line per request, reason required.
const props = defineProps<{ line: TransferLine; sourceName: string; disabled?: boolean; primary: boolean }>()
const emit = defineEmits<{ resolve: [action: ShortageAction, reason: string] }>()
const action = shallowRef<ShortageAction | null>(null)
const reason = shallowRef('')
const missing = computed(() => props.line.shortageQuantity ?? 0)
const pieces = computed(() => `${missing.value} ${missing.value === 1 ? 'pieza' : 'piezas'}`)
const items = computed(() => [
  { value: 'RETURN_TO_SOURCE', label: `Devolver a ${props.sourceName}`, description: `Las ${pieces.value} regresan a tu stock, a los mismos lotes de donde salieron. Úsalo si nunca salieron o vuelven en el próximo viaje.` },
  { value: 'WRITE_OFF', label: 'Dar de baja', description: 'Se dan por perdidas. No regresan a ningún stock; queda quién, cuándo y por qué.' },
])
const reasonLength = computed(() => [...reason.value.trim()].length)
const ready = computed(() => action.value !== null && reasonLength.value >= 1 && reasonLength.value <= 500)
function pick(value: string) { if (value === 'RETURN_TO_SOURCE' || value === 'WRITE_OFF') action.value = value }
function submit() { if (ready.value && !props.disabled) emit('resolve', action.value!, reason.value.trim()) }
const uid = computed(() => `shortage-${props.line.id}`)
</script>

<template>
  <section data-testid="shortage-block" class="tr-shortage" :aria-labelledby="`${uid}-title`">
    <p :id="`${uid}-title`" class="tr-detail-title is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />Faltan {{ pieces }} de {{ lineName(line) }}. ¿Qué pasa con ellas?</p>
    <HfRadioCards :items="items" :model-value="action" label="Qué hacer con el faltante" :disabled="disabled" @update:model-value="pick" />
    <label class="order-field">Motivo <span class="order-hint">(obligatorio)</span>
      <input v-model="reason" data-testid="shortage-reason" type="text" maxlength="500" placeholder="Ej. Se quedaron en el camión" :disabled="disabled" />
    </label>
    <p class="tr-notice"><UIcon name="i-lucide-history" aria-hidden="true" />Devolver escribe «Devolución de faltante» en el kardex de {{ sourceName }}. Dar de baja no mueve stock: ya salió al enviar.</p>
    <div class="tr-shortage-actions">
      <button v-if="primary" type="button" data-testid="resolve-shortage" class="hf-primary-control" :disabled="disabled || !ready" @click="submit">Resolver faltante</button>
      <UButton v-else type="button" data-testid="resolve-shortage" color="neutral" variant="outline" :disabled="disabled || !ready" @click="submit">Resolver faltante</UButton>
    </div>
  </section>
</template>
