<script setup lang="ts">
/**
 * OrderSummaryPanel — the cart turned into the order summary (direction B): customer, items
 * (read-only, collapsed), products and the order discount, shipping cost, apoyo (credit), the
 * charge to the customer, insurance (owner Q5: declared value, cost, charged or absorbed), the
 * order total and «Cobrar pedido».
 *
 * «Cobrar pedido» (backend slice 3, handoff 36 §1) emits `charge` when the controller says the
 * order can be charged (`canCharge`); SalesView opens the shared payment sheet for merchandise +
 * shipping. While something is pending the list above the button is the only explanation of the
 * disabled button. A reopened order shows the server selection (`order.restored`) without a quote.
 *
 * Shipping support policy (handoff 41, design 04): the apoyo line names the winning rule with a
 * closed «Por qué» breakdown and the cap, or says «Sin apoyo»; «Te faltan $X para envío gratis»
 * shows while a free-shipping rule is unmet. Without `support` (pre-policy quote) the block renders
 * as before.
 *
 * ODD pos-sale-ux-redesign T4f (S9, S10; design 07 + 08; audit #3, #4, #9):
 * - The «Cobro de envío al cliente» row IS the control (pencil, tooltip, name «Ajustar cobro de
 *   envío», update:ShippingCharge). It opens OrderChargeAdjustModal; no inline form, no text button.
 * - One state for every line: the charge shown is the selection's (minus the insurance charged to
 *   the customer), the apoyo of an adjusted order is «Ajuste de gerente» (cost − charge) and the
 *   free-shipping notice hides when the charge is adjusted or already $0.00. The notice wraps.
 * - «Cobro ajustado por gerente · …» comes from `order.isChargeAdjusted`, which keeps a saved
 *   adjustment through a backend no-op (`unchanged: true`).
 * - Lines are line totals after line promotions; «Productos» is the merchandise after the order
 *   discount (appliedOrderPromotion / global discount). The difference is named «Descuentos».
 *   S12 (handoff 43 §1): the «{discountTitle} · N %» row is `appliedOrderPromotion.discountAmountCents`;
 *   what is left (a manual sale discount, `unattributedDiscountCents`) is «Otros descuentos».
 * - «Cobro de envío al cliente» is the shipping charge WITHOUT insurance, here and in the modal; the
 *   insurance charged to the customer is its own «Seguro del envío» line (part of the total).
 * - The selection is the one on screen only for the same quote (`quoteId`), method and option.
 * - `compact` (phone): only a bottom bar (total + «Cobrar pedido») is in the page flow, so the
 *   delivery options are never covered; the full summary opens as a bottom sheet.
 */
