<script setup lang="ts">
/**
 * The label part of the «Pedido» block (design 05 frames 2–3; handoff 37 §3–§6), for the newest
 * shipment of a carrier order:
 * - bought: carrier + tracking, status, format, «Descargar guía» / «Reimprimir» (backend
 *   `reprint_label`) and the insurance policy when there is one;
 * - uncertain (PURCHASE_UNKNOWN / PURCHASING): «Resultado incierto» for everyone, «Conciliar» only
 *   with the backend `reconcile` action (manager);
 * - label pending (T9, handoff 37 §2.1.1): Skydropx bought and charged it and is still generating
 *   it → «Generando guía en Skydropx…» (info, spinner), the last check, the sale refreshed every
 *   60 s; «Conciliar» only as a secondary action (backend `reconcile`), never «Resultado incierto»;
 * - failed (T9): «La paquetería no generó la guía» + the provider text verbatim (≤ 300) + «No se
 *   cobró», with «Generar guía» (backend `buy_label`) and «Cambiar tarifa» (`canReselect`).
 *
 * Tracking (handoff 38; design 05 frame 3, design 07 «Rastreo desactualizado»): the provider events
 * newest first (status, description, location, date/time in America/Mexico_City), the last check,
 * the sale's estimated delivery, an EXCEPTION / RETURNED highlight and «Actualizar rastreo» only with
 * the backend `refresh_tracking` action (429 → countdown from Retry-After; also while
 * CANCEL_REQUESTED, where it reconciles the cancel).
 *
 * After the purchase (handoff 39): «Pedir recolección» (backend `request_pickup`, never once a
 * pickup was asked, even uncertain) and «Cancelar guía» (backend `cancel_label`, last and red); the
 * pickup status; the cancel progression CANCEL_REQUESTED → CANCELLED with the refund to the provider
 * balance. A cancelled label stays visible (history + refund) until the order buys another one.
 *
 * T8 (EP audit): «Pedir recolección» is hidden when the label's own pickup rules are closed (expired
 * → a short note; a service without pickup → nothing); a pending refund shows `daysRemaining`.
 */
import { computed, ref, useId, watch } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useLabelPendingRefresh } from '../composables/useLabelPendingRefresh'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import { useTrackingRefresh } from '../composables/useTrackingRefresh'
import type { Shipment } from '../interfaces/shipments.types'
import { businessToday, providerLabel } from '../utils/orderFormat'
import { LABEL_PENDING_MESSAGE, labelPendingTitle, PURCHASE_UNKNOWN_MESSAGE, purchaseErrorMessage } from '../utils/shipmentErrors'
import {
  estimatedDeliveryText,
  isBoughtShipmentStatus,
  isLabelPending,
  isTrackableShipmentStatus,
  isUncertainShipmentStatus,
  labelFormatLabel,
  relativeTimeText,
  shipmentCarrierText,
  shipmentStatusBadge,
  trackingDateTime,
  trackingStaleSince,
  trackingStaleText,
  trackingTimeline,
} from '../utils/shipmentFormat'
import { cancellationSummary, pickupAlreadyAsked, pickupRulesFor, pickupSummary, refundSummary } from '../utils/shipmentLifecycle'

const props = defineProps<{
  shipment: Shipment
  actions: readonly string[]
  /** The sale id (falls back to `shipment.saleId`), to refresh the sale after a tracking refresh. */
  saleId?: string
  /** Sale `estimatedDeliveryAt` (filled from tracking, Envíos Perros estimate). */
  estimatedDeliveryAt?: string | null
  /** «Cambiar tarifa» after a failed purchase (create:Shipment + update:Sale, no active label). */
  canReselect?: boolean
}>()

const emit = defineEmits<{ reprint: []; reconcile: []; 'cancel-label': []; 'request-pickup': []; 'buy-label': []; reselect: [] }>()

const documents = useShipmentDocuments()
const downloadError = ref<string | null>(null)
const root = ref<HTMLElement | null>(null)

