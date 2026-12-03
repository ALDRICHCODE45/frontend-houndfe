<script setup lang="ts">
/**
 * OrderSummaryPanel — the cart turned into the order summary (direction B):
 * customer, items (read-only), shipping cost, apoyo (credit), charge to the
 * customer, insurance (owner Q5: declared value, cost, charged or absorbed),
 * the manager charge adjustment (update:ShippingCharge, mandatory reason), the
 * order total and «Cobrar pedido».
 *
 * «Cobrar pedido» (backend slice 3, handoff 36 §1) emits `charge` when the
 * controller says the order can be charged (`canCharge`); SalesView opens the
 * shared payment sheet for merchandise + shipping. While something is pending
 * the list above the button is the only explanation of the disabled button.
 * A reopened order shows the server selection (`order.restored`) without a quote.
 *
 * Shipping support policy (handoff 41, design 04): when the option carries `support`, the apoyo
 * line names the winning rule («Apoyo · Por pieza») with a closed «Por qué» breakdown and the cap,
 * or says «Sin apoyo»; «Te faltan $X para envío gratis» shows while a free-shipping rule is unmet.
 * Without `support` (pre-policy quote) the block renders as before. The manager adjustment offers
 * four server-side presets plus the manual amount to charge; a preset is previewed here (owner
 * option B: only the shipping cost; insurance charged to the customer stays on top) and, once
 * saved, the charge shown is the backend's.
 */