import { computed, ref, useId } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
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
import type { ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { chargePresetLabel, freeShippingUpsellText, supportRuleLabel } from '@/features/shipping/pos-order/utils/shippingSupport'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import OrderChargeAdjustModal from './OrderChargeAdjustModal.vue'
import '../../styles/sales-pos-order.css'

const props = defineProps<{
  order: PosOrderController
  draft: Sale
  canAdjustCharge: boolean
  /** Phone: a bottom bar in the page flow, the summary in a sheet. */
  compact?: boolean
}>()

const emit = defineEmits<{ charge: [] }>()

const [DefineSummary, ReuseSummary] = createReusableTemplate()

const customerName = computed(() => {
  const customer = props.draft.customer
  return customer ? [customer.firstName, customer.lastName ?? ''].join(' ').trim() : 'Sin cliente'
})

function lineTotal(item: SaleItem): number {
  return item.subtotalCents ?? item.unitPriceCents * item.quantity
}

const units = computed(() => props.draft.items.reduce((sum, item) => sum + item.quantity, 0))
const itemsText = computed(() => {
  const n = props.draft.items.length
  return `${n} ${n === 1 ? 'producto' : 'productos'} · ${units.value} ${units.value === 1 ? 'unidad' : 'unidades'}`
})
const itemsOpen = ref(false)
const itemsId = useId()

// ── Products and the order discount (audit #4) ──────────────────────────────
const linesCents = computed(() => props.draft.items.reduce((sum, item) => sum + lineTotal(item), 0))
/** Order-level discount: line totals already carry line promotions; «Productos» does not. */
const discountCents = computed(() => Math.max(0, linesCents.value - props.order.merchandiseCents))
const productsCents = computed(() => (discountCents.value > 0 ? linesCents.value : props.order.merchandiseCents))
const discountLabel = computed(() => {
  const promo = props.draft.appliedOrderPromotion
  if (!promo) return 'Descuento de la venta'
  return promo.discountType === 'percentage' ? `${promo.discountTitle} · ${promo.discountValue} %` : promo.discountTitle
})
/** The order promotion's own amount (handoff 43 §1), never more than the order discount shown. */
const promoDiscountCents = computed(() => {
  const promo = props.draft.appliedOrderPromotion
  return promo ? Math.min(discountCents.value, Math.max(0, promo.discountAmountCents)) : discountCents.value
})
/** «Otros descuentos»: a manual sale discount or `unattributedDiscountCents` next to the promotion. */
const otherDiscountCents = computed(() => (props.draft.appliedOrderPromotion ? discountCents.value - promoDiscountCents.value : 0))

// ── Shipping ────────────────────────────────────────────────────────────────
const method = computed(() => props.order.method)
const isDelivery = computed(() => method.value === 'CARRIER' || method.value === 'OWN_ROUTE')
const option = computed(() => props.order.selectedOption)
const ownRoute = computed(() => (method.value === 'OWN_ROUTE' ? props.order.ownRoute : null))
const selection = computed(() => props.order.selection)

interface ShippingLines {
  title: string
  serviceName: string
  costCents: number
  creditCents: number
  /** The policy charge of the option (insurance excluded). */
  customerChargeCents: number
  /** `null` for a pre-policy quote: the block renders as before. */
  support: ShippingSupport | null
}

/** Cost / credit / customer charge of what is chosen now (carrier option or own route). */
const shipping = computed<ShippingLines | null>(() => {
  if (method.value === 'CARRIER' && option.value) {
    const serviceName = `${option.value.carrier} ${option.value.service}`
    return {
      title: `Envío · ${serviceName}`,
      serviceName,
      costCents: option.value.costCents,
      creditCents: option.value.creditCents,
      customerChargeCents: option.value.customerChargeCents,
      support: option.value.support ?? null,
    }
  }
  if (ownRoute.value) {
    return {
      title: 'Envío · Reparto propio',
      serviceName: 'Reparto propio',
      costCents: ownRoute.value.costCents,
      creditCents: ownRoute.value.creditCents,
      customerChargeCents: ownRoute.value.customerChargeCents,
      support: ownRoute.value.support ?? null,
    }
  }
  return null
})

/** The selection belongs to what is on screen (not a rate the cashier just tapped). */
const selectionMatches = computed(() => {
  const current = selection.value
  if (!current || !shipping.value) return false
  // Like the controller's `hasCurrentSelection`: a reopened order has no quote yet; otherwise the
  // selection must belong to the quote on screen.
  if (!props.order.restored && current.quoteId !== props.order.quote?.quoteId) return false
  if (method.value === 'OWN_ROUTE') return current.deliveryMethod === 'OWN_ROUTE'
  return current.deliveryMethod === 'CARRIER' && current.selectedOptionId === option.value?.optionId
})

/** Insurance charged to the customer, part of the selection charge (owner option B). */
const insuranceChargedCents = computed(() => {
  const insurance = selection.value?.insurance
  if (method.value !== 'CARRIER' || !insurance?.enabled || !insurance.chargeToCustomer) return 0
  return insurance.costCents ?? option.value?.insuranceCostCents ?? 0
})

/** The shipping charge to the customer, insurance excluded: the selection's when it is current. */
const chargeCents = computed(() => {
  const lines = shipping.value
  if (!lines) return 0
  if (!selectionMatches.value) return lines.customerChargeCents
  return Math.max(0, selection.value!.shippingChargeCents - insuranceChargedCents.value)
})
const adjusted = computed(() => props.order.isChargeAdjusted && selectionMatches.value)
const adjustedSupportCents = computed(() => Math.max(0, (shipping.value?.costCents ?? 0) - chargeCents.value))
const adjustmentReason = computed(() => selection.value?.adjustment?.reason?.trim() || null)

const support = computed(() => shipping.value?.support ?? null)
const supportTitle = computed(() =>
  support.value?.winningRule ? `Apoyo · ${supportRuleLabel(support.value.winningRule)}` : 'Apoyo de envío',
)
/** Owner Q8 upsell, never next to a charge a manager fixed or one that is already $0.00. */
const upsellText = computed(() =>
  adjusted.value || chargeCents.value === 0 ? null : freeShippingUpsellText(support.value?.freeShippingRemainingCents),
)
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

// ── Manager adjustment (update:ShippingCharge) ──────────────────────────────
const adjustOpen = ref(false)
const canOpenAdjust = computed(() => !!selection.value && selectionMatches.value && isDelivery.value)
const chargeRowDescId = useId()

function openAdjust() {
  if (!canOpenAdjust.value || props.order.chargePending) return
  adjustOpen.value = true
}

// ── Phone sheet ─────────────────────────────────────────────────────────────
const sheetOpen = ref(false)

function charge() {
  sheetOpen.value = false
  emit('charge')
}
</script>

<template>
  <DefineSummary>
    <aside
      class="sales-pos-order sales-pos-order-summary"
      :class="{ 'sales-pos-order-summary--compact': compact }"
      aria-labelledby="order-summary-title"
      data-testid="order-summary"
    >
      <header class="sales-pos-order__header">
        <div class="min-w-0 flex-1">
          <h2 id="order-summary-title" class="sales-pos-order__title">Resumen del pedido</h2>
          <p class="sales-pos-order__subtitle">{{ customerName }}</p>
        </div>
        <UBadge color="primary" variant="soft" size="sm" label="Pedido" />
        <UButton
          v-if="compact"
          color="neutral"
          variant="ghost"
          icon="i-lucide-chevron-down"
          aria-label="Ocultar resumen"
          class="size-11 justify-center"
          @click="sheetOpen = false"
        />
      </header>

      <!-- The only scrolling region: header and footer keep their height. -->
      <div class="sales-pos-order__body sales-pos-order-summary__body">
        <div class="sales-pos-order-summary__block" data-testid="order-products-block">
          <button
            type="button"
            class="order-summary-disclose"
            :aria-expanded="itemsOpen ? 'true' : 'false'"
            :aria-controls="itemsId"
            data-testid="order-items-toggle"
            @click="itemsOpen = !itemsOpen"
          >
            <UIcon
              name="i-lucide-chevron-right"
              class="size-4 shrink-0 transition-transform motion-reduce:transition-none"
              :class="{ 'rotate-90': itemsOpen }"
              aria-hidden="true"
            />
            <span>{{ itemsText }}</span>
          </button>
          <div v-show="itemsOpen" :id="itemsId" class="sales-pos-order-summary__items">
            <div v-for="item in draft.items" :key="item.id" class="sales-pos-order-summary__item">
              <span>
                {{ item.productName }}{{ item.variantName ? ` · ${item.variantName}` : '' }}{{ item.quantity > 1 ? ` × ${item.quantity}` : '' }}
              </span>
              <span class="sales-pos-order__fig">{{ formatCentsMXN(lineTotal(item)) }}</span>
            </div>
          </div>
          <div class="sales-pos-order-sum">
            <div class="sales-pos-order-sum__row" data-testid="order-products">
              <span>Productos</span><span>{{ formatCentsMXN(productsCents) }}</span>
            </div>
            <div v-if="discountCents > 0" class="sales-pos-order-sum__row" data-kind="credit" data-testid="order-discount">
              <span class="order-summary-label">Descuentos<small>{{ discountLabel }}</small></span>
              <span>−{{ formatCentsMXN(promoDiscountCents) }}</span>
            </div>
            <div v-if="otherDiscountCents > 0" class="sales-pos-order-sum__row" data-kind="credit" data-testid="order-discount-other">
              <span>Otros descuentos</span>
              <span>−{{ formatCentsMXN(otherDiscountCents) }}</span>
            </div>
          </div>
        </div>

        <div v-if="isDelivery" class="sales-pos-order-summary__block" data-testid="order-charges">
          <template v-if="shipping">
            <p class="sales-pos-order-summary__block-title">{{ shipping.title }}</p>
            <div class="sales-pos-order-sum">
              <div class="sales-pos-order-sum__row" data-kind="sub">
                <span>Costo del envío</span><span>{{ formatCentsMXN(shipping.costCents) }}</span>
              </div>
              <div
                v-if="adjusted"
                class="sales-pos-order-sum__row"
                :data-kind="adjustedSupportCents > 0 ? 'credit' : 'sub'"
                data-testid="order-support-line"
              >
                <span class="order-summary-label">
                  Apoyo de envío · Ajuste de gerente
                  <small>{{ adjustmentReason ? `Reemplaza la política · ${adjustmentReason}` : 'Reemplaza la política en este pedido' }}</small>
                </span>
                <span>{{ adjustedSupportCents > 0 ? `−${formatCentsMXN(adjustedSupportCents)}` : formatCentsMXN(0) }}</span>
              </div>
              <div
                v-else-if="support && !support.winningRule"
                class="sales-pos-order-sum__row"
                data-kind="sub"
                data-testid="support-none"
              >
                <span>Apoyo</span><span class="sales-pos-order__muted">Sin apoyo</span>
              </div>
              <div
                v-else-if="shipping.creditCents > 0"
                class="sales-pos-order-sum__row"
                data-kind="credit"
                data-testid="order-support-line"
              >
                <span>{{ supportTitle }}</span><span>−{{ formatCentsMXN(shipping.creditCents) }}</span>
              </div>
            </div>
            <ShippingSupportWhy v-if="support && !adjusted" :support="support" />

            <!-- «Cobro de envío al cliente»: the row is the control (design 07 pin 1). -->
            <UTooltip v-if="canAdjustCharge" text="Ajustar cobro de envío">
              <button
                type="button"
                class="order-charge-row order-charge-row--control"
                :class="{ 'order-charge-row--adjusted': adjusted }"
                aria-label="Ajustar cobro de envío"
                :aria-describedby="chargeRowDescId"
                data-testid="order-adjust-open"
                :disabled="!canOpenAdjust || order.chargePending"
                @click="openAdjust"
              >
                <span :id="chargeRowDescId" class="order-charge-row__text">
                  <span class="order-charge-row__label">Cobro de envío al cliente</span>
                  <span v-if="adjusted" class="order-charge-row__badge" data-testid="order-adjusted">{{ adjustedLabel }}</span>
                  <span v-else class="order-charge-row__hint">Toca para ajustar</span>
                  <span class="order-charge-row__amount">{{ formatCentsMXN(chargeCents) }}</span>
                </span>
                <span class="order-charge-row__pen" aria-hidden="true">
                  <UIcon name="i-lucide-pencil" class="size-4" />
                </span>
              </button>
            </UTooltip>
            <div v-else class="order-charge-row" data-testid="order-charge-row">
              <span class="order-charge-row__text">
                <span class="order-charge-row__label">Cobro de envío al cliente</span>
                <span v-if="adjusted" class="order-charge-row__badge" data-testid="order-adjusted">{{ adjustedLabel }}</span>
                <span v-else class="order-charge-row__hint" data-testid="order-adjust-locked">
                  <UIcon name="i-lucide-lock" class="size-3.5 shrink-0" aria-hidden="true" />
                  Solo un gerente puede ajustarlo.
                </span>
                <span class="order-charge-row__amount">{{ formatCentsMXN(chargeCents) }}</span>
              </span>
            </div>

            <div
              v-if="insuranceCharged && insuranceCost != null"
              class="sales-pos-order-sum__row"
              data-kind="sub"
              data-testid="order-insurance-line"
            >
              <span>Seguro del envío</span><span>{{ formatCentsMXN(insuranceCost) }}</span>
            </div>
            <p v-if="upsellText" class="order-summary-upsell" role="status" data-testid="support-upsell">
              <UIcon name="i-lucide-gift" class="order-summary-upsell__icon" aria-hidden="true" />
              <span>{{ upsellText }}</span>
            </p>
            <p
              v-if="order.chargeUnchangedNotice"
              class="sales-pos-order__notice"
              data-tone="info"
              role="status"
              data-testid="order-charge-unchanged"
            >
              <UIcon name="i-lucide-info" class="sales-pos-order__notice-icon" aria-hidden="true" />
              <span>{{ order.chargeUnchangedNotice }}</span>
            </p>
          </template>
          <p v-else class="sales-pos-order__muted">
            {{ method === 'CARRIER' ? 'Elige una tarifa para ver el cobro del envío.' : 'Calculando el cargo del reparto…' }}
          </p>
          <p v-if="order.chargeError && !adjustOpen" class="sales-pos-order__error" role="alert" data-testid="order-charge-error">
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

        <p v-if="methodNote" class="order-summary-note">{{ methodNote }}</p>
      </div>

      <footer class="sales-pos-order-summary__foot">
        <p class="sales-pos-order-summary__total" role="status" data-testid="order-total">
          <span>Total del pedido</span><span>{{ formatCentsMXN(order.totalCents) }}</span>
        </p>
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
          icon="i-lucide-wallet"
          :label="`Cobrar pedido · ${formatCentsMXN(order.totalCents)}`"
          :disabled="!order.canCharge"
          @click="charge"
        />
      </footer>
    </aside>
  </DefineSummary>

  <div v-if="compact" class="order-summary-compact" data-testid="order-summary-compact">
    <!-- Keeps the last delivery option above the fixed bar. -->
    <div class="order-summary-compact__spacer" aria-hidden="true" />
    <div class="order-summary-bar hf-theme hf-ui" data-testid="order-summary-bar">
      <p v-if="order.pending.length" class="order-summary-bar__pending">
        <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ order.pending[0] }}</span>
      </p>
      <div class="order-summary-bar__row">
        <button
          type="button"
          class="order-summary-bar__toggle"
          data-testid="order-summary-toggle"
          aria-haspopup="dialog"
          :aria-expanded="sheetOpen ? 'true' : 'false'"
          :aria-label="`Ver resumen del pedido. Total ${formatCentsMXN(order.totalCents)}`"
          @click="sheetOpen = true"
        >
          <span class="order-summary-bar__total">
            <span class="order-summary-bar__caption">Total</span>
            <span class="order-summary-bar__amount">{{ formatCentsMXN(order.totalCents) }}</span>
          </span>
          <UIcon name="i-lucide-chevron-up" class="size-5 shrink-0" aria-hidden="true" />
        </button>
        <UButton
          data-testid="order-charge"
          size="lg"
          icon="i-lucide-wallet"
          label="Cobrar pedido"
          class="min-h-12 justify-center"
          :disabled="!order.canCharge"
          @click="charge"
        />
      </div>
    </div>
    <USlideover
      v-model:open="sheetOpen"
      side="bottom"
      title="Resumen del pedido"
      :ui="{ content: 'hf-theme hf-ui max-h-[88dvh] rounded-t-2xl overflow-hidden flex flex-col' }"
    >
      <template #content>
        <ReuseSummary />
      </template>
    </USlideover>
  </div>
  <ReuseSummary v-else />

  <OrderChargeAdjustModal
    v-if="canAdjustCharge && shipping"
    v-model:open="adjustOpen"
    :order="order"
    :service-name="shipping.serviceName"
    :cost-cents="shipping.costCents"
    :insurance-cents="insuranceChargedCents"
    :fullscreen="compact"
  />
