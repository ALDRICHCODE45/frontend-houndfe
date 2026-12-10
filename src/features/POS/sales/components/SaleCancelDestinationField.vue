<script setup lang="ts">
/**
 * SaleCancelDestinationField — where the refund of a POS cancel goes (handoff 74 §3, §5.5; T5), as a
 * segmented control (no checkboxes): «Mostrador» (default, no destination: paid at the counter; short
 * so it reads whole at 390px, live check Norte #3), «Transferencia»
 * (CLABE checked here with the backend rule, and the holder) or «Saldo a favor» (only with a
 * customer; before backend T4 the server answers STORE_CREDIT_NOT_AVAILABLE). A server CLABE_INVALID
 * lands on the CLABE field, a STORE_CREDIT_* refusal under the choice.
 */
import { computed } from 'vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import {
  STORE_CREDIT_NEEDS_CUSTOMER,
  validateCancelDestination,
  type CancelDestinationDraft,
  type CancelDestinationType,
  type CancelRefundError,
} from '../utils/saleCancelRefund.utils'
import '../styles/sale-cancel-destination.css'

const props = withDefaults(
  defineProps<{
    modelValue: CancelDestinationDraft
    hasCustomer: boolean
    showErrors?: boolean
    disabled?: boolean
    serverError?: CancelRefundError | null
  }>(),
  { showErrors: false, disabled: false, serverError: null },
)
const emit = defineEmits<{ 'update:modelValue': [value: CancelDestinationDraft] }>()

const items = computed(() => [
  { value: 'COUNTER', label: 'Mostrador' },
  { value: 'BANK_TRANSFER', label: 'Transferencia' },
  { value: 'STORE_CREDIT', label: 'Saldo a favor', disabled: !props.hasCustomer },
])

const help = computed(() => {
  if (props.modelValue.type === 'BANK_TRANSFER') return 'Le devuelves por SPEI a la cuenta del cliente.'
  if (props.modelValue.type === 'STORE_CREDIT') return 'Se abona a su saldo para su próxima compra.'
  const base = 'Se le devuelve en la tienda, como hoy.'
  return props.hasCustomer ? base : `${base} ${STORE_CREDIT_NEEDS_CUSTOMER}`
})

const errors = computed(() => (props.showErrors ? validateCancelDestination(props.modelValue, props.hasCustomer) : {}))
const clabeError = computed(
  () => errors.value.clabe ?? (props.serverError?.field === 'clabe' ? props.serverError.message : undefined),
)
const choiceError = computed(
  () => errors.value.type ?? (props.serverError?.field === 'destination' ? props.serverError.message : undefined),
)

function update(change: Partial<CancelDestinationDraft>) {
  emit('update:modelValue', { ...props.modelValue, ...change })
}
function pick(value: string) {
  if (value === 'COUNTER' || value === 'BANK_TRANSFER' || value === 'STORE_CREDIT') update({ type: value as CancelDestinationType })
}
</script>

<template>
  <section class="space-y-3" data-testid="sale-cancel-destination">
    <p id="sale-cancel-destination-label" class="text-sm font-semibold text-highlighted">¿Cómo se devuelve el dinero?</p>
    <HfSegmented
      class="sale-cancel-destination-choices"
      :items="items"
      :model-value="modelValue.type"
      labelledby="sale-cancel-destination-label"
      :disabled="disabled"
      @update:model-value="pick"
    />
    <p class="text-xs text-muted" data-testid="sale-cancel-destination-help">{{ help }}</p>
    <p v-if="choiceError" class="text-sm font-semibold text-(--hf-danger)" role="alert" data-testid="sale-cancel-destination-error">
      {{ choiceError }}
    </p>

    <template v-if="modelValue.type === 'BANK_TRANSFER'">
      <HfFormField label="CLABE" for="sale-cancel-clabe" help="18 dígitos" :error="clabeError">
        <input
          id="sale-cancel-clabe"
          :value="modelValue.clabe"
          class="hf-field-control w-full hf-figure"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          maxlength="24"
          data-testid="sale-cancel-clabe"
          aria-describedby="sale-cancel-clabe-message"
          :aria-invalid="clabeError ? 'true' : 'false'"
          :disabled="disabled"
          @input="update({ clabe: ($event.target as HTMLInputElement).value })"
        >
      </HfFormField>
      <HfFormField label="Titular de la cuenta" for="sale-cancel-holder" :error="errors.holderName">
        <input
          id="sale-cancel-holder"
          :value="modelValue.holderName"
          class="hf-field-control w-full"
          type="text"
          autocomplete="off"
          maxlength="120"
          data-testid="sale-cancel-holder"
          aria-describedby="sale-cancel-holder-message"
          :aria-invalid="errors.holderName ? 'true' : 'false'"
          :disabled="disabled"
          @input="update({ holderName: ($event.target as HTMLInputElement).value })"
        >
      </HfFormField>
    </template>
  </section>
</template>
