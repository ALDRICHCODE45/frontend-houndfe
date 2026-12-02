<script setup lang="ts">
/**
 * «Conciliar» an uncertain purchase (design 05 frame 2; handoff 37 §4; `manage:Shipment`, shown
 * only when the backend sends the `reconcile` action). First the provider is asked (`{}`); when it
 * cannot tell (Envíos Perros has no label listing) the manager checks the provider panel and
 * decides: «Sí se compró» (tracking number + reason) or «No se compró» (reason). Never buys.
 *
 * T9 (handoff 37 §2.1.1 / §4; risk 1): a LABEL_PENDING shipment (or one the provider answers with
 * `409 SHIPMENT_LABEL_PENDING`) is bought and charged: «No se compró» is never offered for it.
 */
import { computed, ref, watch } from 'vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useShipmentReconcile } from '../composables/useShipmentReconcile'
import type { ReconcilePayload, Shipment } from '../interfaces/shipments.types'
import { providerLabel } from '../utils/orderFormat'
import { isLabelPending } from '../utils/shipmentFormat'
import { rememberLabelPending, wasLabelPendingAnswered } from '../utils/labelPendingMemory'

const props = defineProps<{
  open: boolean
  saleId: string
  shipment: (Pick<Shipment, 'id' | 'provider' | 'carrier' | 'service' | 'createdAt'> & Pick<Partial<Shipment>, 'status' | 'pendingReason'>) | null
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; resolved: [shipment: Shipment] }>()

const TRACKING = /^[A-Za-z0-9-]{3,64}$/

const { reconcile, isPending } = useShipmentReconcile(() => props.saleId)

type Step = 'ask' | 'manual' | 'done'
const step = ref<Step>('ask')
const choice = ref<'purchased' | 'not_purchased' | null>(null)
const tracking = ref('')
const reason = ref('')
const errorMessage = ref<string | null>(null)
const outcome = ref<Shipment | null>(null)
/**
 * The provider answered `409 SHIPMENT_LABEL_PENDING` for this shipment during the session (kept per
 * shipment id across reopenings, even when the refreshed sale lacks `pendingReason`).
 */
const pendingAnswered = computed(() => wasLabelPendingAnswered(props.shipment?.id))

/** Bought and paid, label still being generated: «No se compró» would be false (risk 1). */
const labelPending = computed(
  () => pendingAnswered.value || (!!props.shipment && isLabelPending({ status: props.shipment.status ?? 'PURCHASE_UNKNOWN', pendingReason: props.shipment.pendingReason })),
)
const choices = computed(() => (labelPending.value ? (['purchased'] as const) : (['purchased', 'not_purchased'] as const)))

const providerName = computed(() => providerLabel(props.shipment?.provider) ?? 'la paquetería')
const description = computed(() => {
  const s = props.shipment
  if (!s) return undefined
  const service = [s.carrier, s.service].filter(Boolean).join(' ')
  const when = s.createdAt ? `compra del ${formatShortDateTime(s.createdAt)}` : null
  return [service, providerLabel(s.provider), when].filter(Boolean).join(' · ') || undefined
})

watch(
  () => props.open,
  (open) => {
    if (!open) return
    step.value = 'ask'
    choice.value = null
    tracking.value = ''
    reason.value = ''
    errorMessage.value = null
    outcome.value = null
  },
  { immediate: true },
)

const reasonValid = computed(() => {
  const length = reason.value.trim().length
  return length >= 3 && length <= 200
})
const canSubmit = computed(() => {
  if (isPending.value || !choice.value || !reasonValid.value) return false
  if (choice.value === 'not_purchased') return !labelPending.value
  return TRACKING.test(tracking.value.trim())
})

async function run(payload: ReconcilePayload) {
  if (!props.shipment) return
  errorMessage.value = null
  const result = await reconcile(props.shipment.id, payload)
  if (result.kind === 'pending') return
  if (result.kind === 'resolved') {
    outcome.value = result.shipment
    step.value = 'done'
    emit('resolved', result.shipment)
    return
  }
  if (result.kind === 'manual_required') {
    step.value = 'manual'
    return
  }
  errorMessage.value = result.message
  if (result.code === 'SHIPMENT_LABEL_PENDING') {
    rememberLabelPending(props.shipment.id)
    if (choice.value === 'not_purchased') choice.value = null
  }
  if (result.closes) step.value = 'done'
}

function askProvider() {
  void run({})
}

function submitManual() {
  if (!canSubmit.value) return
  // Risk 1: a label being generated was bought and charged; never resolve it as not purchased.
  if (choice.value === 'not_purchased' && labelPending.value) return
  const why = reason.value.trim()
  void run(
    choice.value === 'purchased'
      ? { resolution: 'purchased', trackingNumber: tracking.value.trim(), reason: why }
      : { resolution: 'not_purchased', reason: why },
  )
}

