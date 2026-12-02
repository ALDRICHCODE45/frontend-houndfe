<script setup lang="ts">
/**
 * The label part of the «Pedido» block (design 05 frames 2–3; handoff 37 §3–§6), for the newest
 * shipment of a carrier order:
 * - bought: carrier + tracking, status, format, «Descargar guía» / «Reimprimir» (backend
 *   `reprint_label`) and the insurance policy when there is one;
 * - uncertain (PURCHASE_UNKNOWN / PURCHASING): «Resultado incierto» for everyone, «Conciliar» only
 *   with the backend `reconcile` action (manager);
 * - failed: the reason, as history (the order may buy again).
 */
import { computed, ref } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import type { Shipment } from '../interfaces/shipments.types'
import { providerLabel } from '../utils/orderFormat'
import { PURCHASE_UNKNOWN_MESSAGE, purchaseErrorMessage } from '../utils/shipmentErrors'
import {
  isBoughtShipmentStatus,
  isUncertainShipmentStatus,
  labelFormatLabel,
  shipmentCarrierText,
  shipmentStatusBadge,
} from '../utils/shipmentFormat'

const props = defineProps<{
  shipment: Shipment
  actions: readonly string[]
}>()

const emit = defineEmits<{ reprint: []; reconcile: [] }>()

const documents = useShipmentDocuments()
const downloadError = ref<string | null>(null)

const bought = computed(() => isBoughtShipmentStatus(props.shipment.status))
const uncertain = computed(() => isUncertainShipmentStatus(props.shipment.status))
const failed = computed(() => props.shipment.status === 'FAILED')
const badge = computed(() => shipmentStatusBadge(props.shipment.status))
const carrier = computed(() => shipmentCarrierText(props.shipment))
const serviceText = computed(() => [props.shipment.carrier, props.shipment.service].filter(Boolean).join(' ') || carrier.value.carrier)
const canReprint = computed(() => bought.value && props.actions.includes('reprint_label'))
const canReconcile = computed(() => uncertain.value && props.actions.includes('reconcile'))
const hasPolicy = computed(() => bought.value && !!props.shipment.insurance?.policyAvailable)
const providerName = computed(() => providerLabel(props.shipment.provider) ?? 'La paquetería')
const startedAt = computed(() => (props.shipment.createdAt ? formatShortDateTime(props.shipment.createdAt) : null))

const failureText = computed(() => {
  const failure = props.shipment.failure
  if (!failure) return 'La última compra de guía no se completó.'
  if (failure.code === 'RECONCILED_NOT_PURCHASED') return 'Un gerente concilió la última compra: la guía no se compró.'
  if (failure.message) return `La última compra no se completó: ${failure.message}`
  return `La última compra no se completó. ${purchaseErrorMessage(failure.code, { provider: props.shipment.provider })}`
})

async function downloadLabel() {
  downloadError.value = null
  const outcome = await documents.downloadLabel(props.shipment.id)
  if (!outcome.ok && outcome.code !== 'PENDING') downloadError.value = outcome.message
}

async function downloadPolicy() {
  downloadError.value = null
  const outcome = await documents.downloadPolicy(props.shipment.id)
  if (!outcome.ok && outcome.code !== 'PENDING') downloadError.value = outcome.message
}
</script>

<template>
  <div class="order-shipment" data-testid="order-shipment">
    <template v-if="bought">
      <div class="order-shipment__head">
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-(--hf-heading)">{{ serviceText }}</p>
          <p class="hf-figure text-sm text-(--hf-muted)">{{ carrier.detail }}</p>
        </div>
        <StatusBadge v-bind="badge" aria-prefix="Guía:" />
      </div>
      <p class="text-xs text-(--hf-muted)">
        {{ labelFormatLabel(shipment.labelFormat) }}<template v-if="shipment.lastEvent?.description"> · {{ shipment.lastEvent.description }}</template>
      </p>
      <div v-if="canReprint || hasPolicy" class="order-shipment__actions">
        <UButton
          v-if="canReprint"
          icon="i-lucide-download"
          size="sm"
          class="hf-primary-control min-h-11 sm:min-h-0"
          :loading="documents.downloading.value === 'label'"
          :disabled="documents.downloading.value !== null"
          data-testid="shipment-download-label"
          @click="downloadLabel"
        >
          Descargar guía
        </UButton>
        <UButton
          v-if="canReprint"
          icon="i-lucide-printer"
          size="sm"
          color="neutral"
          variant="outline"
          class="min-h-11 sm:min-h-0"
          data-testid="shipment-reprint"
          @click="emit('reprint')"
        >
          Reimprimir
        </UButton>
        <UButton
          v-if="hasPolicy"
          icon="i-lucide-shield-check"
          size="sm"
          color="neutral"
          variant="outline"
          class="min-h-11 sm:min-h-0"
          :loading="documents.downloading.value === 'policy'"
          :disabled="documents.downloading.value !== null"
          data-testid="shipment-download-policy"
          @click="downloadPolicy"
        >
          Póliza del seguro
        </UButton>
      </div>
      <p v-if="downloadError" class="text-sm font-semibold text-(--hf-danger)" role="alert">{{ downloadError }}</p>
    </template>

    <div v-else-if="uncertain" class="order-shipment__panel" data-tone="danger" data-testid="order-shipment-unknown" role="status">
      <UIcon name="i-lucide-circle-help" class="size-5 shrink-0" aria-hidden="true" />
      <div class="min-w-0 flex-1 space-y-2">
        <p class="font-semibold">Resultado incierto: un gerente debe conciliar</p>
        <p class="text-sm">{{ PURCHASE_UNKNOWN_MESSAGE }}</p>
        <p v-if="startedAt" class="text-xs text-(--hf-muted)" data-testid="order-shipment-unknown-started">
          {{ providerName }} · compra iniciada {{ startedAt }}
        </p>
        <UButton
          v-if="canReconcile"
          size="sm"
          icon="i-lucide-scale"
          class="min-h-11 sm:min-h-0"
          data-testid="shipment-reconcile"
          @click="emit('reconcile')"
        >
          Conciliar con {{ providerName }}
        </UButton>
      </div>
    </div>

    <p v-else-if="failed" class="order-shipment__failed" data-testid="order-shipment-failed">
      <UIcon name="i-lucide-info" class="size-4 shrink-0" aria-hidden="true" />
      <span>{{ failureText }}</span>
    </p>
  </div>
</template>

<style scoped>
.order-shipment { display: grid; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--hf-border); font-size: 14px; }
.order-shipment__head { display: flex; align-items: flex-start; gap: 12px; }
.order-shipment__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.order-shipment__panel { display: flex; gap: 10px; align-items: flex-start; padding: 12px 16px; border: 1px solid var(--hf-danger-border); border-radius: var(--hf-radius-card); background: var(--hf-danger-soft); color: var(--hf-ink); }
.order-shipment__panel > :first-child, .order-shipment__panel .font-semibold { color: var(--hf-danger); }
.order-shipment__failed { display: flex; gap: 8px; align-items: flex-start; color: var(--hf-muted); font-size: 13px; }
@media (max-width: 639px) {
  .order-shipment__actions > * { flex: 1 1 100%; justify-content: center; }
}
</style>
