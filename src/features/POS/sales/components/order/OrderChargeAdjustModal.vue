<script setup lang="ts">
/**
 * OrderChargeAdjustModal — «Ajustar cobro de envío» (ODD pos-sale-ux-redesign T4f + T4k, S9, owner
 * L22; board 07-pedido-ajuste-envio.html frame 2 and «Sin cambio»). Opened from the «Cobro de envío
 * al cliente» row of the order summary (update:ShippingCharge).
 *
 * Board 07: 620 px; the five shortcuts are choice cards in 2 columns whose description is the live
 * result («50 % del envío → cobra $73.59»); the value of a percentage / support / fixed charge stays
 * editable inside the chosen card (50 % and $100.00 by default, as the board). It opens on «Cobrar
 * un monto fijo» at today's charge, so «Después» always has values and «Guardar ajuste» starts
 * disabled («Este ajuste no cambia el cobro.»). The preview reads Cobro → Apoyo → (Seguro) → Total.
 * The reason is required: 4 chips, «Otro» reveals the text field.
 *
 * «Guardar ajuste» stays disabled while the charge would not change: the backend answers a no-op
 * with `unchanged: true` and writes nothing. «Volver al predeterminado» is the exception: with an
 * adjustment in force it can always be saved, because it clears the adjustment and its label.
 *
 * «Cobro de envío al cliente» is the shipping charge WITHOUT insurance, as in the summary row. The
 * insurance charged to the customer is its own «Seguro del envío» line and is part of the total.
 * T4g (L11): «Monto que paga el cliente» is typed as that same shipping charge (insurance shown apart
 * as «+ $45.00 de seguro» and added), then sent as today's `chargeCents` = shipping + insurance.
 *
 * The preview follows owner option B (presets apply to the shipping cost only; insurance charged
 * to the customer stays on top); after saving, the summary shows the backend's value. The request
 * bodies are unchanged: `{ chargeCents, reason }` or `{ preset, value?, reason }`, sent once
 * (money path: never retried here).
 *
 * UModal (Reka dialog): Esc and ✕ close, focus is trapped and goes back to the row.
 */
import { computed, nextTick, reactive, watch } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { ChargePresetTarget, ShippingChargePreset } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { PERCENT_MAX, PERCENT_MIN, presetChargePreview } from '@/features/shipping/pos-order/utils/shippingSupport'

const props = defineProps<{
  open: boolean
  order: PosOrderController
  /** «Afimex · Standard» / «Reparto propio». */
  serviceName: string
  /** Shipping cost only (own route: the zone surcharge). */
  costCents: number
  /** Insurance charged to the customer, kept on top of any preset (0 when none). */
  insuranceCents: number
  /** Phone: full screen. */
  fullscreen?: boolean
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

/** `MANUAL` is «Cobrar un monto fijo» (shipping only; sent as `chargeCents` + insurance); the rest are the server presets (handoff 41 §4). */
type AdjustMode = ShippingChargePreset | 'MANUAL'

const REASONS = ['Cliente frecuente', 'Compensación por retraso', 'Error en la cotización'] as const
const OTHER = 'OTHER'
/** Board 07 card values. */
const DEFAULT_PERCENT = '50'
const DEFAULT_SUPPORT_CENTS = 10_000

const form = reactive<{
  mode: AdjustMode | null
  /** «Cobrar un monto fijo»: the shipping charge only (insurance excluded). */
  cents: number | null
  percent: string
  supportCents: number | null
  /** A frequent reason, or `OTHER` (then `otherText` is the reason). */
  reasonChoice: string | null
  otherText: string
  error: string | null
}>({ mode: null, cents: null, percent: DEFAULT_PERCENT, supportCents: DEFAULT_SUPPORT_CENTS, reasonChoice: null, otherText: '', error: null })

/** The whole selection charge (shipping + insurance charged to the customer), as the backend holds it. */
const beforeCents = computed(() => props.order.selection?.shippingChargeCents ?? 0)
/** «Cobro de envío al cliente»: the shipping part only. */
const shippingOnly = (charge: number) => Math.max(0, charge - props.insuranceCents)
const computedCents = computed(() => props.order.selection?.shippingChargeComputedCents ?? beforeCents.value)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    // Board «Sin cambio»: a card is always chosen; today's charge changes nothing yet.
    form.mode = 'MANUAL'
    form.cents = shippingOnly(beforeCents.value)
    form.percent = DEFAULT_PERCENT
    form.supportCents = DEFAULT_SUPPORT_CENTS
    form.reasonChoice = null
    form.otherText = ''
    form.error = null
  },
  { immediate: true },
)

