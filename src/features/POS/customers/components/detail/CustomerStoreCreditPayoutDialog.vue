<script setup lang="ts">
/**
 * CustomerStoreCreditPayoutDialog — «Pasar a transferencia» (handoff 74 §8.3,
 * update:CustomerStoreCredit). Moves part or all of the balance to a pending BANK_TRANSFER refund:
 * amount up to the balance, the CLABE (18 digits and its check digit, checked here with the
 * server's rule; CLABE_INVALID still answered), the holder and a reason. After it, a link to the
 * new refund in «Reembolsos» (`/pos/reembolsos?reembolso=<id>`), where it is paid like any other.
 */
import { computed, reactive, shallowRef, useId } from 'vue'
import { RouterLink } from 'vue-router'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useStoreCreditWrites } from '../../composables/useCustomerStoreCredit'
import { useIdempotentAttempt } from '../../composables/useIdempotentAttempt'
import {
  STORE_CREDIT_HOLDER_MAX,
  STORE_CREDIT_REASON_MAX,
  isUnanswered,
  payoutErrors,
  payoutPayload,
  refundLink,
  storeCreditWriteErrorMessage,
  type PayoutForm,
} from '../../utils/storeCreditForm'

const props = defineProps<{
  open: boolean
  customerId: string
  balanceCents: number
}>()

const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const uid = useId()
const ids = { amount: `${uid}-amount`, clabe: `${uid}-clabe`, holder: `${uid}-holder`, reason: `${uid}-reason` }

const form = reactive<PayoutForm>({ amountCents: null, clabe: '', holderName: '', reason: '' })
const touched = reactive({ clabe: false, holder: false, reason: false })
const amountParseError = shallowRef<string | null>(null)
const saveError = shallowRef<string | null>(null)
/** After success: the new balance and the refund to open (null id = the answer did not carry it). */
const done = shallowRef<{ balanceCents: number; refundId: string | null } | null>(null)

const writes = useStoreCreditWrites(() => props.customerId)
const errors = computed(() => payoutErrors(form, props.balanceCents))
const shown = computed(() => ({
  amount: form.amountCents === null ? null : errors.value.amount,
  clabe: touched.clabe ? errors.value.clabe : null,
  holder: touched.holder ? errors.value.holder : null,
  reason: touched.reason ? errors.value.reason : null,
}))
const valid = computed(
  () => !errors.value.amount && !errors.value.clabe && !errors.value.holder && !errors.value.reason && !amountParseError.value,
)
const canSave = computed(() => valid.value && !writes.paying.value && !done.value)
const attempt = useIdempotentAttempt(() => (valid.value ? payoutPayload(form) : null))

function edit(field: 'clabe' | 'holderName' | 'reason', value: unknown) {
  form[field] = String(value ?? '')
  touched[field === 'holderName' ? 'holder' : field] = true
}

function close() {
  if (!writes.paying.value) emit('update:open', false)
}

async function save() {
  if (!canSave.value) return
  saveError.value = null
  try {
    done.value = await writes.payout(payoutPayload(form), attempt.key.value)
  } catch (error) {
    saveError.value = storeCreditWriteErrorMessage(error, 'payout')
    if (!isUnanswered(error)) attempt.renew()
  }
}
</script>

<template>
  <UModal
    :open="open"
    title="Pasar saldo a transferencia"
    :description="`Saldo disponible: ${formatCentsMXN(balanceCents)}. Se crea un reembolso por transferencia pendiente de pagar.`"
    :dismissible="!writes.paying.value"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay clients-form-portal hf-dialog' }"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #body>
      <div v-if="done" class="grid gap-2" role="status" data-testid="store-credit-payout-done">
        <p class="text-sm text-(--hf-ink)">
          Listo: se creó el reembolso por transferencia. Saldo a favor:
          <span class="hf-figure font-semibold">{{ formatCentsMXN(done.balanceCents) }}</span>.
        </p>
        <RouterLink
          v-if="done.refundId"
          :to="refundLink(done.refundId)"
          class="inline-flex items-center gap-1 text-sm font-medium text-(--hf-action) underline-offset-2 hover:underline"
          data-testid="store-credit-payout-refund-link"
        >
          Ver el reembolso
          <UIcon name="i-lucide-arrow-right" class="size-4" aria-hidden="true" />
        </RouterLink>
        <p v-else class="text-[13px] text-(--hf-muted)">Lo encuentras en «Reembolsos».</p>
      </div>

      <form v-else class="grid gap-4" data-testid="store-credit-payout-dialog" @submit.prevent="save">
        <div class="grid gap-1.5">
          <label :for="ids.amount" class="text-[13px] font-semibold text-(--hf-ink)">Monto</label>
          <HfMoneyInput
            :id="ids.amount"
            v-model="form.amountCents"
            data-testid="store-credit-payout-amount"
            :min-cents="0"
            :error="shown.amount"
            @validation="amountParseError = $event"
          />
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.clabe" class="text-[13px] font-semibold text-(--hf-ink)">CLABE</label>
          <UInput
            :id="ids.clabe"
            :model-value="form.clabe"
            data-testid="store-credit-payout-clabe"
            inputmode="numeric"
            autocomplete="off"
            placeholder="18 dígitos"
            class="w-full"
            :aria-invalid="shown.clabe ? 'true' : undefined"
            @update:model-value="edit('clabe', $event)"
          />
          <p v-if="shown.clabe" class="text-[13px] text-(--hf-danger)" role="alert" data-testid="store-credit-payout-clabe-error">
            {{ shown.clabe }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.holder" class="text-[13px] font-semibold text-(--hf-ink)">Titular de la cuenta</label>
          <UInput
            :id="ids.holder"
            :model-value="form.holderName"
            data-testid="store-credit-payout-holder"
            :maxlength="STORE_CREDIT_HOLDER_MAX"
            autocomplete="off"
            class="w-full"
            :aria-invalid="shown.holder ? 'true' : undefined"
            @update:model-value="edit('holderName', $event)"
          />
          <p v-if="shown.holder" class="text-[13px] text-(--hf-danger)" role="alert">{{ shown.holder }}</p>
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.reason" class="text-[13px] font-semibold text-(--hf-ink)">Motivo</label>
          <UTextarea
            :id="ids.reason"
            :model-value="form.reason"
            data-testid="store-credit-payout-reason"
            :rows="2"
            :maxlength="STORE_CREDIT_REASON_MAX"
            placeholder="Por ejemplo: el cliente pidió su dinero"
            class="w-full"
            :aria-invalid="shown.reason ? 'true' : undefined"
            @update:model-value="edit('reason', $event)"
          />
          <p v-if="shown.reason" class="text-[13px] text-(--hf-danger)" role="alert">{{ shown.reason }}</p>
        </div>

        <p
          v-if="saveError"
          class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
          role="alert"
          data-testid="store-credit-payout-error"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{{ saveError }}</span>
        </p>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <template v-if="done">
          <UButton type="button" color="neutral" variant="outline" label="Cerrar" @click="close" />
        </template>
        <template v-else>
          <UButton
            type="button"
            color="neutral"
            variant="outline"
            label="Cancelar"
            :disabled="writes.paying.value"
            @click="close"
          />
          <UButton
            type="button"
            color="primary"
            label="Pasar a transferencia"
            data-testid="store-credit-payout-save"
            :loading="writes.paying.value"
            :disabled="!canSave"
            @click="save"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
