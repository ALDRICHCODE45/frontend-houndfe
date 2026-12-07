<script setup lang="ts">
/**
 * CollectStopPaymentSheet — handoff 48 §3.2 (D24 / ENVIOS-05): the driver collects the stop
 * balance at the door. «el cobro queda registrado»: the backend records the signed-in driver as
 * the collector (`SalePayment.userId`).
 *
 *   - Methods: the same catalog as the POS charge (`GET /sales/payment-methods` via
 *     useSalePaymentMethods, D11 / D31) — the active rows ARE the tiles (buildCatalogMethodOptions:
 *     no fixed tile beside them, so no duplicates); only an empty catalog falls back to the 4 fixed
 *     tenders (also when the user lacks `read:Sale`, which the catalog needs: no request then, T7 B2).
 *     One tender per collection (the door case); a catalog row sends its category as
 *     `method` plus its `paymentMethodId`.
 *   - Amount: starts at the open balance; a partial amount is allowed, more than the balance or
 *     zero is not. Reference is optional (never sent blank).
 *   - Cash: goes into the driver's single own OPEN till when there is one (same source as the POS,
 *     useCashSaleSession); otherwise it is sent without `cashSessionId` and the sheet says the cash
 *     stays under the driver's name. Card/transfer/«Vales»/«Otro» never carry a till (no change).
 *   - Idempotency-Key: a NEW key per attempt; the SAME key only to resend the same body after an
 *     unanswered request (network), so a retry can never charge twice. A definite answer (any HTTP
 *     response) ends the attempt.
 *   - The sheet owns the `useCollectStopPayment` call; the composable refreshes the route (the stop
 *     balance) and toasts. A failure keeps the sheet open with the Spanish reason.
 */
import { computed, ref, watch } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useSalePaymentMethods } from '@/features/POS/sales/composables/useSalePaymentMethods'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'
import {
  buildCatalogMethodOptions,
  paymentMethodTileKey,
  type PaymentMethodTile,
} from '@/features/POS/sales/utils/paymentMethodTile.utils'
import { useCashSaleSession } from '@/features/POS/cash-register/composables/useCashSaleSession'
import '@/core/shared/components/payments/payment-sheet.css'
import { DELIVERY_ROUTE_COPY } from '../copy'
import { useCollectStopPayment } from '../composables/useCollectStopPayment'
import { resolveStopActionErrorMessage } from '../interfaces/errors'
import type {
  DeliveryRouteStop,
  StopPaymentEntry,
  StopPaymentRequest,
} from '../interfaces/delivery-route.types'

const props = withDefaults(defineProps<{
  open: boolean
  routeId: string
  stop?: DeliveryRouteStop | null
}>(), { stop: null })

const emit = defineEmits<{
  'update:open': [value: boolean]
  collected: []
}>()

const copy = DELIVERY_ROUTE_COPY.cockpit.collect
const { mutateAsync: collect } = useCollectStopPayment()
const authStore = useAuthStore()
// T7 B2: `GET /sales/payment-methods` needs `read:Sale`; the default Repartidor role lacks it, so the
// catalog is not requested and the sheet offers the fixed tenders (cash needs no catalog).
const { data: projection } = useSalePaymentMethods({ enabled: () => authStore.userCan('read', 'Sale') })
const cashSaleSession = useCashSaleSession()

const methodOptions = computed<PaymentMethodTile[]>(() => buildCatalogMethodOptions(projection.value ?? []))
const debtCents = computed(() => props.stop?.balance?.debtCents ?? 0)

const selectedKey = ref<string | null>(null)
const amountCents = ref<number | null>(null)
const amountTextError = ref<string | null>(null)
const reference = ref('')
const submitting = ref(false)
const submitError = ref<string | null>(null)
const uncertain = ref(false)

// The attempt in flight / left unanswered: its key and the exact body it carried.
let attemptKey: string | null = null
let attemptBody: string | null = null

const selected = computed(() => methodOptions.value.find((tile) => paymentMethodTileKey(tile) === selectedKey.value) ?? null)
const isCash = computed(() => selected.value?.value === 'cash')
const openTillId = computed<string | null>(() => {
  const sessions = cashSaleSession.availableSessions.value
  return sessions.length === 1 ? sessions[0]!.id : null
})

const amountError = computed<string | null>(() => {
  if (!selected.value) return null
  if (amountTextError.value) return amountTextError.value
  if (amountCents.value === null || amountCents.value <= 0) return copy.amountRequired
  if (amountCents.value > debtCents.value) return copy.amountTooHigh
  return null
})
const canSubmit = computed(
  () => !!props.stop && !!selected.value && !amountError.value && !submitting.value && debtCents.value > 0,
)

watch(
  () => [props.open, props.stop?.id] as const,
  ([open]) => {
    if (!open) return
    selectedKey.value = null
    amountCents.value = debtCents.value > 0 ? debtCents.value : null
    amountTextError.value = null
    reference.value = ''
    submitError.value = null
    uncertain.value = false
    attemptKey = null
    attemptBody = null
    // Fresh own/OPEN tills each time the sheet opens (a till may have opened meanwhile).
    void cashSaleSession.refetch()
  },
  { immediate: true },
)

