<script setup lang="ts">
/**
 * OrderSummaryPanel — the cart turned into the order summary (direction B): items (read-only,
 * open), products and the order discount, shipping, apoyo (credit), the charge to the customer,
 * insurance (owner Q5: declared value, cost, charged or absorbed), the order total and «Cobrar
 * pedido».
 *
 * «Cobrar pedido» (backend slice 3, handoff 36 §1) emits `charge` when the controller says the
 * order can be charged (`canCharge`); SalesView opens the shared payment sheet for merchandise +
 * shipping. While something is pending the list above the button is the only explanation of the
 * disabled button. A reopened order shows the server selection (`order.restored`) without a quote.
 *
 * ODD pos-sale-ux-redesign T4k (S9, S10, owner L22; board 07 frame 1 + «Estados», board 08 frame 4):
 * - Header «Resumen del pedido» with the delivery method badge («Paquetería»…), no subtitle.
 * - Rows, in the board's order: products disclosure (open) → Productos → Descuentos → divider →
 *   «Envío» (service · days) → «Apoyo de envío» (policy line) → the charge row → «Seguro del envío»
 *   (compact row; the insurance options open from it) → the gold free-shipping notice → «Por qué
 *   este cobro» (sentences; after an adjustment it explains the adjustment).
 * - The charge row IS the control (60 px, amount 16 px centred, 36 px pen, «Toca para ajustar
 *   (gerente)», tooltip «Ajustar cobro de envío», accessible name with the amount). It opens
 *   OrderChargeAdjustModal. Adjusted: «{nombre} · {hora}» from the draft's last CHARGE adjustment
 *   (handoff 36 §5 `order.shipping.adjustments[]`: `userName`, `createdAt`) and the tag «Cobro
 *   ajustado por gerente», which a backend no-op (`unchanged: true`) keeps (`order.isChargeAdjusted`).
 * - The method note («Puede quedar saldo…») lives in the footer, under the total.
 * - «Cobro de envío al cliente» is the shipping charge WITHOUT insurance, here and in the modal; the
 *   insurance charged to the customer is its own «Seguro del envío» amount (part of the total).
 * - Lines are line totals after line promotions; «Productos» is the merchandise after the order
 *   discount. S12 (handoff 43 §1): «{discountTitle} · N %» is `appliedOrderPromotion.discountAmountCents`;
 *   the rest (`unattributedDiscountCents`, a manual discount) is «Otros descuentos».
 * - The selection is the one on screen only for the same quote (`quoteId`), method and option.
 * - `compact` (phone): only a bottom bar (total + «Cobrar pedido») is in the page flow; the full
 *   summary opens as a bottom sheet whose body is sized by its content and scrolls inside the
 *   sheet's max height (T4k: the desktop `flex-basis: 0` collapsed it to 16 px).
 */
