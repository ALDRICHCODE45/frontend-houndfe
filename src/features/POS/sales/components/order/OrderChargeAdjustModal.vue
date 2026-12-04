<script setup lang="ts">
/**
 * OrderChargeAdjustModal — «Ajustar cobro de envío» (ODD pos-sale-ux-redesign T4f, S9; design
 * 07-pedido-ajuste-envio.html frame 2). Opened from the «Cobro de envío al cliente» row of the
 * order summary (update:ShippingCharge). The five shortcuts are choice cards; the value of a
 * percentage / amount / charge is typed inside the chosen card. A live before → after shows the
 * store support, the customer charge and the order total. The reason is required. «Guardar
 * ajuste» stays disabled until a card is chosen and the charge would change («Este ajuste no
 * cambia el cobro»): the backend answers a no-op with `unchanged: true` and writes nothing.
 * «Volver al predeterminado» is the exception: with an adjustment in force it can always be saved,
 * even when the charge stays the same, because it clears the adjustment and its label.
 *
 * «Cobro de envío al cliente» is the shipping charge WITHOUT insurance, as in the summary row. The
 * insurance charged to the customer is its own «Seguro del envío» line and is part of the total.
 *
 * T4g (L11): «Monto a cobrar» is typed as that same shipping charge (insurance shown apart as
 * «+ $45.00 de seguro» and added), then sent as today's `chargeCents` = shipping + insurance.
 *
 * The preview follows owner option B (presets apply to the shipping cost only; insurance charged
 * to the customer stays on top); after saving, the summary shows the backend's value. The request
 * bodies are unchanged: `{ chargeCents, reason }` or `{ preset, value?, reason }`, sent once
 * (money path: never retried here).
 *
 * UModal (Reka dialog): Esc and ✕ close, focus is trapped and goes back to the row.
 */
import { computed, reactive, watch } from 'vue'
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

/** `MANUAL` is «Monto a cobrar» (shipping only; sent as `chargeCents` + insurance); the rest are the server presets (handoff 41 §4). */
type AdjustMode = ShippingChargePreset | 'MANUAL'

const REASONS = ['Cliente frecuente', 'Compensación por retraso', 'Error en la cotización'] as const

const form = reactive<{
  mode: AdjustMode | null
  /** «Monto a cobrar»: the shipping charge only (insurance excluded). */
  cents: number | null
  percent: string
  supportCents: number | null
  reason: string
  error: string | null
}>({ mode: null, cents: null, percent: '', supportCents: null, reason: '', error: null })

/** The whole selection charge (shipping + insurance charged to the customer), as the backend holds it. */
const beforeCents = computed(() => props.order.selection?.shippingChargeCents ?? 0)
/** «Cobro de envío al cliente»: the shipping part only. */
const shippingOnly = (charge: number) => Math.max(0, charge - props.insuranceCents)
const computedCents = computed(() => props.order.selection?.shippingChargeComputedCents ?? beforeCents.value)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    form.mode = null
    form.cents = shippingOnly(beforeCents.value)
    form.percent = ''
    form.supportCents = null
    form.reason = ''
    form.error = null
  },
  { immediate: true },
)

const items = computed<HfRadioCardItem[]>(() => [
  {
    value: 'FREE',
    label: 'Envío gratis',
    description: props.insuranceCents > 0 ? 'El cliente no paga el envío; solo el seguro.' : 'El cliente no paga el envío.',
  },
  { value: 'PERCENT', label: '% de apoyo', description: 'La tienda paga un porcentaje del envío.' },
  { value: 'AMOUNT', label: 'Monto de apoyo', description: 'La tienda paga un monto del envío.' },
  {
    value: 'MANUAL',
    label: 'Monto a cobrar',
    description: props.insuranceCents > 0 ? 'Escribe cuánto paga el cliente de envío; el seguro va aparte.' : 'Escribe cuánto paga el cliente.',
  },
  {
    value: 'DEFAULT',
    label: 'Volver al predeterminado',
    description: props.order.isChargeAdjusted
      ? `Regresa al cobro de la política (${formatCentsMXN(computedCents.value)}).`
      : 'No hay ajuste guardado.',
    disabled: !props.order.isChargeAdjusted,
  },
])

function chooseMode(value: string) {
  form.mode = value as AdjustMode
  form.error = null
}

const percentValue = computed<number | null>(() => {
  const text = form.percent.trim()
  return /^\d+$/.test(text) ? Number(text) : null
})

/** «Monto a cobrar» as the request's `chargeCents`: the typed shipping plus the insurance on top. */
const manualChargeCents = computed<number | null>(() =>
  form.cents != null && form.cents >= 0 ? form.cents + props.insuranceCents : null,
)