import { computed, reactive, ref } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import ShippingSupportWhy from '@/features/shipping/pos-order/components/ShippingSupportWhy.vue'
import {
  DECLARED_VALUE_MAX_CENTS,
  DECLARED_VALUE_MIN_CENTS,
  isInsuranceAvailable,
  type PosOrderController,
} from '@/features/shipping/pos-order/composables/usePosOrder'
import type { ChargePresetTarget, ShippingChargePreset, ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import {
  chargePresetLabel,
  freeShippingUpsellText,
  PERCENT_MAX,
  PERCENT_MIN,
  presetChargePreview,
  supportRuleLabel,
} from '@/features/shipping/pos-order/utils/shippingSupport'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import '../../styles/sales-pos-order.css'

const props = defineProps<{
  order: PosOrderController
  draft: Sale
  canAdjustCharge: boolean
  /** Phone: the summary follows the workspace in one scroll. */
  compact?: boolean
}>()

const emit = defineEmits<{ charge: [] }>()

const customerName = computed(() => {
  const customer = props.draft.customer
  return customer ? [customer.firstName, customer.lastName ?? ''].join(' ').trim() : 'Sin cliente'
})

function lineTotal(item: SaleItem): number {
  return item.subtotalCents ?? item.unitPriceCents * item.quantity
}

const method = computed(() => props.order.method)
const option = computed(() => props.order.selectedOption)
const ownRoute = computed(() => (method.value === 'OWN_ROUTE' ? props.order.ownRoute : null))
const selection = computed(() => props.order.selection)

interface ShippingLines {
  title: string
  costCents: number
  creditCents: number
  customerChargeCents: number
  /** `null` for a pre-policy quote: the block renders as before. */
  support: ShippingSupport | null
}

/** Cost / credit / customer charge of what is chosen now (carrier option or own route). */
const shipping = computed<ShippingLines | null>(() => {
  if (method.value === 'CARRIER' && option.value) {
    return {
      title: `Envío · ${option.value.carrier} ${option.value.service}`,
      costCents: option.value.costCents,
      creditCents: option.value.creditCents,
      customerChargeCents: option.value.customerChargeCents,
      support: option.value.support ?? null,
    }
  }
  if (ownRoute.value) {
    return {
      title: 'Envío · Reparto propio',
      costCents: ownRoute.value.costCents,
      creditCents: ownRoute.value.creditCents,
      customerChargeCents: ownRoute.value.customerChargeCents,
      support: ownRoute.value.support ?? null,
    }
  }
  return null
})

const support = computed(() => shipping.value?.support ?? null)
const supportTitle = computed(() =>
  support.value?.winningRule ? `Apoyo · ${supportRuleLabel(support.value.winningRule)}` : 'Apoyo de envío',
)
const upsellText = computed(() => freeShippingUpsellText(support.value?.freeShippingRemainingCents))
const adjustedLabel = computed(() => {
  const adjustment = selection.value?.adjustment
  const preset = chargePresetLabel(adjustment?.preset, adjustment?.value)
  return preset ? `Cobro ajustado por gerente · ${preset}` : 'Cobro ajustado por gerente'
})

/** Skydropx rates cannot be insured in v1 (ODD L14): the switch is off and locked for them. */
const insuranceAvailable = computed(() => isInsuranceAvailable(option.value))
const insuranceOn = computed(() => props.order.insurance.enabled && insuranceAvailable.value)
const insuranceCost = computed(() => selection.value?.insurance?.costCents ?? option.value?.insuranceCostCents ?? null)
const insuranceCharged = computed(
  () => insuranceOn.value && props.order.insurance.chargeToCustomer && !!selection.value?.insurance?.enabled,
)
const insuranceCostText = computed(() => {
  if (insuranceCost.value != null) return formatCentsMXN(insuranceCost.value)
  if (props.order.declaredValueCents == null) return 'Se cotiza con el valor declarado'
  return 'Esta tarifa no tiene seguro'
})
const declaredError = ref<string | null>(null)

function onDeclared(cents: number | null) {
  declaredError.value = props.order.setDeclaredValue(cents)
}

const methodNote = computed(() => {
  switch (method.value) {
    case 'CARRIER':
      // Owner D2: enforced at label purchase (slice 4), not at the charge.
      return 'Puede quedar saldo, pero la guía se genera solo con el pedido pagado completo.'
    case 'OWN_ROUTE':
      return 'Reparto propio: puede quedar saldo para cobrar al entregar.'
    case 'STORE_PICKUP':
      return 'Recoger en tienda: el inventario se descuenta al crear el pedido y el saldo se paga al recoger.'
    default:
      return null
  }
})

// ── Manager adjustment ──────────────────────────────────────────────────────
// Presets (handoff 41 §4). `MANUAL` is the unchanged «monto a cobrar» (`chargeCents`).
type AdjustMode = ShippingChargePreset | 'MANUAL'

const ADJUST_MODES: ReadonlyArray<{ mode: AdjustMode; label: string; icon: string }> = [
  { mode: 'FREE', label: 'Envío gratis', icon: 'i-lucide-gift' },
  { mode: 'PERCENT', label: '% de apoyo', icon: 'i-lucide-percent' },
  { mode: 'AMOUNT', label: 'Monto de apoyo', icon: 'i-lucide-hand-coins' },
  { mode: 'DEFAULT', label: 'Volver al predeterminado', icon: 'i-lucide-rotate-ccw' },
  { mode: 'MANUAL', label: 'Monto a cobrar', icon: 'i-lucide-pencil' },
]

const adjusting = ref(false)
const adjust = reactive<{
  mode: AdjustMode
  cents: number | null
  percent: string
  supportCents: number | null
  reason: string
  error: string | null
}>({ mode: 'MANUAL', cents: null, percent: '', supportCents: null, reason: '', error: null })
const canOpenAdjust = computed(() => !!selection.value && (method.value === 'CARRIER' || method.value === 'OWN_ROUTE'))

function openAdjust() {
  adjust.mode = 'MANUAL'
  adjust.cents = selection.value?.shippingChargeCents ?? null
  adjust.percent = ''
  adjust.supportCents = null
  adjust.reason = ''
  adjust.error = null
  adjusting.value = true
}

function modeDisabled(mode: AdjustMode): boolean {
  // Nothing to undo until the charge was adjusted.
  return mode === 'DEFAULT' && !props.order.isChargeAdjusted
}

function chooseMode(mode: AdjustMode) {
  if (modeDisabled(mode)) return
  adjust.mode = mode
  adjust.error = null
}

const percentValue = computed<number | null>(() => {
  const text = adjust.percent.trim()
  return /^\d+$/.test(text) ? Number(text) : null
})

/** Insurance charged to the customer: kept on top of any preset (owner option B). */
const insuranceChargedCents = computed(() => {
  const insurance = selection.value?.insurance
  return method.value === 'CARRIER' && insurance?.enabled && insurance.chargeToCustomer ? insurance.costCents ?? 0 : 0
})

function presetValue(): number | null {
  if (adjust.mode === 'PERCENT') return percentValue.value
  if (adjust.mode === 'AMOUNT') return adjust.supportCents
  return null
}

/** Client-side preview of a preset; the backend's answer replaces it after saving. */
const preview = computed(() => {
  const lines = shipping.value
  const current = selection.value
  if (adjust.mode === 'MANUAL' || !lines || !current) return null
  const insurance = insuranceChargedCents.value
  const next = presetChargePreview({
    preset: adjust.mode,
    value: presetValue(),
    costCents: lines.costCents,
    insuranceCents: insurance,
    computedCents: current.shippingChargeComputedCents,
  })
  if (next === null) return null
  const supportOf = (charge: number) => Math.max(0, lines.costCents - Math.max(0, charge - insurance))
  return {
    supportFrom: supportOf(current.shippingChargeCents),
    supportTo: supportOf(next),
    chargeFrom: current.shippingChargeCents,
    chargeTo: next,
    insurance,
  }
})

/** The request target, or the Spanish reason it cannot be sent yet. */
function adjustTarget(): { target: number | ChargePresetTarget } | { error: string } {
  switch (adjust.mode) {
    case 'MANUAL':
      if (adjust.cents == null || adjust.cents < 0) return { error: 'Escribe el nuevo cobro (puede ser $0.00).' }
      return { target: adjust.cents }
    case 'PERCENT': {
      const value = percentValue.value
      if (value == null || value < PERCENT_MIN || value > PERCENT_MAX) return { error: 'Escribe un porcentaje de 1 a 100.' }
      return { target: { preset: 'PERCENT', value } }
    }
    case 'AMOUNT': {
      const value = adjust.supportCents
      if (value == null || value < 0) return { error: 'Escribe el monto de apoyo (puede ser $0.00).' }
      const cost = shipping.value?.costCents ?? 0
      if (value > cost) return { error: `El apoyo no puede pasar del costo del envío (${formatCentsMXN(cost)}). Usa «Envío gratis».` }
      return { target: { preset: 'AMOUNT', value } }
    }
    default:
      return { target: { preset: adjust.mode } }
  }
}

async function submitAdjust() {
  const reason = adjust.reason.trim()
  const result = adjustTarget()
  if ('error' in result) {
    adjust.error = result.error
    return
  }
  if (reason.length < 3 || reason.length > 200) {
    adjust.error = 'El motivo lleva de 3 a 200 caracteres.'
    return
  }
  adjust.error = null
  if (await props.order.adjustCharge(result.target, reason)) adjusting.value = false
}
</script>

<template>
  <aside
    class="sales-pos-order sales-pos-order-summary"
    :class="{ 'sales-pos-order-summary--compact': compact }"
    aria-labelledby="order-summary-title"
    data-testid="order-summary"
  >
    <header class="sales-pos-order__header">
      <h2 id="order-summary-title" class="sales-pos-order__title">Resumen</h2>
      <UBadge color="primary" variant="soft" size="sm" label="Pedido" />
    </header>

    <!-- The only scrolling region: header and footer keep their height, the footer
         is capped so it never covers or squeezes out the insurance block. -->
    <div class="sales-pos-order__body sales-pos-order-summary__body">
      <div class="sales-pos-order-summary__block">
        <p class="sales-pos-order__strong">{{ customerName }}</p>
      </div>

      <div class="sales-pos-order-summary__block">
        <p class="sales-pos-order-summary__block-title">
          Artículos <span class="sales-pos-order__muted">{{ draft.items.length }}</span>
        </p>
        <div class="sales-pos-order-summary__items">
          <div v-for="item in draft.items" :key="item.id" class="sales-pos-order-summary__item">
            <span>
              {{ item.productName }}{{ item.variantName ? ` · ${item.variantName}` : '' }}{{ item.quantity > 1 ? ` × ${item.quantity}` : '' }}
            </span>
            <span class="sales-pos-order__fig">{{ formatCentsMXN(lineTotal(item)) }}</span>
          </div>
        </div>
      </div>

      <div
        v-if="method === 'CARRIER' || method === 'OWN_ROUTE'"
        class="sales-pos-order-summary__block"
        data-testid="order-charges"
      >
        <template v-if="shipping">
          <p class="sales-pos-order-summary__block-title">{{ shipping.title }}</p>
          <div class="sales-pos-order-sum">
            <div class="sales-pos-order-sum__row" data-kind="sub">
              <span>Costo del envío</span><span>{{ formatCentsMXN(shipping.costCents) }}</span>
            </div>
            <div
              v-if="support && !support.winningRule"
              class="sales-pos-order-sum__row"
              data-kind="sub"
              data-testid="support-none"
            >
              <span>Apoyo</span><span class="sales-pos-order__muted">Sin apoyo</span>
            </div>
            <div v-else-if="shipping.creditCents > 0" class="sales-pos-order-sum__row" data-kind="credit">
              <span>{{ supportTitle }}</span><span>−{{ formatCentsMXN(shipping.creditCents) }}</span>
            </div>
          </div>
          <ShippingSupportWhy v-if="support" :support="support" />
          <div class="sales-pos-order-sum">
            <div class="sales-pos-order-sum__row" data-kind="strong">
              <span>Cobro al cliente</span><span>{{ formatCentsMXN(shipping.customerChargeCents) }}</span>
            </div>
            <div v-if="insuranceCharged && insuranceCost != null" class="sales-pos-order-sum__row" data-kind="sub">
              <span>Seguro cobrado al cliente</span><span>{{ formatCentsMXN(insuranceCost) }}</span>
            </div>
            <div
              v-if="order.isChargeAdjusted && selection"
              class="sales-pos-order-sum__row"
              data-kind="strong"
              data-testid="order-adjusted"
            >
              <span>{{ adjustedLabel }}</span><span>{{ formatCentsMXN(selection.shippingChargeCents) }}</span>
            </div>
          </div>
          <span v-if="upsellText" class="order-summary-upsell" role="status" data-testid="support-upsell">{{ upsellText }}</span>
        </template>
        <p v-else class="sales-pos-order__muted">
          {{ method === 'CARRIER' ? 'Elige una tarifa para ver el cobro del envío.' : 'Calculando el cargo del reparto…' }}
        </p>

        <!-- Manager adjustment (update:ShippingCharge) -->
        <template v-if="canAdjustCharge">
          <UButton
            v-if="!adjusting"
            data-testid="order-adjust-open"
            class="justify-self-start"
            color="primary"
            variant="link"
            size="sm"
            icon="i-lucide-pencil"
            label="Ajustar cobro"
            :disabled="!canOpenAdjust || order.chargePending"
            @click="openAdjust"
          />
          <form v-else class="sales-pos-order__form" data-testid="order-adjust-form" @submit.prevent="submitAdjust">
            <p class="sales-pos-order__section-title">Ajustar cobro de envío</p>
            <div class="order-adjust-presets" role="group" aria-label="Atajo de ajuste" data-testid="order-adjust-presets">
              <button
                v-for="entry in ADJUST_MODES"
                :key="entry.mode"
                type="button"
                class="order-adjust-preset"
                :class="{ 'order-adjust-preset--compact': compact }"
                :data-testid="`order-adjust-preset-${entry.mode}`"
                :aria-pressed="adjust.mode === entry.mode ? 'true' : 'false'"
                :disabled="modeDisabled(entry.mode)"
                @click="chooseMode(entry.mode)"
              >
                <UIcon :name="entry.icon" class="size-4 shrink-0" aria-hidden="true" />
                <span>{{ entry.label }}</span>
              </button>
            </div>
            <p v-if="!order.isChargeAdjusted" class="sales-pos-order__muted text-xs">
              «Volver al predeterminado» se activa cuando ya hay un ajuste.
            </p>
            <div class="sales-pos-order-sum__row" data-kind="sub">
              <span>Cobro calculado</span>
              <span>{{ formatCentsMXN(selection?.shippingChargeComputedCents ?? 0) }}</span>
            </div>
            <label v-if="adjust.mode === 'MANUAL'" class="sales-pos-order__field" for="order-adjust-amount">
              Nuevo cobro al cliente
              <HfMoneyInput
                id="order-adjust-amount"
                v-model="adjust.cents"
                data-testid="order-adjust-amount"
                :min-cents="0"
              />
            </label>
            <label v-else-if="adjust.mode === 'PERCENT'" class="sales-pos-order__field" for="order-adjust-percent">
              Porcentaje del envío que paga la tienda
              <UInput
                id="order-adjust-percent"
                v-model="adjust.percent"
                data-testid="order-adjust-percent"
                inputmode="numeric"
                autocomplete="off"
                class="max-w-36"
              >
                <template #trailing><span class="sales-pos-order__muted">%</span></template>
              </UInput>
            </label>
            <label v-else-if="adjust.mode === 'AMOUNT'" class="sales-pos-order__field" for="order-adjust-support">
              Monto de apoyo
              <HfMoneyInput
                id="order-adjust-support"
                v-model="adjust.supportCents"
                data-testid="order-adjust-support"
                :min-cents="0"
              />
            </label>
            <div v-if="preview" class="order-adjust-preview" aria-live="polite" data-testid="order-adjust-preview">
              <span>Apoyo</span>
              <span class="order-adjust-preview__fig">{{ formatCentsMXN(preview.supportFrom) }} → {{ formatCentsMXN(preview.supportTo) }}</span>
              <span class="sales-pos-order__strong">Cobro al cliente</span>
              <span class="order-adjust-preview__fig sales-pos-order__strong">
                {{ formatCentsMXN(preview.chargeFrom) }} → {{ formatCentsMXN(preview.chargeTo) }}
              </span>
              <span v-if="preview.insurance > 0" class="order-adjust-preview__note">
                Seguro {{ formatCentsMXN(preview.insurance) }} a cargo del cliente
              </span>
            </div>
            <label class="sales-pos-order__field" for="order-adjust-reason">
              Motivo (obligatorio)
              <UTextarea
                id="order-adjust-reason"
                v-model="adjust.reason"
                data-testid="order-adjust-reason"
                :rows="2"
                :maxlength="200"
              />
            </label>
            <p v-if="adjust.error" class="sales-pos-order__error" role="alert">{{ adjust.error }}</p>
            <p class="sales-pos-order__muted">Queda en el historial del pedido.</p>
            <div class="sales-pos-order__actions">
              <UButton color="neutral" variant="ghost" label="Cancelar" @click="adjusting = false" />
              <UButton
                type="submit"
                data-testid="order-adjust-submit"
                label="Aplicar ajuste"
                :loading="order.chargePending"
                @click.prevent="submitAdjust"
              />
            </div>
          </form>
        </template>
        <p v-else class="sales-pos-order__lock" data-testid="order-adjust-locked">
          <UIcon name="i-lucide-lock" aria-hidden="true" />
          Ajustar cobro · solo gerente. Necesitas el permiso de ajustar cobro de envío.
        </p>
        <p v-if="order.chargeError" class="sales-pos-order__error" role="alert" data-testid="order-charge-error">
          {{ order.chargeError }}
        </p>
      </div>

      <!-- Insurance (paquetería) -->
      <div
        v-if="method === 'CARRIER' && (order.quote || order.restored)"
        class="sales-pos-order-summary__block"
        data-testid="order-insurance"
      >
        <HfSwitchRow
          :model-value="insuranceOn"
          label="Asegurar el envío"
          :description="order.declaredValueCents != null ? `Valor declarado ${formatCentsMXN(order.declaredValueCents)}` : 'Con el valor de la mercancía'"
          :saving="order.selectionPending"
          :disabled="!insuranceAvailable"
          disabled-reason="Seguro no disponible con esta paquetería"
          test-id="order-insurance-switch"
          @update:model-value="order.setInsuranceEnabled($event)"
        />
        <template v-if="insuranceOn">
          <label class="sales-pos-order__field" for="order-declared-value">
            Valor declarado
            <HfMoneyInput
              id="order-declared-value"
              :model-value="order.declaredValueCents"
              data-testid="order-declared-value"
              :min-cents="DECLARED_VALUE_MIN_CENTS"
              :max-cents="DECLARED_VALUE_MAX_CENTS"
              :error="declaredError"
              @update:model-value="onDeclared"
            />
          </label>
          <div class="sales-pos-order-sum__row" data-kind="sub">
            <span>Costo del seguro</span><span>{{ insuranceCostText }}</span>
          </div>
          <HfSwitchRow
            :model-value="order.insurance.chargeToCustomer"
            label="Cobrar seguro al cliente"
            description="Si no, lo absorbe la tienda."
            on-label="Sí"
            off-label="No"
            test-id="order-insurance-charge-switch"
            @update:model-value="order.setInsuranceChargeToCustomer($event)"
          />
        </template>
        <p v-if="order.insuranceError" class="sales-pos-order__error" role="alert">{{ order.insuranceError }}</p>
      </div>
    </div>

    <footer class="sales-pos-order-summary__foot">
      <div class="sales-pos-order-sum">
        <div class="sales-pos-order-sum__row" data-kind="sub">
          <span>Productos</span><span>{{ formatCentsMXN(order.merchandiseCents) }}</span>
        </div>
        <div v-if="method === 'CARRIER' || method === 'OWN_ROUTE'" class="sales-pos-order-sum__row" data-kind="sub">
          <span>Envío</span><span>{{ formatCentsMXN(order.shippingChargeCents) }}</span>
        </div>
      </div>
      <p class="sales-pos-order-summary__total" data-testid="order-total">
        <span>Total del pedido</span><span>{{ formatCentsMXN(order.totalCents) }}</span>
      </p>
      <p v-if="methodNote" class="sales-pos-order__muted">{{ methodNote }}</p>
      <ul v-if="order.pending.length" class="sales-pos-order-pending" data-testid="order-pending" aria-label="Pendientes">
        <li v-for="item in order.pending" :key="item">
          <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{{ item }}</span>
        </li>
      </ul>
      <p
        v-if="order.chargeNotice"
        class="sales-pos-order__notice"
        data-tone="warning"
        role="alert"
        data-testid="order-charge-notice"
      >
        <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
        <span>{{ order.chargeNotice }}</span>
      </p>
      <UButton
        data-testid="order-charge"
        block
        size="lg"
        :label="`Cobrar pedido · ${formatCentsMXN(order.totalCents)}`"
        :disabled="!order.canCharge"
        @click="emit('charge')"
      />
    </footer>
  </aside>
</template>

<style scoped>
.order-summary-upsell {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--hf-active) 30%, var(--hf-active-soft));
  background-color: var(--hf-active-soft);
  color: var(--hf-active);
  font-size: 13px;
  font-weight: 600;
}
.order-adjust-presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.order-adjust-preset {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background-color: var(--hf-surface);
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-ink);
  text-align: left;
  cursor: pointer;
}
.order-adjust-preset--compact { min-height: 44px; }
.order-adjust-preset:last-child { grid-column: 1 / -1; }
.order-adjust-preset:hover:not(:disabled) { border-color: var(--hf-field-border); }
.order-adjust-preset:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
.order-adjust-preset[aria-pressed='true'] { background-color: var(--hf-active-soft); border-color: var(--hf-active); color: var(--hf-active); }
.order-adjust-preset:disabled { background-color: var(--hf-page); color: var(--hf-muted); cursor: not-allowed; }
.order-adjust-preview {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background-color: var(--hf-page);
  font-size: 13px;
}
.order-adjust-preview__fig { text-align: right; font-variant-numeric: tabular-nums; }
.order-adjust-preview__note { grid-column: 1 / -1; font-size: 12px; color: var(--hf-muted); }
</style>