const bought = computed(() => isBoughtShipmentStatus(props.shipment.status))
const cancelled = computed(() => props.shipment.status === 'CANCELLED')
/** A label exists or existed: bought, or cancelled (kept as history with its refund). */
const labelShown = computed(() => bought.value || cancelled.value)
const uncertain = computed(() => isUncertainShipmentStatus(props.shipment.status))
const failed = computed(() => props.shipment.status === 'FAILED')
/** T9: bought and paid at Skydropx, the label is still being generated (resolves on its own). */
const labelPending = computed(() => isLabelPending(props.shipment))
const pendingTitle = computed(() => labelPendingTitle(props.shipment.provider))
const pendingCheckedAt = computed(() => relativeTimeText(props.shipment.lastTrackedAt))
/**
 * L42: a cancel in review (CANCEL_REQUESTED) is resolved by the backend poller (EP took 55 s), so the
 * open sale follows it with the same 60 s refetch as LABEL_PENDING. Only reads; stops on leaving it.
 */
const cancelInReview = computed(() => props.shipment.status === 'CANCEL_REQUESTED')
useLabelPendingRefresh(() => props.saleId || props.shipment.saleId, () => labelPending.value || cancelInReview.value)
const badge = computed(() => shipmentStatusBadge(props.shipment.status))
const carrier = computed(() => shipmentCarrierText(props.shipment))
const serviceText = computed(() => [props.shipment.carrier, props.shipment.service].filter(Boolean).join(' ') || carrier.value.carrier)
const canReprint = computed(() => bought.value && props.actions.includes('reprint_label'))
const canReconcile = computed(() => uncertain.value && props.actions.includes('reconcile'))
const hasPolicy = computed(() => bought.value && !!props.shipment.insurance?.policyAvailable)
const providerName = computed(() => providerLabel(props.shipment.provider) ?? 'La paquetería')
/** Business time zone (T6 polish), like every tracking time. */
const startedAt = computed(() => trackingDateTime(props.shipment.createdAt))

// ─── Pickup / cancel (handoff 39) ─────────────────────────────────────────────────

/**
 * T8 (EP audit): the label's own `pickup.rules` (recomputed by the backend from the purchase date)
 * may say no pickup can be asked any more; the `request_pickup` action does not know them.
 */
const pickupClosed = computed(() => (props.shipment.pickup?.rules ? pickupRulesFor(props.shipment, null, businessToday()).closed ?? null : null))
const canRequestPickup = computed(
  () => bought.value && props.actions.includes('request_pickup') && !pickupAlreadyAsked(props.shipment.pickup) && pickupClosed.value === null,
)
const pickupExpired = computed(
  () => bought.value && props.actions.includes('request_pickup') && !pickupAlreadyAsked(props.shipment.pickup) && pickupClosed.value === 'expired',
)
/** Never offered while a cancel is already out (CANCEL_REQUESTED): `refresh_tracking` reconciles it. */
const canCancelLabel = computed(
  () => bought.value && props.shipment.status !== 'CANCEL_REQUESTED' && props.actions.includes('cancel_label'),
)
const pickupInfo = computed(() => (labelShown.value ? pickupSummary(props.shipment) : null))
const cancellation = computed(() => cancellationSummary(props.shipment))
const refund = computed(() => refundSummary(props.shipment))

/** Scrolls to and focuses «Cancelar guía» (sale-cancel guard, handoff 39 §3); `false` when not offered. */
function focusCancelLabel(): boolean {
  const button = root.value?.querySelector<HTMLElement>('[data-testid="shipment-cancel-label"]')
  if (!button) return false
  button.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  button.focus()
  return true
}

defineExpose({ focusCancelLabel })

/** Provider texts are capped at 300 characters by the backend; the UI keeps the same bound. */
const FAILURE_TEXT_MAX = 300
/** T9 (handoff 37 §5): the provider reason, verbatim, when it sent one. */
const failureReason = computed(() => props.shipment.failure?.message?.trim().slice(0, FAILURE_TEXT_MAX) || null)
/** Without a provider text: a Spanish reason. */
const failureText = computed(() => {
  if (failureReason.value) return null
  const failure = props.shipment.failure
  if (!failure) return 'La última compra de guía no se completó.'
  if (failure.code === 'RECONCILED_NOT_PURCHASED') return 'Un gerente concilió la última compra: la guía no se compró.'
  return purchaseErrorMessage(failure.code, { provider: props.shipment.provider })
})
/**
 * L37 / handoff 37 §5: FAILED does not guarantee no charge (Skydropx async error with the payment
 * taken). «No se cobró» only for Envíos Perros with `providerPaymentStatus: null`: a Skydropx FAILED
 * with `null` may still have been charged (backend edge case), so it, an unknown provider and older
 * data without the field keep the prudent text.
 */