const percentValue = computed<number | null>(() => {
  const text = form.percent.trim()
  return /^\d+$/.test(text) ? Number(text) : null
})

function presetPreview(preset: ShippingChargePreset, value: number | null): number | null {
  return presetChargePreview({
    preset,
    value,
    costCents: props.costCents,
    insuranceCents: props.insuranceCents,
    computedCents: computedCents.value,
  })
}

const percentCharge = computed(() => presetPreview('PERCENT', percentValue.value))
const supportTooHigh = computed(() => form.supportCents != null && form.supportCents > props.costCents)
const amountCharge = computed(() => (supportTooHigh.value ? null : presetPreview('AMOUNT', form.supportCents)))

const items = computed<HfRadioCardItem[]>(() => [
  {
    value: 'FREE',
    label: 'Envío gratis',
    description: props.insuranceCents > 0 ? 'El cliente no paga envío; solo el seguro' : 'El cliente no paga envío',
  },
  {
    value: 'PERCENT',
    label: 'Apoyo en porcentaje',
    description:
      percentCharge.value == null
        ? `Escribe un porcentaje de ${PERCENT_MIN} a ${PERCENT_MAX}`
        : `${percentValue.value} % del envío → cobra ${formatCentsMXN(shippingOnly(percentCharge.value))}`,
  },
  {
    value: 'AMOUNT',
    label: 'Apoyo en monto',
    description: supportTooHigh.value
      ? `El apoyo no puede pasar de ${formatCentsMXN(props.costCents)}`
      : amountCharge.value == null
        ? 'Escribe el monto de apoyo'
        : `${formatCentsMXN(form.supportCents!)} de apoyo → cobra ${formatCentsMXN(shippingOnly(amountCharge.value))}`,
  },
  { value: 'MANUAL', label: 'Cobrar un monto fijo', description: 'Escribe cuánto paga el cliente' },
  {
    value: 'DEFAULT',
    label: 'Volver al predeterminado',
    description: props.order.isChargeAdjusted
      ? `Regresa a la política → cobra ${formatCentsMXN(shippingOnly(computedCents.value))}`
      : 'No hay ajuste guardado',
    disabled: !props.order.isChargeAdjusted,
  },
])

function chooseMode(value: string) {
  form.mode = value as AdjustMode
  form.error = null
}

/** «Cobrar un monto fijo» as the request's `chargeCents`: the typed shipping plus the insurance on top. */
const manualChargeCents = computed<number | null>(() =>
  form.cents != null && form.cents >= 0 ? form.cents + props.insuranceCents : null,
)

/** The customer charge the chosen card would give, or `null` while its value is missing / invalid. */
const afterCents = computed<number | null>(() => {
  switch (form.mode) {
    case null:
      return null
    case 'MANUAL':
      return manualChargeCents.value
    case 'PERCENT':
      return percentCharge.value
    case 'AMOUNT':
      return amountCharge.value
    default:
      return presetPreview(form.mode, null)
  }
})

const supportOf = (charge: number) => Math.max(0, props.costCents - shippingOnly(charge))