import { computed, ref, useId, watch } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { isWeightLine, lineGrossCents, lineQuantityText, lineUnitCount } from '../../utils/bulkLine.utils'
import {
  DECLARED_VALUE_MAX_CENTS,
  DECLARED_VALUE_MIN_CENTS,
  isInsuranceAvailable,
  type PosOrderController,
} from '@/features/shipping/pos-order/composables/usePosOrder'
import { OWN_ROUTE_OPTION_ID, type ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { clockTime, etaText } from '@/features/shipping/pos-order/utils/posOrderFormat'
import {
  adjustmentWhyText,
  chargeWhyLines,
  freeShippingNoticeText,
  freeShippingThresholdCents,
  policyMaxText,
  supportCapText,
  supportRowLabel,
} from '@/features/shipping/pos-order/utils/shippingSupport'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import OrderChargeAdjustModal from './OrderChargeAdjustModal.vue'
import '../../styles/sales-pos-order.css'

const props = defineProps<{
  order: PosOrderController
  draft: Sale
  canAdjustCharge: boolean
  /** Phone: a bottom bar in the page flow, the summary in a sheet. */
  compact?: boolean
  /** Live audit M2 (handoff 70 §2): the branch stock deduction mode; `null` when unknown. */
  stockMode?: 'AT_SALE' | 'AT_DELIVERY' | null
}>()

const emit = defineEmits<{ charge: [] }>()

const [DefineSummary, ReuseSummary] = createReusableTemplate()

function lineTotal(item: SaleItem): number {
  return item.subtotalCents ?? lineGrossCents(item.unitPriceCents, item)
}

/** « × 3» for units, « × 0.400 kg» for a weight line (handoff 73 §9.2); nothing for a single unit. */
function orderLineQuantity(item: SaleItem): string {
  if (isWeightLine(item)) return ` × ${lineQuantityText(item)}`
  return item.quantity > 1 ? ` × ${item.quantity}` : ''
}
const units = computed(() => props.draft.items.reduce((sum, item) => sum + lineUnitCount(item), 0))
const itemsText = computed(() => {
  const n = props.draft.items.length
  return `${n} ${n === 1 ? 'producto' : 'productos'} · ${units.value} ${units.value === 1 ? 'unidad' : 'unidades'}`
})
/** Board 07: the products list is open. */
const itemsOpen = ref(true)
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

const METHOD_BADGE: Record<string, string> = {
  CARRIER: 'Paquetería',
  OWN_ROUTE: 'Reparto propio',
  STORE_PICKUP: 'Recoger en tienda',
}
const methodBadge = computed(() => (method.value && METHOD_BADGE[method.value]) || 'Pedido')

interface ShippingLines {
  /** «Estafeta · Terrestre» / «Reparto propio». */
  serviceName: string
  /** Small line of «Envío»: service and delivery time. */
  detail: string
  costCents: number
  creditCents: number
  /** The policy charge of the option (insurance excluded). */
  customerChargeCents: number
  /** `null` for a pre-policy quote. */
  support: ShippingSupport | null
}

/** Cost / credit / customer charge of what is chosen now (carrier option or own route). */
const shipping = computed<ShippingLines | null>(() => {
  if (method.value === 'CARRIER' && option.value) {
    const serviceName = [option.value.carrier, option.value.service].filter(Boolean).join(' · ')
    return {
      serviceName,
      detail: option.value.etaDays != null ? `${serviceName} · ${etaText(option.value.etaDays)}` : serviceName,
      costCents: option.value.costCents,
      creditCents: option.value.creditCents,
      customerChargeCents: option.value.customerChargeCents,
      support: option.value.support ?? null,
    }
  }
  if (ownRoute.value) {
    return {
      serviceName: 'Reparto propio',
      detail: 'Reparto propio',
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

const support = computed(() => shipping.value?.support ?? null)
const winnerRow = computed(() => {
  const current = support.value
  if (!current?.winningRule) return null
  return current.breakdown.find((row) => row.type === current.winningRule) ?? { type: current.winningRule, amountCents: 0, applies: true }
})
const policyPrefix = computed(() => (support.value?.policyVersion != null ? `Política v${support.value.policyVersion}` : 'Política'))
const capText = computed(() => supportCapText(support.value?.cappedBy))

/**
 * The manager adjustment on the draft as the server reread it (handoff 36 §5): who and when. Only
 * when it is the one in force for the selection on screen (same option and charge, not a DEFAULT).
 * Right after saving, before the reread, it is `null`; the save answer's own userName/createdAt cover that gap.
 */
const serverAdjustment = computed(() => {
  if (!adjusted.value) return null
  const current = selection.value
  const server = props.draft.order?.shipping
  if (!current || !server || server.chargeCents !== current.shippingChargeCents) return null
  if (server.selectedOptionId !== (current.selectedOptionId ?? OWN_ROUTE_OPTION_ID)) return null
  const last = [...(server.adjustments ?? [])].reverse().find((row) => row.kind === 'CHARGE')
  return last && last.preset !== 'DEFAULT' ? last : null
})
const adjustedBy = computed(() => {
  // The save answer carries who/when (handoff 41); the reread draft row is the fallback.
  const answer = adjusted.value ? selection.value?.adjustment : null
  const row = answer?.createdAt ? answer : serverAdjustment.value
  if (!row) return null
  const parts = [row.userName?.trim() || null, row.createdAt ? clockTime(row.createdAt) : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})
const adjustmentReason = computed(() => selection.value?.adjustment?.reason?.trim() || serverAdjustment.value?.reason?.trim() || null)

/** Owner Q8 notice, never next to a charge a manager fixed or one that is already $0.00. */
const upsellText = computed(() =>
  adjusted.value || chargeCents.value === 0
    ? null
    : freeShippingNoticeText(support.value?.freeShippingRemainingCents, freeShippingThresholdCents(support.value)),
)

// ── «Por qué este cobro» ────────────────────────────────────────────────────
const policyWhy = computed(() => chargeWhyLines(support.value))
const adjustmentWhy = computed(() => {
  if (!adjusted.value) return null
  const adjustment = selection.value?.adjustment ?? serverAdjustment.value
  return `${adjustmentWhyText(adjustment?.preset, adjustment?.value, chargeCents.value)}. Reemplaza la política de apoyo en este pedido.`
})
const hasWhy = computed(() => !!adjustmentWhy.value || policyWhy.value.length > 0)
/** `null` follows the default: closed for a policy charge, open after an adjustment (board «Estados»). */
const whyToggled = ref<boolean | null>(null)
const whyOpen = computed(() => whyToggled.value ?? adjusted.value)
// A new adjustment (or its removal) brings back the default: the explanation follows the state.
watch(adjusted, () => {
  whyToggled.value = null
})
const whyId = useId()

// ── Insurance (paquetería): a compact row; the options open from it ───────────
/** Skydropx rates cannot be insured in v1 (ODD L14): the switch is off and locked for them. */
const insuranceAvailable = computed(() => isInsuranceAvailable(option.value))
const insuranceOn = computed(() => props.order.insurance.enabled && insuranceAvailable.value)
const insuranceCost = computed(() => selection.value?.insurance?.costCents ?? option.value?.insuranceCostCents ?? null)
const insuranceCostText = computed(() => {
  if (insuranceCost.value != null) return formatCentsMXN(insuranceCost.value)
  if (props.order.declaredValueCents == null) return 'Se cotiza con el valor declarado'
  return 'Esta tarifa no tiene seguro'
})
const showInsurance = computed(() => method.value === 'CARRIER' && !!(props.order.quote || props.order.restored))
const insuranceValue = computed(() => {
  if (!insuranceAvailable.value) return 'No disponible'
  if (!insuranceOn.value) return 'Sin seguro'
  if (insuranceCost.value == null) return 'Por cotizar'
  return props.order.insurance.chargeToCustomer ? formatCentsMXN(insuranceCost.value) : 'Lo absorbe la tienda'
})
const insuranceToggled = ref(false)
const insuranceOpen = computed(() => insuranceToggled.value || !!props.order.insuranceError)
const insuranceId = useId()
const declaredError = ref<string | null>(null)

function onDeclared(cents: number | null) {
  declaredError.value = props.order.setDeclaredValue(cents)
}

const methodNote = computed(() => {
  switch (method.value) {
    case 'CARRIER':
      // Owner D2: enforced at label purchase (slice 4), not at the charge.
      return 'Puede quedar saldo; la guía se genera cuando el pedido esté pagado completo.'
    case 'OWN_ROUTE':
      return 'Reparto propio: puede quedar saldo para cobrar al entregar.'
    case 'STORE_PICKUP':
      if (props.stockMode === 'AT_DELIVERY') {
        return 'Recoger en tienda: el stock se aparta al cobrar y sale del inventario cuando el cliente recoge. El saldo se paga al recoger.'
      }
      if (props.stockMode === 'AT_SALE') {
        return 'Recoger en tienda: el inventario se descuenta al cobrar. El saldo se paga al recoger.'
      }
      return 'Recoger en tienda: el saldo se paga al recoger.'
    default:
      return null
  }
})

// ── Manager adjustment (update:ShippingCharge) ──────────────────────────────
const adjustOpen = ref(false)
const canOpenAdjust = computed(() => !!selection.value && selectionMatches.value && isDelivery.value)
const chargeRowLabel = computed(() => `Cobro de envío al cliente: ${formatCentsMXN(chargeCents.value)}. Ajustar cobro`)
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
// ENVIOS-02: a failed own-route quote never reads «Calculando…»; the workspace notice says why.
const pendingChargeText = computed(() => {
  if (props.order.method === 'CARRIER') return 'Elige una tarifa para ver el cobro del envío.'
  if (props.order.quoteError) return 'No se pudo calcular el cargo del reparto. Revisa el aviso del pedido.'
  return 'Calculando el cargo del reparto…'
})
</script>

<template>
  <DefineSummary>
    <aside
      class="sales-pos-order sales-pos-order-summary"
      :class="{ 'sales-pos-order-summary--compact sales-pos-order-summary--sheet': compact }"
      aria-labelledby="order-summary-title"
      data-testid="order-summary"
    >
      <div v-if="compact" class="order-summary-grab" aria-hidden="true" data-testid="order-summary-grab" />
      <header class="sales-pos-order__header order-summary-head">
        <h2 id="order-summary-title" class="order-summary-head__title">Resumen del pedido</h2>
        <UBadge color="primary" variant="soft" size="sm" :label="methodBadge" data-testid="order-summary-method" />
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
      <div
        class="sales-pos-order__body sales-pos-order-summary__body order-summary-body"
        :class="{ 'order-summary-body--sheet': compact }"
      >
        <div class="order-summary-group" data-testid="order-products-block">
          <button
            type="button"
            class="order-summary-disclose"
            :aria-expanded="itemsOpen ? 'true' : 'false'"
            :aria-controls="itemsId"
            data-testid="order-items-toggle"
            @click="itemsOpen = !itemsOpen"
          >
            <UIcon
              name="i-lucide-chevron-down"
              class="order-summary-disclose__icon"
              :class="{ '-rotate-90': !itemsOpen }"
              aria-hidden="true"
            />
            <span>{{ itemsText }}</span>
          </button>
          <div v-show="itemsOpen" :id="itemsId" class="order-summary-items">
            <div v-for="item in draft.items" :key="item.id" class="order-summary-row order-summary-row--item">
              <span class="order-summary-row__name">
                {{ item.productName }}{{ item.variantName ? ` · ${item.variantName}` : '' }}{{ orderLineQuantity(item) }}
              </span>
              <span>{{ formatCentsMXN(lineTotal(item)) }}</span>
            </div>
          </div>
          <div class="order-summary-row" data-testid="order-products">
            <span>Productos</span><span>{{ formatCentsMXN(productsCents) }}</span>
          </div>
          <div v-if="discountCents > 0" class="order-summary-row" data-kind="credit" data-testid="order-discount">
            <span class="order-summary-label">Descuentos<small>{{ discountLabel }}</small></span>
            <span>−{{ formatCentsMXN(promoDiscountCents) }}</span>
          </div>
          <div v-if="otherDiscountCents > 0" class="order-summary-row" data-kind="credit" data-testid="order-discount-other">
            <span>Otros descuentos</span>
            <span>−{{ formatCentsMXN(otherDiscountCents) }}</span>
          </div>
        </div>

        <div v-if="isDelivery" class="order-summary-group order-summary-group--charges" data-testid="order-charges">
          <template v-if="shipping">
            <div class="order-summary-row" data-testid="order-shipping-line">
              <span class="order-summary-label">Envío<small>{{ shipping.detail }}</small></span>
              <span>{{ formatCentsMXN(shipping.costCents) }}</span>
            </div>

            <div
              v-if="adjusted"
              class="order-summary-row"
              :data-kind="adjustedSupportCents > 0 ? 'credit' : 'sub'"
              data-testid="order-support-line"
            >
              <span class="order-summary-label">
                Apoyo de envío
                <small>{{ adjustmentReason ? `Ajuste de gerente · ${adjustmentReason}` : 'Ajuste de gerente' }}</small>
              </span>
              <span>{{ adjustedSupportCents > 0 ? `−${formatCentsMXN(adjustedSupportCents)}` : formatCentsMXN(0) }}</span>
            </div>
            <div v-else-if="support && !winnerRow" class="order-summary-row" data-kind="sub" data-testid="support-none">
              <span class="order-summary-label">
                Apoyo de envío
                <small>{{ policyPrefix }} · no aplica a este pedido<template v-if="capText"> · <span data-testid="support-cap">{{ capText }}</span></template></small>
              </span>
              <span>{{ formatCentsMXN(0) }}</span>
            </div>
            <div
              v-else-if="support && winnerRow"
              class="order-summary-row"
              :data-kind="shipping.creditCents > 0 ? 'credit' : 'sub'"
              data-testid="order-support-line"
            >
              <span class="order-summary-label">
                Apoyo de envío
                <small>{{ policyPrefix }} · {{ supportRowLabel(winnerRow) }}<template v-if="capText"> · <span data-testid="support-cap">{{ capText }}</span></template></small>
              </span>
              <span>{{ shipping.creditCents > 0 ? `−${formatCentsMXN(shipping.creditCents)}` : formatCentsMXN(0) }}</span>
            </div>
            <div v-else-if="shipping.creditCents > 0" class="order-summary-row" data-kind="credit" data-testid="order-support-line">
              <span>Apoyo de envío</span><span>−{{ formatCentsMXN(shipping.creditCents) }}</span>
            </div>

            <!-- «Cobro de envío al cliente»: the row is the control (board 07 pin 1). -->
            <UTooltip v-if="canAdjustCharge" text="Ajustar cobro de envío" :content="{ side: 'top' }">
              <button
                type="button"
                class="order-charge-row order-charge-row--control"
                :class="{ 'order-charge-row--adjusted': adjusted }"
                :aria-label="chargeRowLabel"
                :aria-describedby="chargeRowDescId"
                data-testid="order-adjust-open"
                :disabled="!canOpenAdjust || order.chargePending"
                @click="openAdjust"
              >
                <span :id="chargeRowDescId" class="order-charge-row__text">
                  <span class="order-charge-row__label">Cobro de envío al cliente</span>
                  <template v-if="adjusted">
                    <span v-if="adjustedBy" class="order-charge-row__hint" data-testid="order-adjusted-by">{{ adjustedBy }}</span>
                    <span class="order-charge-row__badge" data-testid="order-adjusted">Cobro ajustado por gerente</span>
                  </template>
                  <span v-else class="order-charge-row__hint">Toca para ajustar (gerente)</span>
                </span>
                <span class="order-charge-row__amount">{{ formatCentsMXN(chargeCents) }}</span>
                <span class="order-charge-row__pen" aria-hidden="true">
                  <UIcon name="i-lucide-pencil" class="size-4" />
                </span>
              </button>
            </UTooltip>
            <div v-else class="order-charge-row order-charge-row--locked" data-testid="order-charge-row">
              <span class="order-charge-row__text">
                <span class="order-charge-row__label">Cobro de envío al cliente</span>
                <template v-if="adjusted">
                  <span v-if="adjustedBy" class="order-charge-row__hint" data-testid="order-adjusted-by">{{ adjustedBy }}</span>
                  <span class="order-charge-row__badge" data-testid="order-adjusted">Cobro ajustado por gerente</span>
                </template>
                <span v-else class="order-charge-row__hint" data-testid="order-adjust-locked">
                  <UIcon name="i-lucide-lock" class="size-3.5 shrink-0" aria-hidden="true" />
                  Solo un gerente puede ajustarlo.
                </span>
              </span>
              <span class="order-charge-row__amount">{{ formatCentsMXN(chargeCents) }}</span>
            </div>

            <!-- Insurance: one compact row under the charge (board 07 has no insurance block). -->
            <div v-if="showInsurance" class="order-summary-insurance" data-testid="order-insurance">
              <button
                type="button"
                class="order-summary-disclose order-summary-disclose--row"
                :aria-expanded="insuranceOpen ? 'true' : 'false'"
                :aria-controls="insuranceId"
                data-testid="order-insurance-toggle"
                @click="insuranceToggled = !insuranceToggled"
              >
                <UIcon
                  name="i-lucide-chevron-down"
                  class="order-summary-disclose__icon"
                  :class="{ '-rotate-90': !insuranceOpen }"
                  aria-hidden="true"
                />
                <span class="order-summary-disclose__label">Seguro del envío</span>
                <span class="order-summary-disclose__value">{{ insuranceValue }}</span>
              </button>
              <div v-if="insuranceOpen" :id="insuranceId" class="order-summary-insurance__panel">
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
                  <div class="order-summary-row" data-kind="sub">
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

            <template v-if="hasWhy">
              <button
                type="button"
                class="order-summary-disclose"
                :aria-expanded="whyOpen ? 'true' : 'false'"
                :aria-controls="whyId"
                data-testid="charge-why-toggle"
                @click="whyToggled = !whyOpen"
              >
                <UIcon
                  name="i-lucide-chevron-down"
                  class="order-summary-disclose__icon"
                  :class="{ '-rotate-90': !whyOpen }"
                  aria-hidden="true"
                />
                <span>Por qué este cobro</span>
              </button>
              <ul v-if="whyOpen" :id="whyId" class="order-summary-why" data-testid="charge-why">
                <template v-if="adjustmentWhy">
                  <li><span><b>Ajuste de gerente</b> · {{ adjustmentWhy }}</span></li>
                  <li v-if="support" class="order-summary-why__muted">{{ policyMaxText(support.policyVersion) }}</li>
                </template>
                <template v-else>
                  <li v-for="(line, index) in policyWhy" :key="index" :class="{ 'order-summary-why__muted': line.muted }">
                    {{ line.text }}
                  </li>
                </template>
              </ul>
            </template>
          </template>
          <p v-else class="sales-pos-order__muted">
            {{ pendingChargeText }}
          </p>
          <p v-if="order.chargeError && !adjustOpen" class="sales-pos-order__error" role="alert" data-testid="order-charge-error">
            {{ order.chargeError }}
          </p>
        </div>
      </div>

      <footer class="sales-pos-order-summary__foot order-summary-foot">
        <p class="sales-pos-order-summary__total order-summary-total" role="status" data-testid="order-total">
          <span>Total del pedido</span><span>{{ formatCentsMXN(order.totalCents) }}</span>
        </p>
        <p v-if="methodNote" class="order-summary-note" data-testid="order-summary-note">{{ methodNote }}</p>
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
          class="min-h-12 justify-center"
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
/* ── Header (board 07: 56 px, 15 px title, method badge) ── */
.sales-pos-order__header.order-summary-head {
  min-height: 56px;
  padding: 0 12px 0 16px;
  gap: 8px;
  flex-wrap: nowrap;
}
.order-summary-head__title {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--hf-heading);
}

/* ── Body: one column of compact rows (board 07 `.osum-b`) ── */
.sales-pos-order__body.order-summary-body {
  display: grid;
  align-content: start;
  gap: 4px;
  padding: 12px 16px;
}
.order-summary-group {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.order-summary-group--charges {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--hf-border);
}
.order-summary-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-height: 26px;
  font-size: 13px;
  color: var(--hf-ink);
}
.order-summary-row > :first-child {
  min-width: 0;
}
.order-summary-row > :last-child {
  flex: none;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.order-summary-row[data-kind='credit'] {
  color: var(--hf-success);
  font-weight: 600;
}
.order-summary-row[data-kind='credit'] > :last-child {
  font-weight: 600;
}
.order-summary-row[data-kind='sub'] > :last-child {
  color: var(--hf-muted);
}
.order-summary-row--item {
  min-height: 22px;
  font-size: 12px;
}
.order-summary-row__name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.order-summary-items {
  display: grid;
  padding-bottom: 2px;
}
.order-summary-label {
  display: grid;
  gap: 0;
}
.order-summary-label > small {
  font-size: 12px;
  font-weight: 400;
  color: var(--hf-muted);
}

/* Disclosures («N productos», «Por qué este cobro», «Seguro del envío»): full-width rows. */
.order-summary-disclose {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% + 12px);
  min-height: 36px;
  margin: 0 -6px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--hf-radius-control);
  background: transparent;
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-heading);
  text-align: left;
  cursor: pointer;
}
.order-summary-disclose:hover {
  background-color: color-mix(in srgb, var(--hf-surface-muted) 45%, var(--hf-surface));
}
.order-summary-disclose:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.order-summary-disclose__icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--hf-muted);
}
@media (prefers-reduced-motion: no-preference) {
  .order-summary-disclose__icon {
    transition: transform 0.12s;
  }
}
.order-summary-disclose--row {
  min-height: 32px;
  font-weight: 500;
  color: var(--hf-ink);
}
.order-summary-disclose__label {
  flex: 1;
  min-width: 0;
}
.order-summary-disclose__value {
  flex: none;
  font-variant-numeric: tabular-nums;
  color: var(--hf-ink);
}
.order-summary-insurance {
  display: grid;
  gap: 8px;
}
.order-summary-insurance__panel {
  display: grid;
  gap: 8px;
  padding-bottom: 4px;
}

