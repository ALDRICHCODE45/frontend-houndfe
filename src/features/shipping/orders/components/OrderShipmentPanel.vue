<script setup lang="ts">
/**
 * The label part of the «Pedido» block (design 05 frames 2–3; handoff 37 §3–§6), for the newest
 * shipment of a carrier order:
 * - bought: carrier + tracking, status, format, «Descargar guía» / «Reimprimir» (backend
 *   `reprint_label`) and the insurance policy when there is one;
 * - uncertain (PURCHASE_UNKNOWN / PURCHASING): «Resultado incierto» for everyone, «Conciliar» only
 *   with the backend `reconcile` action (manager);
 * - failed: the reason, as history (the order may buy again).
 *
 * Tracking (handoff 38; design 05 frame 3, design 07 «Rastreo desactualizado»): the provider events
 * newest first (status, description, location, date/time in America/Mexico_City), the last check,
 * the sale's estimated delivery, an EXCEPTION / RETURNED highlight and «Actualizar rastreo» only with
 * the backend `refresh_tracking` action (429 → countdown from Retry-After).
 */
import { computed, ref, useId } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import { useTrackingRefresh } from '../composables/useTrackingRefresh'
import type { Shipment } from '../interfaces/shipments.types'
import { businessToday, calendarDateText, providerLabel } from '../utils/orderFormat'
import { PURCHASE_UNKNOWN_MESSAGE, purchaseErrorMessage } from '../utils/shipmentErrors'
import {
  estimatedDeliveryText,
  isBoughtShipmentStatus,
  isTrackableShipmentStatus,
  isUncertainShipmentStatus,
  labelFormatLabel,
  relativeTimeText,
  shipmentCarrierText,
  shipmentStatusBadge,
  trackingDateTime,
  trackingStaleSince,
  trackingTimeline,
} from '../utils/shipmentFormat'