const preview = computed(() => {
  const after = afterCents.value
  const before = beforeCents.value
  return {
    supportFrom: supportOf(before),
    supportTo: after == null ? null : supportOf(after),
    chargeFrom: shippingOnly(before),
    chargeTo: after == null ? null : shippingOnly(after),
    totalFrom: props.order.merchandiseCents + before,
    totalTo: after == null ? null : props.order.merchandiseCents + after,
  }
})

/** «Volver al predeterminado» with an adjustment in force always does something: it clears it. */
const clearsAdjustment = computed(() => form.mode === 'DEFAULT' && props.order.isChargeAdjusted)
const unchanged = computed(
  () => !clearsAdjustment.value && afterCents.value !== null && afterCents.value === beforeCents.value,
)
const saveDisabled = computed(() => !form.mode || unchanged.value || props.order.chargePending)
const hint = computed(() => {
  if (!form.mode) return 'Elige cómo ajustar el cobro.'
  if (clearsAdjustment.value) return 'Quita el ajuste del gerente y su etiqueta.'
  return null
})

const reasonText = computed(() => (form.reasonChoice === OTHER ? form.otherText.trim() : form.reasonChoice ?? ''))

async function chooseReason(choice: string) {
  form.reasonChoice = choice
  form.error = null
  if (choice !== OTHER) return
  await nextTick()
  document.getElementById('order-adjust-reason')?.focus()
}

/** The request target, or the Spanish reason it cannot be sent yet. */
function target(): { target: number | ChargePresetTarget } | { error: string } {
  switch (form.mode) {
    case 'MANUAL':
      if (manualChargeCents.value == null) return { error: 'Escribe el nuevo cobro (puede ser $0.00).' }
      return { target: manualChargeCents.value }
    case 'PERCENT': {
      const value = percentValue.value
      if (value == null || value < PERCENT_MIN || value > PERCENT_MAX) return { error: 'Escribe un porcentaje de 1 a 100.' }
      return { target: { preset: 'PERCENT', value } }
    }
    case 'AMOUNT': {
      const value = form.supportCents
      if (value == null || value < 0) return { error: 'Escribe el monto de apoyo (puede ser $0.00).' }
      if (value > props.costCents) {
        return { error: `El apoyo no puede pasar del costo del envío (${formatCentsMXN(props.costCents)}). Usa «Envío gratis».` }
      }
      return { target: { preset: 'AMOUNT', value } }
    }
    case 'FREE':
    case 'DEFAULT':
      return { target: { preset: form.mode } }
    default:
      return { error: 'Elige cómo ajustar el cobro.' }
  }
}

async function submit() {
  if (saveDisabled.value) return
  const result = target()
  if ('error' in result) {
    form.error = result.error
    return
  }
  if (!form.reasonChoice) {
    form.error = 'Elige el motivo del ajuste.'
    return
  }
  const reason = reasonText.value
  if (reason.length < 3 || reason.length > 200) {
    form.error = 'El motivo lleva de 3 a 200 caracteres.'
    return
  }
  form.error = null
  if (await props.order.adjustCharge(result.target, reason)) emit('update:open', false)
}

const description = computed(() => {
  const paid = props.insuranceCents > 0
    ? `${formatCentsMXN(shippingOnly(beforeCents.value))} de envío y ${formatCentsMXN(props.insuranceCents)} de seguro`
    : formatCentsMXN(shippingOnly(beforeCents.value))
  return `${props.serviceName} cuesta ${formatCentsMXN(props.costCents)} · hoy el cliente paga ${paid} · solo gerentes`
})

