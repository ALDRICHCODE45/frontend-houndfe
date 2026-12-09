<script setup lang="ts">
import { computed } from 'vue'
import { arrivingOf } from '../utils/receipt-checklist'
// «Llega ahora»: − / the typed quantity / +. The text stays as typed, so a decimal still reaches validation.
const props = defineProps<{ modelValue: string; name: string; min: number; max?: number | null; pending: number | null; disabled?: boolean; invalid?: boolean; describedby?: string; large?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const count = computed(() => arrivingOf({ quantity: props.modelValue }))
const canAdd = computed(() => props.max === null || props.max === undefined || count.value < props.max)
function step(by: number) { emit('update:modelValue', String(Math.max(props.min, count.value + by))) }
const valueOf = (event: Event) => (event.target as HTMLInputElement).value
const inputLabel = computed(() => `Llega ahora de ${props.name}${props.pending !== null ? `, pendiente ${props.pending}` : ''}`)
</script>

<template>
  <div class="rc-step" :class="{ 'is-invalid': invalid, 'is-large': large }">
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
