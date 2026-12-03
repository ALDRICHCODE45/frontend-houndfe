<script setup lang="ts">
/**
 * «Cancelar guía» (design 05 frame 3; handoff 39 §1; risk 1: a cancel triggers a provider refund).
 *
 * - Says where the money goes: the label cost back to the provider balance, never to the customer;
 *   the order returns to «Sin guía» and may buy another label.
 * - Mandatory reason (3–200). Offered only with the backend `cancel_label` action (`delete:Shipment`).
 * - Money rules live in useShipmentCancel: one key per attempt; after an uncertain result the reason
 *   is locked and only «Reintentar» (same reason, same key) is offered; disabled while in flight.
 * - `202 CANCEL_REQUESTED` → «Cancelación en proceso con la paquetería», never sent again from here
 *   (tracking reconciles it); `200 CANCELLED` → the refund status. Refusals (SHIPMENT_NOT_CANCELLABLE,
 *   SHIPMENT_CANCEL_IN_PROGRESS…) show their reason and hide the confirm; the sale is re-read.
 * - T8 (EP audit): `CANCEL_WINDOW_EXPIRED` names the last day (`cancellableUntil`); the shipment read
 *   does not expose that date, so «Cancelar guía» is not hidden ahead of time (the 409 explains it).
 *   A pending refund shows `daysRemaining` when the provider said it.
 */
import { computed, ref, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useShipmentCancel, type ShipmentCancelResult } from '../composables/useShipmentCancel'
import type { Shipment } from '../interfaces/shipments.types'
import { providerLabel } from '../utils/orderFormat'
import { shipmentCarrierText } from '../utils/shipmentFormat'
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN, refundSummary } from '../utils/shipmentLifecycle'