const fmt = (cents: number | null) => (cents == null ? '—' : formatCentsMXN(cents))
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    title="Ajustar cobro de envío"
    :description="description"
    :fullscreen="fullscreen"
    :dismissible="!order.chargePending"
    :close="order.chargePending ? false : { class: 'size-11 justify-center', 'aria-label': 'Cerrar' }"
    :ui="{ content: 'hf-theme hf-ui sm:max-w-[620px]', header: 'sm:py-3', body: 'grid gap-3 sm:py-3', footer: 'sm:py-3' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <form id="order-adjust-form" class="grid gap-3" data-testid="order-adjust-form" @submit.prevent="submit">
        <HfRadioCards
          class="order-adjust-cards"
          :items="items"
          :model-value="form.mode"
          label="Tipo de ajuste"
          selected-label=""
          data-testid="order-adjust-presets"
          @update:model-value="chooseMode"
        >
          <template #selected="{ item }">
            <label v-if="item.value === 'PERCENT'" class="order-adjust__field" for="order-adjust-percent">
              <span class="sr-only">Porcentaje que paga la tienda</span>
              <UInput
                id="order-adjust-percent"
                v-model="form.percent"
                data-testid="order-adjust-percent"
                inputmode="numeric"
                autocomplete="off"
                class="max-w-32"
              >
                <template #trailing><span class="order-adjust__muted">%</span></template>
              </UInput>
            </label>
            <label v-else-if="item.value === 'AMOUNT'" class="order-adjust__field" for="order-adjust-support">
              <span class="sr-only">Monto de apoyo</span>
              <HfMoneyInput
                id="order-adjust-support"
                v-model="form.supportCents"
                class="max-w-40"
                data-testid="order-adjust-support"
                :min-cents="0"
              />
            </label>
            <div v-else-if="item.value === 'MANUAL'" class="order-adjust__field">
              <label for="order-adjust-amount" class="sr-only">
                {{ insuranceCents > 0 ? 'Monto que paga el cliente (sin seguro)' : 'Monto que paga el cliente' }}
              </label>
              <HfMoneyInput
                id="order-adjust-amount"
                v-model="form.cents"
                class="max-w-40"
                data-testid="order-adjust-amount"
                :min-cents="0"
              />
              <span
                v-if="insuranceCents > 0"
                class="order-adjust__muted"
                data-testid="order-adjust-amount-insurance"
              >
                + {{ formatCentsMXN(insuranceCents) }} de seguro
              </span>
            </div>
          </template>
        </HfRadioCards>

        <div class="order-adjust-preview" data-testid="order-adjust-preview" aria-live="polite">
          <span class="order-adjust-preview__head">Vista previa</span>
          <span class="order-adjust-preview__head order-adjust-preview__fig">Antes</span>
          <span aria-hidden="true" />
          <span class="order-adjust-preview__head order-adjust-preview__fig">Después</span>

          <span data-row="charge">Cobro de envío al cliente</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.chargeFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(preview.chargeTo) }}</span>

          <span data-row="support">Apoyo de la tienda</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.supportFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(preview.supportTo) }}</span>

          <template v-if="insuranceCents > 0">
            <span data-row="insurance" data-testid="order-adjust-insurance">Seguro del envío</span>
            <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(insuranceCents) }}</span>
            <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
            <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(insuranceCents) }}</span>
          </template>

          <span data-row="total" class="order-adjust__strong">Total del pedido</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.totalFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(preview.totalTo) }}</span>
        </div>

        <div class="order-adjust__field">
          <span class="order-adjust__label">Motivo <span class="order-adjust__muted">(obligatorio)</span></span>
          <div class="hf-toggle-chips" role="group" aria-label="Motivo">
            <button
              v-for="reason in REASONS"
              :key="reason"
              type="button"
              class="hf-toggle-chip order-adjust__chip"
              :aria-pressed="form.reasonChoice === reason ? 'true' : 'false'"
              @click="chooseReason(reason)"
            >
              {{ reason }}
            </button>
            <button
              type="button"
              class="hf-toggle-chip order-adjust__chip"
              :aria-pressed="form.reasonChoice === OTHER ? 'true' : 'false'"
              aria-controls="order-adjust-reason"
              @click="chooseReason(OTHER)"
            >
              Otro
            </button>
          </div>
          <UInput
            v-if="form.reasonChoice === OTHER"
            id="order-adjust-reason"
            v-model="form.otherText"
            aria-label="Escribe el motivo"
            data-testid="order-adjust-reason"
            autocomplete="off"
            :maxlength="200"
            placeholder="Escribe el motivo (queda en el historial del pedido)"
          />
        </div>

        <p v-if="form.error" class="order-adjust__error" role="alert">{{ form.error }}</p>
        <p v-if="order.chargeError" class="order-adjust__error" role="alert">{{ order.chargeError }}</p>
      </form>
    </template>

    <template #footer>
      <div class="order-adjust__foot">
        <p v-if="unchanged" class="order-adjust__same" role="status" data-testid="order-adjust-same">
          <UIcon name="i-lucide-info" class="size-4 shrink-0" aria-hidden="true" />
          <span>Este ajuste no cambia el cobro.</span>
        </p>
        <p v-else-if="hint" class="order-adjust__same">{{ hint }}</p>
        <div class="order-adjust__actions">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-x"
            label="Cancelar"
            class="min-h-11 justify-center"
            :disabled="order.chargePending"
            @click="emit('update:open', false)"
          />
          <UButton
            type="submit"
            form="order-adjust-form"
            icon="i-lucide-check"
            label="Guardar ajuste"
            class="min-h-11 justify-center"
            data-testid="order-adjust-submit"
            :loading="order.chargePending"
            :disabled="saveDisabled"
            @click.prevent="submit"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