const failureChargeText = computed(() => {
  const status = props.shipment.failure?.providerPaymentStatus
  if (status === null && props.shipment.provider === 'ENVIOS_PERROS') return 'No se cobró. Puedes elegir otra tarifa.'
  if (status === 'refunded') return `${providerName.value} reembolsó el cobro. Puedes elegir otra tarifa.`
  if (status === 'paid') return `Reembolso pendiente en ${providerName.value}: se actualiza solo. Puedes elegir otra tarifa.`
  return 'Si el proveedor cobró, el monto vuelve a su saldo. Puedes elegir otra tarifa.'
})
const canBuyAgain = computed(() => failed.value && props.actions.includes('buy_label'))
const canReselectAfterFailure = computed(() => failed.value && !!props.canReselect)

// ─── Tracking ─────────────────────────────────────────────────────────────────

const tracking = useTrackingRefresh()
const trackingTitleId = useId()
const refreshOutcome = ref<{ tone: 'status' | 'error'; message: string; tooSoon?: true } | null>(null)

const timeline = computed(() => trackingTimeline(props.shipment.events))
const hasProviderEvents = computed(() => props.shipment.events.some((event) => event.source === 'POLL' || event.source === 'WEBHOOK'))
const trackable = computed(() => isTrackableShipmentStatus(props.shipment.status))
const canRefresh = computed(() => bought.value && props.actions.includes('refresh_tracking'))
const secondsLeft = computed(() => tracking.secondsLeft(props.shipment.id))
const cooldownText = computed(() => tracking.cooldownText(props.shipment.id))
const refreshing = computed(() => tracking.isRefreshing(props.shipment.id))
/** `lastTrackedAt` (handoff 39 §6): the last provider check, even without news. */
const checkedSource = computed(() => props.shipment.lastTrackedAt ?? tracking.refreshedAt(props.shipment.id))
const checkedAt = computed(() => relativeTimeText(checkedSource.value))
const checkedTitle = computed(() => trackingDateTime(checkedSource.value) ?? undefined)
const etaText = computed(() => (props.shipment.status === 'DELIVERED' || cancelled.value ? null : estimatedDeliveryText(props.estimatedDeliveryAt)))
const staleSince = computed(() => trackingStaleSince(props.shipment))
const staleText = computed(() => (staleSince.value ? trackingStaleText(staleSince.value) : null))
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
  else if (outcome.kind === 'too_soon') refreshOutcome.value = { tone: 'status', message: outcome.message, tooSoon: true }
  else if (outcome.kind === 'error') refreshOutcome.value = { tone: 'error', message: outcome.message }
}

