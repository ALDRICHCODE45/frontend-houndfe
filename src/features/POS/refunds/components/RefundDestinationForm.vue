<script setup lang="ts">
/**
 * RefundDestinationForm — «Cambiar destino» (handoff 74 §5.5): transfer to the customer's account
 * (CLABE + holder, checked here with the backend rule: 18 digits and the check digit) or store
 * credit (needs a customer; credited at once and SETTLED, doc 74 «Diferencias (T4)» 7). A store-credit
 * payout refund cannot go back to store credit (`allowStoreCredit: false`, REFUND_DESTINATION_NOT_ALLOWED).
 * A reason is asked for the history. The parent sends the PATCH with `expectedVersion` and shows
 * server errors; a server `CLABE_INVALID` lands on the CLABE field through `serverClabeError`.
 */
import { computed, reactive, shallowRef } from 'vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import { HfRadioCards } from '@/core/shared/components/selection'
import type {
  RefundDestination,
  RefundDestinationInput,
  RefundDestinationType,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import { clabeDigits, validateClabe } from '@/core/shared/payments/clabe'

const props = withDefaults(defineProps<{
  current: RefundDestination | null
  hasCustomer: boolean
  /** False for a STORE_CREDIT_PAYOUT refund: only another account is offered. */
  allowStoreCredit?: boolean
  saving: boolean
  serverClabeError?: string | null
}>(), { allowStoreCredit: true, serverClabeError: null })

const emit = defineEmits<{
  submit: [value: { reason: string; destination: RefundDestinationInput }]
  cancel: []
}>()

const STORE_CREDIT_NEEDS_CUSTOMER = 'Para abonar a saldo a favor, la venta necesita un cliente.'

const form = reactive({
  type: (props.current?.type === 'STORE_CREDIT' && props.hasCustomer && props.allowStoreCredit
    ? 'STORE_CREDIT'
    : 'BANK_TRANSFER') as RefundDestinationType,
  clabe: '',
  holderName: props.current?.type === 'BANK_TRANSFER' ? props.current.holderName : '',
  reason: '',
})
const tried = shallowRef(false)

const typeItems = computed(() => [
  {
    value: 'BANK_TRANSFER',
    label: 'Transferencia a su cuenta',
    description: 'Le devuelves por SPEI a la CLABE del cliente.',
  },
  ...(props.allowStoreCredit
    ? [
        {
          value: 'STORE_CREDIT',
          label: 'Saldo a favor',
          description: props.hasCustomer
            ? 'Se abona todo lo pendiente a su saldo al momento y el reembolso queda pagado.'
            : STORE_CREDIT_NEEDS_CUSTOMER,
          disabled: !props.hasCustomer,
        },
      ]
    : []),
])
const typeModel = computed({
  get: () => form.type,
  set: (value: string | null) => {
    if (value === 'BANK_TRANSFER' || value === 'STORE_CREDIT') form.type = value
  },
})

const errors = computed(() => {
  const result: { clabe?: string; holderName?: string; reason?: string } = {}
  if (form.type === 'BANK_TRANSFER') {
    const clabe = validateClabe(form.clabe)
    if (clabe) result.clabe = clabe
    const holder = form.holderName.trim()
    if (holder.length < 2 || holder.length > 120) result.holderName = 'Escribe el nombre del titular (2 a 120 caracteres).'
  }
  const reason = form.reason.trim()
  if (!reason) result.reason = 'Escribe el motivo del cambio.'
  else if (reason.length > 500) result.reason = 'El motivo admite hasta 500 caracteres.'
  return result
})
const shown = computed(() => (tried.value ? errors.value : {}))
const clabeError = computed(() => shown.value.clabe ?? props.serverClabeError ?? undefined)

function submit() {
  tried.value = true
  if (Object.keys(errors.value).length) return
  const destination: RefundDestinationInput =
    form.type === 'BANK_TRANSFER'
      ? { type: 'BANK_TRANSFER', clabe: clabeDigits(form.clabe), holderName: form.holderName.trim() }
      : { type: 'STORE_CREDIT' }
  emit('submit', { reason: form.reason.trim(), destination })
}
</script>

<template>
  <form class="refund-settle__form" novalidate data-testid="destination-form" @submit.prevent="submit">
    <h3 class="refund-settle__section">Cambiar destino</h3>
    <HfRadioCards v-model="typeModel" :items="typeItems" label="Destino del dinero" />

    <template v-if="form.type === 'BANK_TRANSFER'">
      <HfFormField label="CLABE" for="destination-clabe" help="18 dígitos" :error="clabeError">
        <input
          id="destination-clabe"
          v-model="form.clabe"
          class="hf-field-control w-full hf-figure"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          maxlength="24"
          data-testid="destination-clabe"
          aria-describedby="destination-clabe-message"
          :aria-invalid="clabeError ? 'true' : 'false'"
        >
      </HfFormField>
      <HfFormField label="Titular de la cuenta" for="destination-holder" :error="shown.holderName">
        <input
          id="destination-holder"
          v-model="form.holderName"
          class="hf-field-control w-full"
          type="text"
          autocomplete="off"
          maxlength="120"
          data-testid="destination-holder"
          aria-describedby="destination-holder-message"
          :aria-invalid="shown.holderName ? 'true' : 'false'"
        >
      </HfFormField>
    </template>
    <p v-else-if="!hasCustomer" class="refund-detail__inline-error" role="alert">{{ STORE_CREDIT_NEEDS_CUSTOMER }}</p>

    <HfFormField label="Motivo del cambio" for="destination-reason" :error="shown.reason">
      <textarea
        id="destination-reason"
        v-model="form.reason"
        class="hf-field-control w-full refund-detail__textarea"
        rows="2"
        maxlength="500"
        data-testid="destination-reason"
        aria-describedby="destination-reason-message"
        :aria-invalid="shown.reason ? 'true' : 'false'"
      />
    </HfFormField>

    <div class="refund-detail__form-actions">
      <UButton type="button" color="neutral" variant="ghost" :disabled="saving" @click="emit('cancel')">
        Volver
      </UButton>
      <UButton
        type="button"
        class="hf-primary-control"
        data-testid="save-destination"
        :loading="saving"
        :disabled="saving"
        @click="submit"
      >
        Guardar destino
      </UButton>
    </div>
  </form>
</template>
