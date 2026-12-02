<script setup lang="ts">
/**
 * «Pedir recolección» (design 05 frame 3; handoff 39 §2; a pickup may be charged, so it follows the
 * money rules). Offered only with the backend `request_pickup` action (`create:Shipment`).
 *
 * - Dates limited by the pickup rules (shipment `pickup.rules` → option rules → documented provider
 *   rules; see pickupRulesFor): a closed range lists its allowed days (weekdays only when the rules
 *   say so); an open range (Skydropx, coverage checked by the backend) is a date field from today.
 *   `422 PICKUP_DATE_OUT_OF_RANGE` replaces the range with what the provider offers.
 * - Optional window: «Sin preferencia» (the backend / provider default) or one of the rule windows.
 * - Key rules in usePickupRequest; after an uncertain result the form is locked and only
 *   «Reintentar» (same body, same key) is offered. A `202` UNKNOWN is never retried.
 */
import { computed, ref, watch } from 'vue'
import type { CalendarDate } from '@internationalized/date'
import { calendarPartsToDateString, parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
import { usePickupRequest, type PickupRequestResult } from '../composables/usePickupRequest'
import type { PickupRequestPayload, PickupRules, Shipment } from '../interfaces/shipments.types'
import { businessToday, providerLabel } from '../utils/orderFormat'
import { shipmentCarrierText } from '../utils/shipmentFormat'
import {
  isPickupDateAllowed,
  pickupDates,
  pickupDayLabel,
  pickupRangeText,
  pickupRulesFor,
  pickupSummary,
  pickupWindowText,
  rulesFromOutOfRange,
  type PickupRulesView,
} from '../utils/shipmentLifecycle'

const props = defineProps<{
  open: boolean
  saleId: string
  shipment: Shipment
  /** `order.shipping` (selected option pickup rules, when the read carries them). */
  shipping?: { pickup?: PickupRules | null } | null
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const requester = usePickupRequest(() => props.saleId)

const today = ref(businessToday())
const rules = ref<PickupRulesView>(pickupRulesFor(props.shipment, props.shipping, today.value))
const date = ref('')
/** Index in `rules.windows`; `-1` = «Sin preferencia». */
const windowIndex = ref(-1)
const phase = ref<'form' | 'requested' | 'unknown'>('form')
const result = ref<Shipment | null>(null)
const error = ref<{ code: string; message: string; stop: boolean } | null>(null)

/** `YYYY-MM-DD` ↔ the system date field (no JS Date, so no zone shift). */
const toCalendar = (value: string): CalendarDate | undefined => parseMexicoCityCalendarDate(value) ?? undefined

const providerName = computed(() => providerLabel(props.shipment.provider) ?? 'la paquetería')
const description = computed(() => {
  const carrier = shipmentCarrierText(props.shipment)
  return `${carrier.carrier} · ${props.shipment.trackingNumber ?? 'Sin número de guía'}`
})
const days = computed(() => pickupDates(rules.value))
const openRange = computed(() => rules.value.latestDate === null)
const expired = computed(() => !openRange.value && days.value.length === 0)
const locked = computed(() => requester.uncertain.value)
const canSubmit = computed(
  () =>
    phase.value === 'form' &&
    rules.value.available &&
    isPickupDateAllowed(rules.value, date.value) &&
    !requester.isPending.value &&
    !locked.value &&
    !error.value?.stop,
)
const resultSummary = computed(() => (result.value ? pickupSummary(result.value) : null))

watch(
  () => props.open,
  (open) => {
    if (!open) return
    phase.value = 'form'
    result.value = null
    error.value = null
    today.value = businessToday()
    const held = requester.held.value
    rules.value = pickupRulesFor(props.shipment, props.shipping, today.value)
    // A held (uncertain) attempt survives closing the dialog: show its locked body.
    date.value = held?.payload.date ?? ''
    windowIndex.value = held?.payload.windowFrom ? rules.value.windows.findIndex((w) => w.from === held.payload.windowFrom && w.to === held.payload.windowTo) : -1
  },
  { immediate: true },
)

function payload(): PickupRequestPayload {
  const body: PickupRequestPayload = { date: date.value }
  const window = rules.value.windows[windowIndex.value]
  if (window) {
    body.windowFrom = window.from
    body.windowTo = window.to
  }
  return body
}

function apply(outcome: PickupRequestResult) {
  switch (outcome.kind) {
    case 'pending':
      return
    case 'requested':
      result.value = outcome.shipment
      phase.value = 'requested'
      return
    case 'unknown':
      result.value = outcome.shipment
      phase.value = 'unknown'
      return
    case 'error':
      error.value = { code: outcome.code, message: outcome.message, stop: outcome.stop }
      if (outcome.range) {
        rules.value = rulesFromOutOfRange(rules.value, { ...outcome.range }, today.value)
        if (!isPickupDateAllowed(rules.value, date.value)) date.value = ''
        if (windowIndex.value >= rules.value.windows.length) windowIndex.value = -1
      }
  }
}

async function confirm() {
  if (!canSubmit.value) return
  error.value = null
  apply(await requester.request(props.shipment, payload()))
}

async function retry() {
  if (requester.isPending.value) return
  error.value = null
  apply(await requester.retry())
}

function close() {
  emit('update:open', false)
}

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Pedir recolección"
    :description="description"
    :dismissible="!requester.isPending.value"
    :content="{ class: 'sm:max-w-lg' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4" data-testid="pickup-dialog">
        <div v-if="phase === 'requested'" class="pickup-dialog__panel" data-tone="success" data-testid="pickup-done" role="status">
          <UIcon name="i-lucide-circle-check" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">{{ resultSummary?.text ?? 'Recolección pedida.' }}</p>
        </div>

        <div v-else-if="phase === 'unknown'" class="pickup-dialog__panel" data-tone="warning" data-testid="pickup-unknown" role="status">
          <UIcon name="i-lucide-circle-help" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">No pudimos confirmar la recolección; revísala en el panel de {{ providerName }}.</p>
        </div>

        <div v-else-if="!rules.available" class="pickup-dialog__panel" data-tone="warning" data-testid="pickup-not-available" role="status">
          <UIcon name="i-lucide-info" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">Este servicio no ofrece recolección desde el punto de venta. Lleva el paquete a una sucursal de la paquetería.</p>
        </div>

        <form v-else id="pickup-form" class="space-y-4" @submit.prevent="confirm">
          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold text-(--hf-heading)">Fecha</legend>
            <p v-if="expired" class="text-sm text-(--hf-muted)" data-testid="pickup-expired">
              Ya pasó el plazo para pedir la recolección de esta guía. Lleva el paquete a una sucursal de la paquetería.
            </p>
            <template v-else>
              <div v-if="!openRange" class="flex flex-wrap gap-2" role="radiogroup" aria-label="Fecha de recolección">
                <button
                  v-for="day in days"
                  :key="day"
                  type="button"
                  role="radio"
                  class="pickup-dialog__choice"
                  :aria-checked="date === day"
                  :data-selected="date === day ? 'true' : undefined"
                  :disabled="locked"
                  :data-testid="`pickup-date-${day}`"
                  @click="date = day"
                >
                  {{ pickupDayLabel(day) }}
                </button>
              </div>
              <UInputDate
                v-else
                :model-value="toCalendar(date)"
                :min-value="toCalendar(rules.earliestDate)"
                class="w-full sm:w-56"
                :ui="{ base: 'min-h-11' }"
                :disabled="locked"
                aria-label="Fecha de recolección"
                data-testid="pickup-date-input"
                @update:model-value="date = calendarPartsToDateString($event) ?? ''"
              />
              <p class="text-xs text-(--hf-muted)" data-testid="pickup-range">
                {{ pickupRangeText(rules) }}
                <template v-if="openRange"> {{ providerName }} confirma la fecha con su cobertura antes de agendar.</template>
              </p>
            </template>
          </fieldset>

          <fieldset v-if="!expired" class="space-y-2">
            <legend class="text-sm font-semibold text-(--hf-heading)">Ventana</legend>
            <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Ventana de recolección">
              <button
                type="button"
                role="radio"
                class="pickup-dialog__choice"
                :aria-checked="windowIndex === -1"
                :data-selected="windowIndex === -1 ? 'true' : undefined"
                :disabled="locked"
                data-testid="pickup-window-none"
                @click="windowIndex = -1"
              >
                Sin preferencia
              </button>
              <button
                v-for="(window, index) in rules.windows"
                :key="`${window.from}-${window.to}`"
                type="button"
                role="radio"
                class="pickup-dialog__choice"
                :aria-checked="windowIndex === index"
                :data-selected="windowIndex === index ? 'true' : undefined"
                :disabled="locked"
                :data-testid="`pickup-window-${index}`"
                @click="windowIndex = index"
              >
                {{ pickupWindowText(window.from, window.to) }}
              </button>
            </div>
            <p class="text-xs text-(--hf-muted)">La paquetería puede confirmar otra ventana dentro de su horario.</p>
          </fieldset>

          <p class="text-xs text-(--hf-muted)">La paquetería puede cobrar la recolección del saldo de {{ providerName }}.</p>
        </form>

        <div v-if="error" class="pickup-dialog__panel" :data-tone="locked ? 'warning' : 'danger'" data-testid="pickup-error" role="alert">
          <UIcon name="i-lucide-triangle-alert" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">{{ error.message }}</p>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <template v-if="phase !== 'form' || !rules.available || expired">
          <UButton class="hf-primary-control min-h-11 justify-center sm:min-h-0" data-testid="pickup-close" @click="close">
            {{ phase === 'form' ? 'Cerrar' : 'Listo' }}
          </UButton>
        </template>
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="requester.isPending.value"
            data-testid="pickup-cancel"
            @click="close"
          >
            Cancelar
          </UButton>
          <UButton
            v-if="locked"
            icon="i-lucide-rotate-cw"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="requester.isPending.value"
            :loading="requester.isPending.value"
            data-testid="pickup-retry"
            @click="retry"
          >
            Reintentar
          </UButton>
          <UButton
            v-else-if="!error?.stop"
            type="submit"
            form="pickup-form"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="!canSubmit"
            :loading="requester.isPending.value"
            data-testid="pickup-confirm"
          >
            Pedir recolección
          </UButton>
        </template>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.pickup-dialog__choice { min-height: 44px; padding: 8px 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font-size: 14px; cursor: pointer; }
.pickup-dialog__choice:hover:not(:disabled):not([data-selected='true']) { border-color: var(--hf-field-border); }
.pickup-dialog__choice[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); color: var(--hf-active); font-weight: 600; }
.pickup-dialog__choice:disabled { cursor: not-allowed; opacity: 0.7; }
.pickup-dialog__choice:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
.pickup-dialog__panel { display: flex; gap: 10px; align-items: flex-start; padding: 12px 16px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); color: var(--hf-ink); font-size: 14px; }
.pickup-dialog__panel[data-tone='success'] { border-color: color-mix(in srgb, var(--hf-success) 30%, var(--hf-surface)); background: color-mix(in srgb, var(--hf-success) 12%, var(--hf-surface)); }
.pickup-dialog__panel[data-tone='success'] > :first-child { color: var(--hf-success); }
.pickup-dialog__panel[data-tone='warning'] { border-color: color-mix(in srgb, var(--hf-warning) 30%, var(--hf-warning-soft)); background: var(--hf-warning-soft); }
.pickup-dialog__panel[data-tone='warning'] > :first-child { color: var(--hf-warning); }
.pickup-dialog__panel[data-tone='danger'] { border-color: var(--hf-danger-border); background: var(--hf-danger-soft); }
.pickup-dialog__panel[data-tone='danger'] > :first-child { color: var(--hf-danger); }
</style>
