<script setup lang="ts">
/**
 * DriverCashCard — «Efectivo en tus manos» (handoff 63 §3.1/§3.2, ODD owner-decisions-permissions T4).
 *
 * Owner S4: cash collected at a stop without a till stays «en manos del repartidor» until a cashier
 * with an open till receives it. The card shows the balance from `GET /driver-cash/me` and hands
 * over EVERYTHING not yet in a handover (`POST /driver-cash/handovers`), declaring what the driver
 * counted. The note is optional (the contract only requires notes from the cashier).
 *
 *   - Rendered only with create:DriverCashHandover (the composable's `allowed`).
 *   - `hideWhenEmpty`: for surfaces where the user is not mainly a driver (manager list) — the
 *     card shows only when something is pending.
 *   - Idempotency-Key: one per attempt; the same key only to resend the same body after an
 *     unanswered request (createAttemptKeys).
 */
import { computed, ref } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { DELIVERY_ROUTE_COPY } from '../copy'
import { useCreateDriverCashHandover, useMyDriverCash } from '../composables/useDriverCash'
import { createAttemptKeys, driverCashErrorMessage } from '../utils/driver-cash.utils'

const props = withDefaults(defineProps<{ hideWhenEmpty?: boolean }>(), { hideWhenEmpty: false })

const copy = DELIVERY_ROUTE_COPY.driverCash
const mine = useMyDriverCash()
const { mutateAsync: createHandover } = useCreateDriverCashHandover()
const attempts = createAttemptKeys()

const formOpen = ref(false)
const declaredCents = ref<number | null>(null)
const amountTextError = ref<string | null>(null)
const notes = ref('')
const submitting = ref(false)
const submitError = ref<string | null>(null)
const uncertain = ref(false)
const success = ref<string | null>(null)

const data = computed(() => mine.data.value)
const pendingCents = computed(() => data.value?.pendingCents ?? 0)
const availableCents = computed(() => data.value?.availableCents ?? 0)
const waitingCents = computed(() => data.value?.inPendingHandoverCents ?? 0)

const visible = computed(() => {
  if (!mine.allowed.value) return false
  if (props.hideWhenEmpty) return pendingCents.value > 0
  return true
})

const amountError = computed<string | null>(() => {
  if (amountTextError.value) return amountTextError.value
  if (declaredCents.value === null || declaredCents.value < 0) return copy.amountRequired
  return null
})
const differs = computed(() => declaredCents.value !== null && declaredCents.value !== availableCents.value)
const canSubmit = computed(() => !amountError.value && !submitting.value)

function openForm(): void {
  declaredCents.value = availableCents.value
  amountTextError.value = null
  notes.value = ''
  submitError.value = null
  uncertain.value = false
  success.value = null
  formOpen.value = true
}

function closeForm(): void {
  if (submitting.value) return
  formOpen.value = false
}

async function submit(): Promise<void> {
  if (!canSubmit.value || declaredCents.value === null) return
  const note = notes.value.trim()
  const payload = { declaredCents: declaredCents.value, ...(note ? { notes: note } : {}) }
  const idempotencyKey = attempts.keyFor(payload)
  submitting.value = true
  submitError.value = null
  try {
    await createHandover({ payload, idempotencyKey })
    attempts.succeeded()
    uncertain.value = false
    formOpen.value = false
    success.value = copy.submitted
  } catch (error) {
    uncertain.value = attempts.failed(error)
    submitError.value = driverCashErrorMessage(error, copy.failed)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section
    v-if="visible"
    class="driver-cash-card"
    data-testid="driver-cash-card"
    aria-labelledby="driver-cash-title"
  >
    <header class="driver-cash-head">
      <UIcon name="i-lucide-wallet" class="size-5 shrink-0 text-muted" aria-hidden="true" />
      <h2 id="driver-cash-title" class="driver-cash-title">{{ copy.title }}</h2>
    </header>

    <p v-if="mine.isError.value" class="text-sm text-(--hf-danger)" role="alert">{{ copy.loadError }}</p>
    <template v-else-if="data">
      <p class="hf-figure driver-cash-amount" data-testid="driver-cash-amount">{{ formatCentsMXN(pendingCents) }}</p>
      <p v-if="pendingCents === 0" class="text-sm text-muted">{{ copy.nothingPending }}</p>
      <p v-else-if="data.since" class="text-xs text-muted">{{ copy.since.replace('{date}', formatShortDateTime(data.since)) }}</p>
      <p v-if="waitingCents > 0" class="text-sm text-muted" data-testid="driver-cash-waiting">
        {{ copy.waitingCashier.replace('{amount}', formatCentsMXN(waitingCents)) }}
      </p>
    </template>

    <p v-if="success" class="text-sm text-(--hf-success)" role="status" data-testid="driver-cash-success">{{ success }}</p>

    <UButton
      v-if="!formOpen && availableCents > 0"
      class="hf-primary-control self-start"
      icon="i-lucide-hand-coins"
      :label="copy.handOver"
      data-testid="driver-cash-hand-over"
      @click="openForm"
    />

    <form v-if="formOpen" class="driver-cash-form" data-testid="driver-cash-form" novalidate @submit.prevent="submit">
      <p class="text-sm text-muted">
        {{ copy.availableLabel }}: <span class="hf-figure text-highlighted">{{ formatCentsMXN(availableCents) }}</span>
      </p>
      <UFormField :label="copy.declaredLabel" :hint="copy.declaredHint" :error="amountError ?? undefined">
        <HfMoneyInput
          data-testid="driver-cash-declared"
          :model-value="declaredCents"
          :disabled="submitting"
          class="w-full"
          @update:model-value="(value: number | null) => { declaredCents = value ; submitError = null }"
          @validation="(error: string | null) => (amountTextError = error)"
        />
      </UFormField>
      <p v-if="differs" class="text-xs text-muted" data-testid="driver-cash-difference-hint">{{ copy.differenceHint }}</p>
      <UFormField :label="copy.notesLabel">
        <UTextarea
          v-model="notes"
          data-testid="driver-cash-notes"
          :rows="2"
          :maxlength="2000"
          :placeholder="copy.notesPlaceholder"
          :disabled="submitting"
          class="w-full"
        />
      </UFormField>
      <div v-if="submitError" class="flex flex-col gap-1" role="alert">
        <p class="text-sm text-(--hf-danger)" data-testid="driver-cash-error">{{ submitError }}</p>
        <p v-if="uncertain" class="text-xs text-muted" data-testid="driver-cash-retry-hint">{{ copy.retryHint }}</p>
      </div>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="soft" :label="copy.cancel" :disabled="submitting" data-testid="driver-cash-cancel" @click="closeForm" />
        <UButton
          class="hf-primary-control"
          :label="copy.submit"
          :loading="submitting"
          :disabled="!canSubmit"
          data-testid="driver-cash-submit"
          @click="submit"
        />
      </div>
    </form>
  </section>
</template>

<style scoped>
.driver-cash-card { display: flex; flex-direction: column; gap: 8px; padding: 16px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); }
.driver-cash-head { display: flex; align-items: center; gap: 8px; }
.driver-cash-title { color: var(--hf-heading); font-size: 16px; font-weight: 600; }
.driver-cash-amount { color: var(--hf-heading); font-size: 24px; font-weight: 600; text-align: left; }
.driver-cash-form { display: flex; flex-direction: column; gap: 12px; padding-top: 8px; border-top: 1px solid var(--hf-border); }
</style>