const props = defineProps<{
  open: boolean
  saleId: string
  shipment: Shipment
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const canceller = useShipmentCancel(() => props.saleId)

const reason = ref('')
const phase = ref<'form' | 'cancelled' | 'requested'>('form')
const result = ref<Shipment | null>(null)
const error = ref<{ code: string; message: string; providerText: string | null; stop: boolean } | null>(null)

const providerName = computed(() => providerLabel(props.shipment.provider) ?? 'la paquetería')
const carrier = computed(() => shipmentCarrierText(props.shipment))
const description = computed(() => `${carrier.value.carrier} · ${props.shipment.trackingNumber ?? 'Sin número de guía'}`)
const refundText = computed(() => {
  const cost = props.shipment.costCents
  const amount = cost != null ? `Se devuelven ${formatCentsMXN(cost)}` : 'Se devuelve el costo de la guía'
  return `${amount} al saldo de ${providerName.value} (no al cliente). El pedido regresa a «Sin guía» y podrás generar otra.`
})
const providerNote = computed(() => {
  if (props.shipment.provider === 'ENVIOS_PERROS') {
    return 'Envíos Perros solo cancela dentro de los 3 días siguientes a la guía y acredita el saldo después de un periodo de gracia.'
  }
  if (props.shipment.provider === 'SKYDROPX') return 'Skydropx puede revisar la cancelación antes de acreditar el saldo.'
  return null
})

/** An uncertain attempt is held: the reason is locked and only «Reintentar» may follow. */
const locked = computed(() => canceller.uncertain.value)
const reasonValid = computed(() => {
  const length = reason.value.trim().length
  return length >= CANCEL_REASON_MIN && length <= CANCEL_REASON_MAX
})
const canSubmit = computed(() => phase.value === 'form' && reasonValid.value && !canceller.isPending.value && !locked.value && !error.value?.stop)
const resultRefund = computed(() => (result.value ? refundSummary(result.value) : null))

watch(
  () => props.open,
  (open) => {
    if (!open) return
    phase.value = 'form'
    result.value = null
    error.value = null
    // A held (uncertain) attempt survives closing the dialog: show its locked reason.
    reason.value = canceller.heldReason.value ?? ''
  },
  { immediate: true },
)

function apply(outcome: ShipmentCancelResult) {
  switch (outcome.kind) {
    case 'pending':
      return
    case 'cancelled':
      result.value = outcome.shipment
      phase.value = 'cancelled'
      return
    case 'requested':
      result.value = outcome.shipment
      phase.value = 'requested'
      return
    case 'error':
      error.value = { code: outcome.code, message: outcome.message, providerText: outcome.providerText ?? null, stop: outcome.stop }
  }
}

async function confirm() {
  if (!canSubmit.value) return
  error.value = null
  apply(await canceller.cancel(props.shipment, reason.value))
}

async function retry() {
  if (canceller.isPending.value) return
  error.value = null
  apply(await canceller.retry())
}

function close() {
  emit('update:open', false)
}

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="¿Cancelar la guía?"
    :description="description"
    :dismissible="!canceller.isPending.value"
    :content="{ class: 'sm:max-w-lg' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4" data-testid="cancel-label-dialog">
        <!-- ── Confirmed (200) ── -->
        <div v-if="phase === 'cancelled'" class="cancel-dialog__panel" data-tone="success" data-testid="cancel-label-done" role="status">
          <UIcon name="i-lucide-circle-check" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 space-y-1">
            <p class="font-semibold text-(--hf-heading)">Guía cancelada</p>
            <p v-if="resultRefund" class="text-sm">{{ resultRefund.title }}</p>
            <p v-if="resultRefund?.note" class="text-xs text-(--hf-muted)">{{ resultRefund.note }}</p>
            <p class="text-xs text-(--hf-muted)">El pedido regresa a «Sin guía»: puedes generar otra guía o cambiar la tarifa.</p>
          </div>
        </div>

        <!-- ── In review or uncertain (202): never sent again from here ── -->
        <div v-else-if="phase === 'requested'" class="cancel-dialog__panel" data-tone="warning" data-testid="cancel-label-requested" role="status">
          <UIcon name="i-lucide-hourglass" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 space-y-1">
            <p class="font-semibold">Cancelación en proceso con la paquetería</p>
            <p class="text-sm">No la vuelvas a pedir: se confirma con el rastreo (o con «Actualizar rastreo»).</p>
            <p v-if="resultRefund" class="text-xs text-(--hf-muted)">{{ resultRefund.title }}</p>
          </div>
        </div>

        <!-- ── Form ── -->
        <form v-else id="cancel-label-form" class="space-y-4" @submit.prevent="confirm">
          <p class="text-sm text-(--hf-ink)" data-testid="cancel-label-refund">{{ refundText }}</p>
          <p v-if="providerNote" class="text-xs text-(--hf-muted)">{{ providerNote }}</p>
          <UFormField label="Motivo (obligatorio)" name="cancel-label-reason" :help="`De ${CANCEL_REASON_MIN} a ${CANCEL_REASON_MAX} caracteres. Queda en el historial de la guía.`">
            <UTextarea
              v-model="reason"
              class="w-full"
              :rows="2"
              :maxlength="CANCEL_REASON_MAX"
              :disabled="locked || canceller.isPending.value"
              data-testid="cancel-label-reason"
            />
          </UFormField>
          <p class="text-xs text-(--hf-muted)">Si el paquete ya fue recolectado, la paquetería puede rechazar la cancelación.</p>
        </form>

        <div
          v-if="error"
          class="cancel-dialog__panel"
          :data-tone="locked ? 'warning' : 'danger'"
          data-testid="cancel-label-error"
          role="alert"
        >
          <UIcon name="i-lucide-triangle-alert" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 flex-1 space-y-1">
            <p class="text-sm">{{ error.message }}</p>
            <!-- EP audit: the provider text verbatim, under the Spanish summary. -->
            <p v-if="error.providerText" class="text-xs text-(--hf-muted)" data-testid="cancel-label-provider-text">
              {{ providerName }}: «{{ error.providerText }}»
            </p>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <template v-if="phase !== 'form'">
          <UButton class="hf-primary-control min-h-11 justify-center sm:min-h-0" data-testid="cancel-label-close" @click="close">Listo</UButton>
        </template>
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="canceller.isPending.value"
            data-testid="cancel-label-keep"
            @click="close"
          >
            Conservar guía
          </UButton>
          <UButton
            v-if="locked"
            icon="i-lucide-rotate-cw"
            color="error"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="canceller.isPending.value"
            :loading="canceller.isPending.value"
            data-testid="cancel-label-retry"
            @click="retry"
          >
            Reintentar
          </UButton>
          <UButton
            v-else-if="!error?.stop"
            type="submit"
            form="cancel-label-form"
            color="error"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="!canSubmit"
            :loading="canceller.isPending.value"
            data-testid="cancel-label-confirm"
          >
            Cancelar guía
          </UButton>
        </template>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.cancel-dialog__panel { display: flex; gap: 10px; align-items: flex-start; padding: 12px 16px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); color: var(--hf-ink); font-size: 14px; }
.cancel-dialog__panel[data-tone='success'] { border-color: color-mix(in srgb, var(--hf-success) 30%, var(--hf-surface)); background: color-mix(in srgb, var(--hf-success) 12%, var(--hf-surface)); }
.cancel-dialog__panel[data-tone='success'] > :first-child { color: var(--hf-success); }
.cancel-dialog__panel[data-tone='warning'] { border-color: color-mix(in srgb, var(--hf-warning) 30%, var(--hf-warning-soft)); background: var(--hf-warning-soft); }
.cancel-dialog__panel[data-tone='warning'] > :first-child, .cancel-dialog__panel[data-tone='warning'] .font-semibold { color: var(--hf-warning); }
.cancel-dialog__panel[data-tone='danger'] { border-color: var(--hf-danger-border); background: var(--hf-danger-soft); }
.cancel-dialog__panel[data-tone='danger'] > :first-child { color: var(--hf-danger); }
</style>
