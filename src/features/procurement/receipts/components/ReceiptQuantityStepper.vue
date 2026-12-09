<script setup lang="ts">
import { computed } from 'vue'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import { arrivingOf } from '../utils/receipt-checklist'
// «Llega ahora»: − / the typed quantity / +. The text stays as typed, so a decimal still reaches validation.
// Shared with branch transfers (handoff 71): `referenceLabel` names the reference figure («enviado» there).
// Bulk (handoff 73 §10): with `unit` it is a kg / l field with the unit as trailing text (as the POS bulk dialog),
// no − / +, typed with up to 3 decimals; `pendingLabel` writes the reference in kg («1.250 kg»).
const props = withDefaults(defineProps<{ modelValue: string; name: string; min: number; max?: number | null; pending: number | null; pendingLabel?: string; unit?: BulkDisplayUnit | null; disabled?: boolean; invalid?: boolean; describedby?: string; large?: boolean; referenceLabel?: string; quantityLabel?: string }>(), { max: undefined, pendingLabel: undefined, unit: null, describedby: undefined, referenceLabel: 'pendiente', quantityLabel: 'Llega ahora' })
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const count = computed(() => arrivingOf({ quantity: props.modelValue }))
const canAdd = computed(() => props.max === null || props.max === undefined || count.value < props.max)
function step(by: number) { emit('update:modelValue', String(Math.max(props.min, count.value + by))) }
const valueOf = (event: Event) => (event.target as HTMLInputElement).value
const reference = computed(() => props.pendingLabel ?? (props.pending !== null ? String(props.pending) : null))
const inputLabel = computed(() => `${props.quantityLabel} de ${props.name}${props.unit ? ` en ${props.unit}` : ''}${reference.value !== null ? `, ${props.referenceLabel} ${reference.value}` : ''}`)
</script>

<template>
  <div v-if="unit" class="rc-step is-bulk" :class="{ 'is-invalid': invalid, 'is-large': large }">
    <input
      data-testid="line-quantity" class="rc-step-input hf-figure" type="text" inputmode="decimal" autocomplete="off" placeholder="0.000" :value="modelValue" :disabled="disabled"
      :aria-label="inputLabel" :aria-invalid="invalid ? 'true' : undefined" :aria-describedby="describedby"
      @input="emit('update:modelValue', valueOf($event))"
    />
    <span data-testid="line-quantity-unit" class="rc-step-unit" aria-hidden="true">{{ unit }}</span>
  </div>
  <div v-else class="rc-step" :class="{ 'is-invalid': invalid, 'is-large': large }">
    <button type="button" data-testid="line-step-down" class="rc-step-button" :aria-label="`Restar 1 a ${name}`" :disabled="disabled || count <= min" @click="step(-1)">
      <UIcon name="i-lucide-minus" aria-hidden="true" />
    </button>
    <input
      data-testid="line-quantity" class="rc-step-input hf-figure" type="text" inputmode="numeric" :value="modelValue" :disabled="disabled"
      :aria-label="inputLabel" :aria-invalid="invalid ? 'true' : undefined" :aria-describedby="describedby"
      @input="emit('update:modelValue', valueOf($event))"
    />
    <button type="button" data-testid="line-step-up" class="rc-step-button" :aria-label="canAdd ? `Sumar 1 a ${name}` : `Sumar 1 a ${name}, no disponible: la sucursal no permite más`" :disabled="disabled || !canAdd" @click="step(1)">
      <UIcon name="i-lucide-plus" aria-hidden="true" />
    </button>
  </div>
</template>