/** The customer charge the chosen card would give, or `null` while its value is missing / invalid. */
const afterCents = computed<number | null>(() => {
  const mode = form.mode
  if (!mode) return null
  if (mode === 'MANUAL') return manualChargeCents.value
  return presetChargePreview({
    preset: mode,
    value: mode === 'PERCENT' ? percentValue.value : mode === 'AMOUNT' ? form.supportCents : null,
    costCents: props.costCents,
    insuranceCents: props.insuranceCents,
    computedCents: computedCents.value,
  })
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
  const reason = form.reason.trim()
  if (reason.length < 3 || reason.length > 200) {
    form.error = 'El motivo lleva de 3 a 200 caracteres.'
    return
  }
  form.error = null
  if (await props.order.adjustCharge(result.target, reason)) emit('update:open', false)
}

const description = computed(() => {
  const head = `${props.serviceName} cuesta ${formatCentsMXN(props.costCents)} · hoy el cliente paga ${formatCentsMXN(shippingOnly(beforeCents.value))} de envío`
  return props.insuranceCents > 0 ? `${head} y ${formatCentsMXN(props.insuranceCents)} de seguro` : head
})

const fmt = (cents: number | null) => (cents == null ? '—' : formatCentsMXN(cents))
</script>

<template>
  <UModal
    :open="open"
    title="Ajustar cobro de envío"
    :description="description"
    :fullscreen="fullscreen"
    :dismissible="!order.chargePending"
    :close="order.chargePending ? false : { class: 'size-11 justify-center', 'aria-label': 'Cerrar' }"
    :ui="{ content: 'hf-theme hf-ui sm:max-w-xl', body: 'grid gap-4' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <form id="order-adjust-form" class="grid gap-4" data-testid="order-adjust-form" @submit.prevent="submit">
        <HfRadioCards
          :items="items"
          :model-value="form.mode"
          label="Tipo de ajuste"
          selected-label=""
          data-testid="order-adjust-presets"
          @update:model-value="chooseMode"
        >
          <template #selected="{ item }">
            <label v-if="item.value === 'PERCENT'" class="order-adjust__field" for="order-adjust-percent">
              Porcentaje del envío que paga la tienda
              <UInput
                id="order-adjust-percent"
                v-model="form.percent"
                data-testid="order-adjust-percent"
                inputmode="numeric"
                autocomplete="off"
                class="max-w-36"
              >
                <template #trailing><span class="order-adjust__muted">%</span></template>
              </UInput>
            </label>
            <label v-else-if="item.value === 'AMOUNT'" class="order-adjust__field" for="order-adjust-support">
              Monto de apoyo
              <HfMoneyInput id="order-adjust-support" v-model="form.supportCents" data-testid="order-adjust-support" :min-cents="0" />
            </label>
            <div v-else-if="item.value === 'MANUAL'" class="order-adjust__field">
              <label for="order-adjust-amount">
                {{ insuranceCents > 0 ? 'Cobro de envío al cliente (sin seguro)' : 'Cobro de envío al cliente' }}
              </label>
              <HfMoneyInput
                id="order-adjust-amount"
                v-model="form.cents"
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

          <span>Apoyo de la tienda</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.supportFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig">{{ fmt(preview.supportTo) }}</span>

          <span class="order-adjust__strong">Cobro de envío al cliente</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.chargeFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(preview.chargeTo) }}</span>

          <template v-if="insuranceCents > 0">
            <span data-testid="order-adjust-insurance">Seguro del envío</span>
            <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(insuranceCents) }}</span>
            <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
            <span class="order-adjust-preview__fig">{{ fmt(insuranceCents) }}</span>
          </template>

          <span class="order-adjust__strong">Total del pedido</span>
          <span class="order-adjust-preview__fig order-adjust__muted">{{ fmt(preview.totalFrom) }}</span>
          <span class="order-adjust-preview__arrow"><UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" /><span class="sr-only">a</span></span>
          <span class="order-adjust-preview__fig order-adjust__strong">{{ fmt(preview.totalTo) }}</span>

        </div>

        <div class="order-adjust__field">
          <label for="order-adjust-reason">Motivo <span class="order-adjust__muted">(obligatorio)</span></label>
          <div class="hf-toggle-chips" role="group" aria-label="Motivos frecuentes">
            <button
              v-for="reason in REASONS"
              :key="reason"
              type="button"
              class="hf-toggle-chip"
              :aria-pressed="form.reason.trim() === reason ? 'true' : 'false'"
              @click="form.reason = reason"
            >
              {{ reason }}
            </button>
          </div>
          <UTextarea
            id="order-adjust-reason"
            v-model="form.reason"
            data-testid="order-adjust-reason"
            :rows="2"
            :maxlength="200"
            placeholder="Escribe el motivo o elige uno"
          />
          <span class="order-adjust__muted">Queda en el historial del pedido.</span>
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
        <p v-else-if="hint" class="order-adjust__muted order-adjust__hint">{{ hint }}</p>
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
.order-adjust__field {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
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
.order-adjust-preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 16px auto;
  align-items: center;
  gap: 6px 10px;
  padding: 12px 14px;
  border-radius: var(--hf-radius-control);
  background-color: var(--hf-surface-muted);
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
.order-adjust__same,
.order-adjust__hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-right: auto;
  font-size: 13px;
}
.order-adjust__same {
  padding: 6px 10px;
  border-radius: var(--hf-radius-control);
  background-color: var(--hf-active-soft);
  color: var(--hf-ink);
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