/* The charge row: a full bordered control, text | amount | 36 px pen (board 07 `.charge`). */
.order-charge-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 36px;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 60px;
  margin: 4px 0;
  padding: 8px 6px 8px 12px;
  border: 1px solid var(--hf-border);
  border-radius: 8px;
  background-color: var(--hf-field);
  color: var(--hf-ink);
  text-align: left;
}
.order-charge-row--locked {
  grid-template-columns: minmax(0, 1fr) auto;
  padding-right: 12px;
}
.order-charge-row--control {
  cursor: pointer;
}
.order-charge-row--control:hover:not(:disabled) {
  border-color: var(--hf-field-border);
}
.order-charge-row--control:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.order-charge-row--control:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.order-charge-row--adjusted,
.order-charge-row--control.order-charge-row--adjusted:hover:not(:disabled) {
  border-color: var(--hf-active);
}
.order-charge-row__text {
  display: grid;
  justify-items: start;
  min-width: 0;
  gap: 0;
}
.order-charge-row__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-heading);
}
.order-charge-row__hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--hf-muted);
}
.order-charge-row__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  min-height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background-color: var(--hf-active-soft);
  color: var(--hf-active);
  font-size: 12px;
  font-weight: 600;
}
.order-charge-row__badge::before {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background-color: currentColor;
}
.order-charge-row__amount {
  font-size: 16px;
  font-weight: 600;
  color: var(--hf-heading);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.order-charge-row__pen {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 6px;
  background-color: var(--hf-active-soft);
  color: var(--hf-active);
}

/* Free-shipping notice: gold, wrapping, never a fixed-width chip (S9: «no se corta»). */
.order-summary-upsell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background-color: var(--hf-gold-soft);
  color: var(--hf-gold-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.order-summary-upsell__icon {
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 1px;
}

/* «Por qué este cobro»: sentences on the page tone (board 07 `.panel-muted`). */
.order-summary-why {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 8px;
  background-color: var(--hf-page);
  font-size: 12px;
  line-height: 1.45;
  color: var(--hf-ink);
}
.order-summary-why b {
  font-weight: 600;
  color: var(--hf-heading);
}
.order-summary-why__muted {
  color: var(--hf-muted);
}

/* ── Footer: total, the method note, «Cobrar pedido» (board 07 `.osum-f`) ── */
.sales-pos-order-summary__foot.order-summary-foot {
  gap: 8px;
  padding: 12px 16px 14px;
}
.sales-pos-order-summary__total.order-summary-total {
  align-items: center;
  font-size: 14px;
}
.sales-pos-order-summary__total.order-summary-total > span:last-child {
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
}
.order-summary-note {
  font-size: 12px;
  line-height: 1.45;
  color: var(--hf-muted);
}

/* ── Phone sheet (board 08 frame 4) ── */
.sales-pos-order-summary--sheet {
  height: auto;
  flex: 0 1 auto;
  min-height: 0;
  border: 0;
  border-radius: 0;
}
/* Sized by its content and scrolling inside the sheet's max height: the desktop
 * `flex-basis: 0` collapsed this body to its 16 px padding in an auto-height sheet. */
.order-summary-body--sheet {
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.order-summary-grab {
  flex: none;
  width: 40px;
  height: 4px;
  margin: 8px auto 2px;
  border-radius: 999px;
  background-color: var(--hf-border);
}
.sales-pos-order-summary--sheet .sales-pos-order__header.order-summary-head {
  padding-right: 8px;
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
