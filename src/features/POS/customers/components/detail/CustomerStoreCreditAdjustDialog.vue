<script setup lang="ts">
/**
 * CustomerStoreCreditAdjustDialog — «Ajustar saldo» (handoff 74 §8.2, update:CustomerStoreCredit).
 * «Agregar» / «Restar» as a segmented control (no checkboxes), the amount and a required reason.
 * Subtracting more than the balance is stopped here; the server's STORE_CREDIT_INSUFFICIENT
 * {availableCents} is shown under the form and nothing is written. One Idempotency-Key per body:
 * a lost answer retries with the same key, an edited body or an answered refusal gets a new one.
 */
import { computed, reactive, shallowRef, useId } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useStoreCreditWrites } from '../../composables/useCustomerStoreCredit'
import { useIdempotentAttempt } from '../../composables/useIdempotentAttempt'
import {
  ADJUSTMENT_DIRECTION_ITEMS,
  STORE_CREDIT_REASON_MAX,
  adjustmentErrors,
  adjustmentPayload,
  isUnanswered,
  storeCreditWriteErrorMessage,
  type AdjustmentDirection,
  type AdjustmentForm,
} from '../../utils/storeCreditForm'

const props = defineProps<{
  open: boolean
  customerId: string
  balanceCents: number
}>()

const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const uid = useId()
const ids = { kind: `${uid}-kind`, amount: `${uid}-amount`, reason: `${uid}-reason` }

const form = reactive<AdjustmentForm>({ direction: 'add', amountCents: null, reason: '' })
const amountParseError = shallowRef<string | null>(null)
const reasonTouched = shallowRef(false)
const saveError = shallowRef<string | null>(null)

const writes = useStoreCreditWrites(() => props.customerId)
const errors = computed(() => adjustmentErrors(form, props.balanceCents))
// The amount message waits for a typed amount; the reason's for the first edit.
const amountError = computed(() => (form.amountCents === null ? null : errors.value.amount))
const reasonError = computed(() => (reasonTouched.value ? errors.value.reason : null))
const valid = computed(() => !errors.value.amount && !errors.value.reason && !amountParseError.value)
const canSave = computed(() => valid.value && !writes.adjusting.value)
const attempt = useIdempotentAttempt(() => (valid.value ? adjustmentPayload(form) : null))

function onDirection(value: string) {
  if (value === 'add' || value === 'subtract') form.direction = value as AdjustmentDirection
}

function onReason(value: string) {
  form.reason = value
  reasonTouched.value = true
}

function close() {
  if (!writes.adjusting.value) emit('update:open', false)
}

async function save() {
  if (!canSave.value) return
  saveError.value = null
  try {
    await writes.adjust(adjustmentPayload(form), attempt.key.value)
    emit('update:open', false)
  } catch (error) {
    saveError.value = storeCreditWriteErrorMessage(error, 'adjust')
    if (!isUnanswered(error)) attempt.renew()
  }
}
</script>

<template>
  <UModal
    :open="open"
    title="Ajustar saldo a favor"
    :description="`Saldo actual: ${formatCentsMXN(balanceCents)}`"
    :dismissible="!writes.adjusting.value"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay clients-form-portal hf-dialog' }"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #body>
      <form class="grid gap-4" data-testid="store-credit-adjust-dialog" @submit.prevent="save">
        <div class="grid gap-1.5">
          <p :id="ids.kind" class="text-[13px] font-semibold text-(--hf-ink)">Movimiento</p>
          <HfSegmented
            data-testid="store-credit-adjust-kind"
            :items="ADJUSTMENT_DIRECTION_ITEMS"
            :model-value="form.direction"
            :labelledby="ids.kind"
            @update:model-value="onDirection"
          />
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.amount" class="text-[13px] font-semibold text-(--hf-ink)">Monto</label>
          <HfMoneyInput
            :id="ids.amount"
            v-model="form.amountCents"
            data-testid="store-credit-adjust-amount"
            :min-cents="0"
            :error="amountError"
            @validation="amountParseError = $event"
          />
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.reason" class="text-[13px] font-semibold text-(--hf-ink)">Motivo</label>
          <UTextarea
            :id="ids.reason"
            :model-value="form.reason"
            data-testid="store-credit-adjust-reason"
            :rows="2"
            :maxlength="STORE_CREDIT_REASON_MAX"
            placeholder="Por ejemplo: se abonó dos veces"
            class="w-full"
            :aria-invalid="reasonError ? 'true' : undefined"
            @update:model-value="onReason(String($event ?? ''))"
          />
          <p v-if="reasonError" class="text-[13px] text-(--hf-danger)" role="alert">{{ reasonError }}</p>
        </div>

        <p
          v-if="saveError"
          class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
          role="alert"
          data-testid="store-credit-adjust-error"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{{ saveError }}</span>
        </p>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          label="Cancelar"
          :disabled="writes.adjusting.value"
          @click="close"
        />
        <UButton
          type="button"
          color="primary"
          label="Guardar ajuste"
          data-testid="store-credit-adjust-save"
          :loading="writes.adjusting.value"
          :disabled="!canSave"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>