</template>

<style scoped>
.order-summary-disclose {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-self: start;
  min-height: 32px;
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-ink);
  border-radius: var(--hf-radius-control);
}
.order-summary-disclose:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.order-summary-label {
  display: grid;
  gap: 1px;
}
.order-summary-label > small {
  font-size: 12px;
  font-weight: 400;
  color: var(--hf-muted);
}

/* The charge row: a full bordered control with a pencil on an active background (design 07). */
.order-charge-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  padding: 10px 12px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background-color: var(--hf-surface);
  text-align: left;
}
.order-charge-row--control {
  border-color: var(--hf-border);
  cursor: pointer;
}
.order-charge-row--control:hover:not(:disabled) {
  border-color: var(--hf-active);
}
.order-charge-row--control:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.order-charge-row--control:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.order-charge-row--adjusted {
  border-color: var(--hf-active);
}
.order-charge-row__text {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 12px;
  row-gap: 2px;
  align-items: baseline;
}
.order-charge-row__label {
  font-size: 14px;
  font-weight: 600;
  color: var(--hf-heading);
}
.order-charge-row__amount {
  grid-column: 2;
  grid-row: 1;
  font-size: 18px;
  font-weight: 600;
  color: var(--hf-heading);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.order-charge-row__hint,
.order-charge-row__badge {
  grid-column: 1 / -1;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--hf-muted);
}
.order-charge-row__badge {
  justify-self: start;
  padding: 2px 8px;
  border-radius: 6px;
  background-color: var(--hf-active-soft);
  color: var(--hf-active);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.order-charge-row__pen {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background-color: var(--hf-active-soft);
  color: var(--hf-active);
}

/* Free-shipping notice: a wrapping note, never a fixed-width chip (S9: «no se corta»). */
.order-summary-upsell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 8px 12px;
  border-radius: var(--hf-radius-control);
  border: 1px solid color-mix(in srgb, var(--hf-active) 30%, var(--hf-active-soft));
  background-color: var(--hf-active-soft);
  color: var(--hf-ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.order-summary-upsell__icon {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--hf-active);
}
.order-summary-note {
  padding: 12px 20px 0;
  font-size: 12px;
  color: var(--hf-muted);
}

/* Phone: only the bar is in the page flow; the summary opens as a sheet (design 08 frames 3–4). */
.order-summary-compact__spacer {
  height: 96px;
}
.order-summary-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: grid;
  gap: 6px;
  padding: 10px 12px max(10px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--hf-border);
  background-color: var(--hf-surface);
  box-shadow: 0 -4px 16px color-mix(in srgb, var(--hf-ink) 8%, transparent);
}
.order-summary-bar__pending {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--hf-warning);
}
.order-summary-bar__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.order-summary-bar__toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 48px;
  padding: 4px 12px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background-color: var(--hf-surface);
  color: var(--hf-heading);
  text-align: left;
}
.order-summary-bar__toggle:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.order-summary-bar__total {
  display: grid;
  line-height: 1.2;
}
.order-summary-bar__caption {
  font-size: 12px;
  color: var(--hf-muted);
}
.order-summary-bar__amount {
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