/* Board 07: the five shortcuts in 2 columns (one on narrow phones). */
.order-adjust-cards {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
}
@media (max-width: 479px) {
  .order-adjust-cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
.order-adjust-cards :deep(.hf-radio-card__button) {
  gap: 10px;
  min-height: 60px;
  padding: 10px 14px;
}
.order-adjust-cards :deep(.hf-radio-card__desc) {
  font-size: 12px;
}
.order-adjust-cards :deep(.hf-radio-card__extra) {
  padding: 0 14px 10px 48px;
}
/* Disabled «Volver al predeterminado»: page tone and a muted title, not a faded card. */
.order-adjust-cards :deep(.hf-radio-card:has(> [aria-disabled='true'])) {
  background-color: var(--hf-page);
}
.order-adjust-cards :deep(.hf-radio-card__button[aria-disabled='true']) {
  opacity: 1;
}
.order-adjust-cards :deep(.hf-radio-card__button[aria-disabled='true'] .hf-radio-card__title) {
  color: var(--hf-muted);
}
/* Board 07 chip size: the four reasons fit one row at 620 px. */
.order-adjust__chip {
  padding: 0 12px;
  font-size: 13px;
}
.order-adjust__field {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--hf-ink);
}
.order-adjust__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-ink);
}
.order-adjust__muted {
  color: var(--hf-muted);
  font-size: 13px;
  font-weight: 400;
}
.order-adjust__strong {
  font-weight: 600;
  color: var(--hf-heading);
}
.order-adjust__error {
  font-size: 13px;
  font-weight: 500;
  color: var(--hf-danger);
}
/* Before → after on the page tone (board 07 `.panel-muted`). */
.order-adjust-preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 16px auto;
  align-items: center;
  gap: 4px 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background-color: var(--hf-page);
  font-size: 13px;
}
.order-adjust-preview__head {
  font-size: 12px;
  font-weight: 600;
  color: var(--hf-muted);
}
.order-adjust-preview__fig {
  min-width: 84px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.order-adjust-preview__arrow {
  display: inline-flex;
  color: var(--hf-muted);
}
.order-adjust__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 12px;
  width: 100%;
}
.order-adjust__same {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-right: auto;
  font-size: 12px;
  color: var(--hf-muted);
}
.order-adjust__actions {
  display: flex;
  gap: 8px;
}
@media (max-width: 639px) {
  .order-adjust__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
  }
}
</style>
