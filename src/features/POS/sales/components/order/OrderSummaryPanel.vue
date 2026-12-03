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
 */
import { computed, reactive, ref } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import {
  DECLARED_VALUE_MAX_CENTS,
  DECLARED_VALUE_MIN_CENTS,
  isInsuranceAvailable,
  type PosOrderController,
} from '@/features/shipping/pos-order/composables/usePosOrder'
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

/** Cost / credit / customer charge of what is chosen now (carrier option or own route). */
const shipping = computed(() => {
  if (method.value === 'CARRIER' && option.value) {
    return {
      title: `Envío · ${option.value.carrier} ${option.value.service}`,
      costCents: option.value.costCents,
      creditCents: option.value.creditCents,
      customerChargeCents: option.value.customerChargeCents,
    }
  }
  if (ownRoute.value) {
    return {
      title: 'Envío · Reparto propio',
      costCents: ownRoute.value.costCents,
      creditCents: ownRoute.value.creditCents,
      customerChargeCents: ownRoute.value.customerChargeCents,
    }
  }
  return null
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
const adjusting = ref(false)
const adjust = reactive<{ cents: number | null; reason: string; error: string | null }>({ cents: null, reason: '', error: null })
const canOpenAdjust = computed(() => !!selection.value && (method.value === 'CARRIER' || method.value === 'OWN_ROUTE'))

function openAdjust() {
  adjust.cents = selection.value?.shippingChargeCents ?? null
  adjust.reason = ''
  adjust.error = null
  adjusting.value = true
}

async function submitAdjust() {
  const reason = adjust.reason.trim()
  if (adjust.cents == null || adjust.cents < 0) {
    adjust.error = 'Escribe el nuevo cobro (puede ser $0.00).'
    return
  }
  if (reason.length < 3 || reason.length > 200) {
    adjust.error = 'El motivo lleva de 3 a 200 caracteres.'
    return
  }
  adjust.error = null
  if (await props.order.adjustCharge(adjust.cents, reason)) adjusting.value = false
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
            <div v-if="shipping.creditCents > 0" class="sales-pos-order-sum__row" data-kind="credit">
              <span>Apoyo de envío</span><span>−{{ formatCentsMXN(shipping.creditCents) }}</span>
            </div>
            <div class="sales-pos-order-sum__row" data-kind="strong">
              <span>Cobro al cliente</span><span>{{ formatCentsMXN(shipping.customerChargeCents) }}</span>
            </div>
            <div v-if="insuranceCharged && insuranceCost != null" class="sales-pos-order-sum__row" data-kind="sub">
              <span>Seguro cobrado al cliente</span><span>{{ formatCentsMXN(insuranceCost) }}</span>
            </div>
            <div v-if="order.isChargeAdjusted && selection" class="sales-pos-order-sum__row" data-kind="strong">
              <span>Cobro ajustado por gerente</span><span>{{ formatCentsMXN(selection.shippingChargeCents) }}</span>
            </div>
          </div>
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
            <div class="sales-pos-order-sum__row" data-kind="sub">
              <span>Cobro calculado</span>
              <span>{{ formatCentsMXN(selection?.shippingChargeComputedCents ?? 0) }}</span>
            </div>
            <label class="sales-pos-order__field" for="order-adjust-amount">
              Nuevo cobro al cliente
              <HfMoneyInput
                id="order-adjust-amount"
                v-model="adjust.cents"
                data-testid="order-adjust-amount"
                :min-cents="0"
              />
            </label>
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