function pick(tile: PaymentMethodTile): void {
  if (submitting.value) return
  selectedKey.value = paymentMethodTileKey(tile)
  submitError.value = null
}

function buildPayload(): StopPaymentRequest | null {
  const tile = selected.value
  if (!tile || amountCents.value === null) return null
  const entry: StopPaymentEntry = { method: tile.value, amountCents: amountCents.value }
  if (tile.paymentMethodId) entry.paymentMethodId = tile.paymentMethodId
  const referenceText = reference.value.trim()
  if (referenceText && !isCash.value) entry.reference = referenceText
  const payload: StopPaymentRequest = { payments: [entry] }
  if (isCash.value && openTillId.value) payload.cashSessionId = openTillId.value
  return payload
}

function close(): void {
  if (!submitting.value) emit('update:open', false)
}

async function submit(): Promise<void> {
  const stop = props.stop
  const payload = buildPayload()
  if (!canSubmit.value || !stop || !payload) return
  const body = JSON.stringify(payload)
  // Same body after an unanswered request → same key (a safe resend); anything else is a new attempt.
  if (!(uncertain.value && attemptKey && attemptBody === body)) {
    attemptKey = newIdempotencyKey()
    attemptBody = body
  }
  submitting.value = true
  submitError.value = null
  try {
    await collect({ id: props.routeId, stopId: stop.id, payload, idempotencyKey: attemptKey! })
    attemptKey = null
    attemptBody = null
    uncertain.value = false
    submitting.value = false
    emit('collected')
    emit('update:open', false)
  } catch (error) {
    const answered = !!(error as { response?: unknown } | null)?.response
    uncertain.value = !answered
    if (answered) {
      attemptKey = null
      attemptBody = null
    }
    submitError.value = resolveStopActionErrorMessage(error, copy.failed)
    submitting.value = false
  }
}
</script>

<template>
  <USlideover
    :open="open"
    :title="copy.title"
    :description="copy.description"
    :dismissible="!submitting"
    inset
    :ui="{ content: 'sm:max-w-lg hf-theme hf-ui hf-form-overlay delivery-routes-form-portal' }"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #body>
      <div class="flex flex-col gap-5" data-testid="collect-body">
        <div class="hf-pay-total" data-testid="collect-debt">
          <p class="hf-pay-total-label">{{ copy.debtLabel }}</p>
          <p class="hf-figure hf-pay-total-value">{{ formatCentsMXN(debtCents) }}</p>
          <p v-if="stop?.saleFolio" class="text-xs text-muted">{{ stop.saleFolio }}</p>
        </div>

        <section class="flex flex-col gap-3">
          <p class="text-sm font-semibold text-highlighted">{{ copy.methodsLabel }}</p>
          <div class="hf-pay-methods" role="radiogroup" :aria-label="copy.methodsLabel">
            <button
              v-for="tile in methodOptions"
              :key="paymentMethodTileKey(tile)"
              type="button"
              role="radio"
              class="hf-pay-tile"
              :data-testid="`collect-method-${paymentMethodTileKey(tile)}`"
              :aria-checked="selectedKey === paymentMethodTileKey(tile)"
              :aria-pressed="selectedKey === paymentMethodTileKey(tile)"
              :disabled="submitting"
              @click="pick(tile)"
            >
              <UIcon :name="tile.icon" class="hf-pay-tile-icon" />
              <p class="hf-pay-tile-label">{{ tile.label }}</p>
              <p v-if="tile.kind === 'custom' && tile.subtitle?.trim()" class="hf-pay-tile-subtitle text-muted">{{ tile.subtitle }}</p>
            </button>
          </div>
        </section>

        <template v-if="selected">
          <UFormField :label="copy.amountLabel" :error="amountError ?? undefined">
            <HfMoneyInput
              data-testid="collect-amount"
              :model-value="amountCents"
              :disabled="submitting"
              class="w-full"
              @update:model-value="(value: number | null) => { amountCents = value ; submitError = null }"
              @validation="(error: string | null) => (amountTextError = error)"
            />
          </UFormField>

          <UFormField v-if="!isCash" :label="copy.referenceLabel">
            <UInput
              v-model="reference"
              data-testid="collect-reference"
              :placeholder="copy.referencePlaceholder"
              :disabled="submitting"
              class="w-full"
            />
          </UFormField>

          <p v-if="isCash" class="text-xs text-muted" data-testid="collect-cash-note">
            {{ openTillId ? copy.cashIntoTill : copy.cashWithoutTill }}
          </p>
        </template>

        <div v-if="submitError" class="flex flex-col gap-1" role="alert">
          <p class="text-sm text-(--hf-danger)" data-testid="collect-error">{{ submitError }}</p>
          <p v-if="uncertain" class="text-xs text-muted" data-testid="collect-retry-hint">{{ copy.retryHint }}</p>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="soft" :label="copy.cancel" :disabled="submitting" data-testid="collect-cancel" @click="close" />
        <UButton
          class="hf-primary-control"
          :label="copy.submit"
          :loading="submitting"
          :disabled="!canSubmit"
          data-testid="collect-submit"
          @click="submit"
        />
      </div>
    </template>
  </USlideover>
</template>