const props = defineProps<{
  shipment: Shipment
  actions: readonly string[]
  /** The sale id (falls back to `shipment.saleId`), to refresh the sale after a tracking refresh. */
  saleId?: string
  /** Sale `estimatedDeliveryAt` (filled from tracking, Envíos Perros estimate). */
  estimatedDeliveryAt?: string | null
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

// ─── Tracking ─────────────────────────────────────────────────────────────────

const tracking = useTrackingRefresh()
const trackingTitleId = useId()
const refreshOutcome = ref<{ tone: 'status' | 'error'; message: string } | null>(null)

const timeline = computed(() => trackingTimeline(props.shipment.events))
const hasProviderEvents = computed(() => props.shipment.events.some((event) => event.source === 'POLL' || event.source === 'WEBHOOK'))
const trackable = computed(() => isTrackableShipmentStatus(props.shipment.status))
const canRefresh = computed(() => bought.value && props.actions.includes('refresh_tracking'))
const secondsLeft = computed(() => tracking.secondsLeft(props.shipment.id))
const cooldownText = computed(() => tracking.cooldownText(props.shipment.id))
const refreshing = computed(() => tracking.isRefreshing(props.shipment.id))
const checkedAt = computed(() => trackingDateTime(props.shipment.lastTrackedAt ?? tracking.refreshedAt(props.shipment.id)))
const etaText = computed(() => (props.shipment.status === 'DELIVERED' ? null : estimatedDeliveryText(props.estimatedDeliveryAt)))
const staleSince = computed(() => trackingStaleSince(props.shipment))
const staleText = computed(() => {
  const since = staleSince.value
  if (!since) return null
  return `Último evento recibido ${relativeTimeText(since)} (${calendarDateText(businessToday(new Date(since)))}). La paquetería pudo no reportar todavía.`
})
const showEmptyNotice = computed(() => trackable.value && !hasProviderEvents.value && !staleSince.value)
const formatLine = computed(() => {
  const description = timeline.value.length === 0 ? props.shipment.lastEvent?.description : null
  return [labelFormatLabel(props.shipment.labelFormat), description].filter(Boolean).join(' · ')
})

/** The newest description of the alert status (the event), else the last event's. */
function alertDescription(status: string): string | null {
  const event = timeline.value.find((entry) => entry.status === status)
  return event?.description ?? props.shipment.lastEvent?.description ?? null
}
const trackingAlert = computed(() => {
  if (props.shipment.status === 'EXCEPTION') {
    return { tone: 'danger', icon: 'i-lucide-triangle-alert', title: 'Incidencia con la paquetería', description: alertDescription('EXCEPTION'), note: 'Revisa el detalle con la paquetería o con el cliente.' }
  }
  if (props.shipment.status === 'RETURNED') {
    return {
      tone: 'warning',
      icon: 'i-lucide-undo-2',
      title: 'La paquetería devolvió el paquete',
      description: alertDescription('RETURNED'),
      note: props.actions.includes('buy_label') ? 'Puedes generar una guía nueva para este pedido.' : null,
    }
  }
  return null
})

async function refreshTracking() {
  refreshOutcome.value = null
  const outcome = await tracking.refresh(props.shipment.id, props.saleId || props.shipment.saleId)
  if (outcome.kind === 'refreshed') refreshOutcome.value = { tone: 'status', message: 'Rastreo actualizado.' }
  else if (outcome.kind === 'too_soon') refreshOutcome.value = { tone: 'status', message: outcome.message }
  else if (outcome.kind === 'error') refreshOutcome.value = { tone: 'error', message: outcome.message }
}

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
      <p class="text-xs text-(--hf-muted)">{{ formatLine }}</p>
      <div
        v-if="trackingAlert"
        class="order-shipment__panel"
        :data-tone="trackingAlert.tone"
        data-testid="tracking-alert"
        role="status"
      >
        <UIcon :name="trackingAlert.icon" class="size-5 shrink-0" aria-hidden="true" />
        <div class="min-w-0 flex-1 space-y-1">
          <p class="font-semibold">{{ trackingAlert.title }}</p>
          <p v-if="trackingAlert.description" class="text-sm">{{ trackingAlert.description }}</p>
          <p v-if="trackingAlert.note" class="text-xs text-(--hf-muted)">{{ trackingAlert.note }}</p>
        </div>
      </div>
      <div v-if="canReprint || hasPolicy || canRefresh" class="order-shipment__actions">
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
        <UButton
          v-if="canRefresh"
          icon="i-lucide-refresh-cw"
          size="sm"
          color="neutral"
          variant="ghost"
          class="min-h-11 sm:min-h-0"
          :loading="refreshing"
          :disabled="refreshing || secondsLeft > 0"
          data-testid="shipment-refresh-tracking"
          @click="refreshTracking"
        >
          Actualizar rastreo
        </UButton>
      </div>
      <p v-if="downloadError" class="text-sm font-semibold text-(--hf-danger)" role="alert">{{ downloadError }}</p>
      <div v-if="canRefresh" aria-live="polite" class="order-shipment__refresh">
        <p v-if="refreshOutcome?.tone === 'status'" class="text-xs text-(--hf-muted)" data-testid="tracking-refresh-status">{{ refreshOutcome.message }}</p>
        <p v-if="cooldownText" class="text-xs text-(--hf-muted)" data-testid="tracking-cooldown">{{ cooldownText }}</p>
      </div>
      <p
        v-if="refreshOutcome?.tone === 'error'"
        class="text-sm font-semibold text-(--hf-danger)"
        role="alert"
        data-testid="tracking-refresh-error"
      >
        {{ refreshOutcome.message }}
      </p>

      <section class="order-shipment__tracking" data-testid="tracking" :aria-labelledby="trackingTitleId">
        <div class="order-shipment__tracking-head">
          <h4 :id="trackingTitleId" class="text-sm font-semibold text-(--hf-heading)">Rastreo</h4>
          <span v-if="checkedAt" class="text-xs text-(--hf-muted)" data-testid="tracking-checked">Actualizado {{ checkedAt }}</span>
        </div>
        <p v-if="etaText" class="text-sm" data-testid="tracking-eta">Entrega estimada: <span class="hf-figure">{{ etaText }}</span></p>
        <div v-if="staleText" class="order-shipment__panel" data-tone="warning" data-testid="tracking-stale" role="status">
          <UIcon name="i-lucide-clock" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">{{ staleText }}</p>
        </div>
        <p v-if="showEmptyNotice" class="text-xs text-(--hf-muted)" data-testid="tracking-empty">
          La paquetería todavía no reporta movimientos. Es normal justo después de generar la guía; se consulta sola cada 2 horas.
        </p>
        <ol v-if="timeline.length > 0" class="order-shipment__timeline" aria-label="Eventos de rastreo">
          <li
            v-for="entry in timeline"
            :key="entry.key"
            :data-current="String(entry.current)"
            :data-alert="String(entry.alert)"
            data-testid="tracking-event"
          >
            <span class="order-shipment__dot" aria-hidden="true" />
            <div class="min-w-0">
              <p class="order-shipment__event">{{ entry.label }}</p>
              <p v-if="entry.description" class="order-shipment__where">{{ entry.description }}</p>
              <p v-if="entry.location" class="order-shipment__where">{{ entry.location }}</p>
            </div>
            <span v-if="entry.when" class="order-shipment__when">{{ entry.when }}</span>
          </li>
        </ol>
      </section>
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
.order-shipment__panel[data-tone='warning'] { border-color: var(--hf-border); background: var(--hf-warning-soft); }
.order-shipment__panel[data-tone='warning'] > :first-child, .order-shipment__panel[data-tone='warning'] .font-semibold { color: var(--hf-warning); }
.order-shipment__refresh:empty { display: none; }
.order-shipment__tracking { display: grid; gap: 8px; margin-top: 4px; }
.order-shipment__tracking-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.order-shipment__timeline { display: grid; margin: 0; padding: 0; list-style: none; }
.order-shipment__timeline li { position: relative; display: grid; grid-template-columns: 20px 1fr auto; gap: 12px; padding-bottom: 14px; }
.order-shipment__timeline li::before { content: ''; position: absolute; left: 9px; top: 20px; bottom: 0; width: 2px; background: var(--hf-border); }
.order-shipment__timeline li:last-child { padding-bottom: 0; }
.order-shipment__timeline li:last-child::before { display: none; }
.order-shipment__dot { width: 20px; height: 20px; border-radius: 50%; background: var(--hf-surface); box-shadow: inset 0 0 0 2px var(--hf-border); }
.order-shipment__timeline li[data-current='true'] .order-shipment__dot { box-shadow: inset 0 0 0 2px var(--hf-active), inset 0 0 0 6px var(--hf-surface), inset 0 0 0 10px var(--hf-active); }
.order-shipment__timeline li[data-alert='true'] .order-shipment__dot { box-shadow: inset 0 0 0 2px var(--hf-danger), inset 0 0 0 6px var(--hf-surface), inset 0 0 0 10px var(--hf-danger); }
.order-shipment__event { font-weight: 500; color: var(--hf-ink); }
.order-shipment__timeline li[data-current='true'] .order-shipment__event { font-weight: 600; color: var(--hf-heading); }
.order-shipment__timeline li[data-alert='true'] .order-shipment__event { color: var(--hf-danger); }
.order-shipment__where { font-size: 12px; color: var(--hf-muted); overflow-wrap: anywhere; }
.order-shipment__when { font-size: 12px; color: var(--hf-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.order-shipment__failed { display: flex; gap: 8px; align-items: flex-start; color: var(--hf-muted); font-size: 13px; }
@media (max-width: 639px) {
  .order-shipment__actions > * { flex: 1 1 100%; justify-content: center; }
}
</style>