// T6 polish: the 429 note belongs to its countdown; it goes when the countdown ends.
watch(secondsLeft, (seconds, previous) => {
  if (seconds === 0 && previous > 0 && refreshOutcome.value?.tooSoon) refreshOutcome.value = null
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
  <div ref="root" class="order-shipment" data-testid="order-shipment">
    <template v-if="labelShown">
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
      <div
        v-if="cancellation || refund"
        class="order-shipment__panel"
        :data-tone="refund?.tone === 'danger' ? 'danger' : cancelled && refund?.tone === 'success' ? 'success' : 'warning'"
        data-testid="shipment-cancellation"
        role="status"
      >
        <UIcon :name="cancelled ? 'i-lucide-file-x-2' : 'i-lucide-hourglass'" class="size-5 shrink-0" aria-hidden="true" />
        <div class="min-w-0 flex-1 space-y-1">
          <p v-if="cancellation" class="font-semibold">{{ cancellation.title }}</p>
          <p v-if="cancellation?.reason || cancellation?.when" class="text-sm">
            <template v-if="cancellation.reason">Motivo: {{ cancellation.reason }}</template>
            <template v-if="cancellation.reason && cancellation.when"> · </template>
            <span v-if="cancellation.when" class="hf-figure">{{ cancellation.when }}</span>
          </p>
          <p v-if="refund" class="text-sm" data-testid="shipment-refund">{{ refund.title }}</p>
          <p v-if="refund?.note" class="text-xs text-(--hf-muted)">{{ refund.note }}</p>
          <p v-if="refund" class="text-xs text-(--hf-muted)">El reembolso va al saldo de la paquetería, no al cliente.</p>
          <p v-if="cancellation?.note" class="text-xs text-(--hf-muted)">{{ cancellation.note }}</p>
        </div>
      </div>
      <div
        v-if="pickupInfo"
        class="order-shipment__panel"
        :data-tone="pickupInfo.tone === 'warning' ? 'warning' : 'info'"
        data-testid="shipment-pickup"
        role="status"
      >
        <UIcon :name="pickupInfo.tone === 'warning' ? 'i-lucide-circle-help' : 'i-lucide-calendar-check'" class="size-5 shrink-0" aria-hidden="true" />
        <p class="min-w-0 flex-1 text-sm">{{ pickupInfo.text }}</p>
      </div>
      <p v-if="pickupExpired" class="text-xs text-(--hf-muted)" data-testid="shipment-pickup-expired">
        El plazo para pedir recolección ya venció. Lleva el paquete a una sucursal de la paquetería.
      </p>
      <div v-if="canReprint || hasPolicy || canRefresh || canRequestPickup || canCancelLabel" class="order-shipment__actions">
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
        <UButton
          v-if="canRequestPickup"
          icon="i-lucide-calendar-clock"
          size="sm"
          color="neutral"
          variant="outline"
          class="min-h-11 sm:min-h-0"
          data-testid="shipment-request-pickup"
          @click="emit('request-pickup')"
        >
          Pedir recolección
        </UButton>
        <!-- Design 07: «Cancelar guía» last and in red (it triggers a provider refund). -->
        <UButton
          v-if="canCancelLabel"
          icon="i-lucide-file-x-2"
          size="sm"
          color="error"
          variant="ghost"
          class="min-h-11 sm:min-h-0"
          data-testid="shipment-cancel-label"
          @click="emit('cancel-label')"
        >
          Cancelar guía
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
          <span v-if="checkedAt" class="text-xs text-(--hf-muted)" :title="checkedTitle" data-testid="tracking-checked">Actualizado {{ checkedAt }}</span>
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
              <p class="order-shipment__event">{{ entry.title }}</p>
              <StatusBadge
                v-if="entry.badge"
                v-bind="entry.badge"
                aria-prefix="Estado del evento:"
                class="order-shipment__event-badge"
                data-testid="tracking-event-badge"
              />
              <p v-if="entry.detail" class="order-shipment__where">{{ entry.detail }}</p>
              <p v-if="entry.location" class="order-shipment__where">{{ entry.location }}</p>
            </div>
            <span v-if="entry.when" class="order-shipment__when">{{ entry.when }}</span>
          </li>
        </ol>
      </section>
    </template>

    <div v-else-if="labelPending" class="order-shipment__panel" data-tone="info" data-testid="order-shipment-label-pending" role="status">
      <UIcon name="i-lucide-loader-circle" class="size-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <div class="min-w-0 flex-1 space-y-2">
        <p class="font-semibold text-(--hf-heading)">{{ pendingTitle }}</p>
        <p class="text-sm">{{ LABEL_PENDING_MESSAGE }}</p>
        <p v-if="startedAt || pendingCheckedAt" class="text-xs text-(--hf-muted)" data-testid="order-shipment-label-pending-checked">
          <template v-if="startedAt">Comprada {{ startedAt }}</template>
          <template v-if="startedAt && pendingCheckedAt"> · </template>
          <template v-if="pendingCheckedAt">Última consulta a {{ providerName }} {{ pendingCheckedAt }}</template>
        </p>
        <UButton
          v-if="canReconcile"
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-lucide-scale"
          class="min-h-11 sm:min-h-0"
          data-testid="shipment-reconcile"
          @click="emit('reconcile')"
        >
          Conciliar…
        </UButton>
      </div>
    </div>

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

    <div v-else-if="failed" class="order-shipment__panel" data-tone="warning" data-testid="order-shipment-failed" role="status">
      <UIcon name="i-lucide-file-x-2" class="size-5 shrink-0" aria-hidden="true" />
      <div class="min-w-0 flex-1 space-y-2">
        <p class="font-semibold">La paquetería no generó la guía</p>
        <p v-if="failureReason" class="text-sm" data-testid="order-shipment-failed-reason">«{{ failureReason }}»</p>
        <p v-else-if="failureText" class="text-sm">{{ failureText }}</p>
        <p class="text-xs text-(--hf-muted)" data-testid="order-shipment-failed-charge">{{ failureChargeText }}</p>
        <div v-if="canBuyAgain || canReselectAfterFailure" class="order-shipment__actions">
          <UButton
            v-if="canBuyAgain"
            size="sm"
            icon="i-lucide-file-plus-2"
            class="hf-primary-control min-h-11 sm:min-h-0"
            data-testid="shipment-failed-buy-label"
            @click="emit('buy-label')"
          >
            Generar guía
          </UButton>
          <UButton
            v-if="canReselectAfterFailure"
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-repeat"
            class="min-h-11 sm:min-h-0"
            data-testid="shipment-failed-reselect"
            @click="emit('reselect')"
          >
            Cambiar tarifa
          </UButton>
        </div>
      </div>
    </div>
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
.order-shipment__panel[data-tone='info'] { border-color: var(--hf-border); background: var(--hf-surface-muted); }
.order-shipment__panel[data-tone='info'] > :first-child { color: var(--hf-active); }
.order-shipment__panel[data-tone='info'] .font-semibold { color: var(--hf-heading); }
.order-shipment__panel[data-tone='success'] { border-color: color-mix(in srgb, var(--hf-success) 30%, var(--hf-surface)); background: color-mix(in srgb, var(--hf-success) 12%, var(--hf-surface)); }
.order-shipment__panel[data-tone='success'] > :first-child, .order-shipment__panel[data-tone='success'] .font-semibold { color: var(--hf-success); }
.order-shipment__refresh:empty { display: none; }
.order-shipment__tracking { display: grid; gap: 8px; margin-top: 4px; }
.order-shipment__tracking-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.order-shipment__timeline { display: grid; margin: 0; padding: 0; list-style: none; }
.order-shipment__timeline li { position: relative; display: grid; grid-template-columns: 20px 1fr auto; gap: 12px; padding-bottom: 14px; }
.order-shipment__timeline li::before { content: ''; position: absolute; left: 9px; top: 20px; bottom: 0; width: 2px; background: var(--hf-border); }
.order-shipment__timeline li:last-child { padding-bottom: 0; }
.order-shipment__event-badge { margin-top: 4px; }
.order-shipment__timeline li:last-child::before { display: none; }
.order-shipment__dot { width: 20px; height: 20px; border-radius: 50%; background: var(--hf-surface); box-shadow: inset 0 0 0 2px var(--hf-border); }
.order-shipment__timeline li[data-current='true'] .order-shipment__dot { box-shadow: inset 0 0 0 2px var(--hf-active), inset 0 0 0 6px var(--hf-surface), inset 0 0 0 10px var(--hf-active); }
.order-shipment__timeline li[data-alert='true'] .order-shipment__dot { box-shadow: inset 0 0 0 2px var(--hf-danger), inset 0 0 0 6px var(--hf-surface), inset 0 0 0 10px var(--hf-danger); }
.order-shipment__event { font-weight: 500; color: var(--hf-ink); }
.order-shipment__timeline li[data-current='true'] .order-shipment__event { font-weight: 600; color: var(--hf-heading); }
.order-shipment__timeline li[data-alert='true'] .order-shipment__event { color: var(--hf-danger); }
.order-shipment__where { font-size: 12px; color: var(--hf-muted); overflow-wrap: anywhere; }
.order-shipment__when { font-size: 12px; color: var(--hf-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 639px) {
  .order-shipment__actions > * { flex: 1 1 100%; justify-content: center; }
}
</style>