const outcomeText = computed(() => {
  const s = outcome.value
  if (!s) return null
  if (s.status === 'FAILED') return 'Conciliado: la guía no se compró. El pedido regresa a «Sin guía» y se puede generar otra.'
  if (s.status === 'PURCHASE_UNKNOWN' || s.status === 'PURCHASING') return 'Todavía no hay respuesta definitiva. Resuelve a mano después de revisar el panel.'
  const label = [s.carrier, s.trackingNumber].filter(Boolean).join(' ')
  return `Conciliado: la guía sí se compró${label ? ` (${label})` : ''}. Ya está activa.`
})

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Conciliar compra de guía"
    :description="description"
    :dismissible="!isPending"
    :content="{ class: 'sm:max-w-md' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4" data-testid="reconcile-dialog">
        <template v-if="step === 'ask'">
          <p v-if="labelPending" class="text-sm text-(--hf-ink)" data-testid="reconcile-label-pending">
            {{ providerName }} ya cobró la guía y la está generando: se completa sola y el PDF aparece en el pedido en cuanto esté lista. No hace falta conciliarla.
          </p>
          <p v-else class="text-sm text-(--hf-ink)">
            {{ providerName }} no confirmó si la guía se compró. Primero le preguntamos; si no sabe, decides tú después de revisar su panel.
          </p>
          <p class="text-xs text-(--hf-muted)">Conciliar nunca compra una guía.</p>
        </template>

        <form v-else-if="step === 'manual'" id="reconcile-form" class="space-y-4" @submit.prevent="submitManual">
          <p class="text-sm text-(--hf-ink)">
            Revisa el panel de {{ providerName }} y dinos qué encontraste.
          </p>
          <div class="grid gap-2" role="radiogroup" aria-label="Resultado de la compra">
            <button
              v-for="option in choices"
              :key="option"
              type="button"
              role="radio"
              class="reconcile-dialog__choice"
              :aria-checked="choice === option"
              :data-selected="choice === option ? 'true' : undefined"
              :data-testid="`reconcile-choice-${option}`"
              @click="choice = option"
            >
              <span class="font-semibold">{{ option === 'purchased' ? 'Sí se compró' : 'No se compró' }}</span>
              <span class="text-xs text-(--hf-muted)">
                {{ option === 'purchased' ? 'Aparece en el panel: la guía queda activa.' : 'No aparece: el pedido regresa a «Sin guía».' }}
              </span>
            </button>
          </div>
          <UFormField v-if="choice === 'purchased'" label="Número de guía" name="reconcile-tracking">
            <UInput v-model="tracking" class="w-full" maxlength="64" autocomplete="off" data-testid="reconcile-tracking" />
          </UFormField>
          <UFormField label="Motivo" name="reconcile-reason" help="De 3 a 200 caracteres. Queda en el historial.">
            <UTextarea v-model="reason" class="w-full" :rows="2" maxlength="200" data-testid="reconcile-reason" />
          </UFormField>
        </form>

        <p v-else-if="outcomeText" class="text-sm font-semibold text-(--hf-heading)" data-testid="reconcile-outcome" role="status">{{ outcomeText }}</p>

        <UAlert v-if="errorMessage" color="warning" variant="soft" :description="errorMessage" data-testid="reconcile-error" />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UButton color="neutral" variant="ghost" class="min-h-11 justify-center sm:min-h-0" :disabled="isPending" @click="emit('update:open', false)">
          {{ step === 'done' ? 'Cerrar' : 'Cancelar' }}
        </UButton>
        <template v-if="step === 'ask'">
          <UButton color="neutral" variant="outline" class="min-h-11 justify-center sm:min-h-0" :disabled="isPending || !shipment" data-testid="reconcile-go-manual" @click="step = 'manual'">
            Resolver a mano
          </UButton>
          <UButton
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="isPending || !shipment"
            :loading="isPending"
            data-testid="reconcile-ask-provider"
            @click="askProvider"
          >
            Consultar a {{ providerName }}
          </UButton>
        </template>
        <UButton
          v-else-if="step === 'manual'"
          type="submit"
          form="reconcile-form"
          class="hf-primary-control min-h-11 justify-center sm:min-h-0"
          :disabled="!canSubmit"
          :loading="isPending"
          data-testid="reconcile-submit"
        >
          Conciliar
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.reconcile-dialog__choice { display: grid; gap: 2px; min-height: 48px; padding: 10px 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font-size: 14px; text-align: left; cursor: pointer; }
.reconcile-dialog__choice:hover:not(:disabled):not([data-selected='true']) { border-color: var(--hf-field-border); }
.reconcile-dialog__choice[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); color: var(--hf-active); }
.reconcile-dialog__choice:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
