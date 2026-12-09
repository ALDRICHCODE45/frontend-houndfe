<script setup lang="ts">
/**
 * «Pedido» block of the sale detail (design 05). Reads the `order` block of GET /sales/:id (handoff
 * 36 §3, 37 §6): method, ship-to address or pickup location, informative pickup date, shipping
 * charge breakdown with the manager's adjustments and option changes, delivery state, contact note,
 * the newest label with its tracking (OrderShipmentPanel) and the backend actions («Generar guía», «Entregar pedido»,
 * «Cobrar saldo»; «Reimprimir» / «Conciliar» inside the label panel).
 *
 * «Cambiar tarifa» (handoff 37 §2.6) has no backend action: it is offered on a charged CARRIER order
 * without an active label when the caller has create:Shipment and update:Sale.
 *
 * «Cobrar saldo» is emitted so the page opens its existing payment sheet (POST /sales/:id/payments);
 * the handover and label dialogs live here.
 *
 * Slice 6 (handoff 39): «Pedir recolección» / «Cancelar guía» from the label panel open their dialogs;
 * after a cancel the backend offers `buy_label` again and «Cambiar tarifa» reappears (no active
 * label). `revealCancelLabel()` is exposed for the sale-cancel guard (409 SHIPMENT_ACTIVE).
 *
 * Shipping support policy (handoff 41 §3–§4): with `order.shipping.support` the apoyo line names the
 * winning rule («Apoyo · Por pieza») with its cap and «Por qué» breakdown, or says «Sin apoyo»; a
 * preset adjustment reads «Ajuste del cobro · Envío gratis». Without `support` it renders as before.
 * No upsell here: the sale is already made.
 *
 * Live audit M4: with a stock shortage (`hasStockShortage`) the stock card leads with «Volver a
 * apartar», so «Entregar pedido» drops to outline and says why. It stays usable: the backend answers
 * 409 SALE_STOCK_SHORTAGE and the handover dialog explains it. Live audit L7: the handover dialog
 * names the sale by its full folio, as the rest of the sale detail does.
 */
import { computed, ref } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatAddress, type AddressFormatInput } from '@/core/shared/utils/formatAddress'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import ShippingSupportWhy from '@/features/shipping/pos-order/components/ShippingSupportWhy.vue'
import { usePosOrderPermissions } from '@/features/shipping/pos-order/composables/usePosOrderPermissions'
import { chargePresetLabel, supportRuleLabel } from '@/features/shipping/pos-order/utils/shippingSupport'
import type { OrderAdjustment } from '../interfaces/orders.types'
import { currentShipment, hasActiveShipment } from '../utils/shipmentFormat'
import {
  businessToday,
  calendarDateText,
  etaText,
  isPickupOverdue,
  orderActionsForSlice,
  orderMethodIcon,
  orderMethodLabel,
  orderStatusBadge,
  overdueLabel,
  providerLabel,
  readOrderDetail,
} from '../utils/orderFormat'
import OrderHandoverDialog from './OrderHandoverDialog.vue'
import LabelPurchaseDialog from './LabelPurchaseDialog.vue'
import LabelReprintDialog from './LabelReprintDialog.vue'
import OrderReselectDialog from './OrderReselectDialog.vue'
import OrderShipmentPanel from './OrderShipmentPanel.vue'
import PickupRequestDialog from './PickupRequestDialog.vue'
import ShipmentCancelDialog from './ShipmentCancelDialog.vue'
import ShipmentReconcileDialog from './ShipmentReconcileDialog.vue'

interface OrderBlockSale {
  id: string
  status: string
  deliveryStatus: string
  debtCents: number
  totalCents?: number | null
  shippingChargeCents?: number | null
  folio?: string | null
  customer?: { id?: string; name: string } | null
  /** Handoff 70: some line is short of stock; the handover would answer 409 SALE_STOCK_SHORTAGE. */
  hasStockShortage?: boolean
  /** Handoff 70 §8.4: the lines name the product of a SALE_STOCK_SHORTAGE in the handover. */
  items?: Array<{ productName: string; variantName?: string | null; stockShortageQuantity?: number }>
  shippingAddress?: AddressFormatInput | null
  /** Filled from tracking (handoff 38 §3.1); passed through by the sale detail decoder. */
  estimatedDeliveryAt?: string | null
  order?: unknown
}

const props = defineProps<{
  sale: OrderBlockSale
  portalClass?: string
}>()

const emit = defineEmits<{ 'collect-balance': [] }>()

const order = computed(() => readOrderDetail(props.sale))
const method = computed(() => order.value?.deliveryMethod ?? '')
const isPickup = computed(() => method.value === 'STORE_PICKUP')
const today = businessToday()

const shipment = computed(() => (method.value === 'CARRIER' ? currentShipment(order.value?.shipments) : null))

const statusBadge = computed(() =>
  orderStatusBadge({
    status: props.sale.status,
    deliveryStatus: props.sale.deliveryStatus,
    deliveryMethod: method.value,
    shipmentStatus: shipment.value?.status ?? null,
    shipmentPendingReason: shipment.value?.pendingReason ?? null,
  }),
)

const shipTo = computed(() => {
  const address = props.sale.shippingAddress
  if (isPickup.value || !address) return null
  return formatAddress({ ...address, label: null }) || null
})

const pickup = computed(() => (isPickup.value ? order.value?.pickupLocation ?? null : null))
const pickupAddress = computed(() => {
  const address = pickup.value?.address
  if (!address) return null
  if (address.formatted) return address.formatted
  return [address.addressLine1, address.addressLine2, address.neighborhood, address.municipality, address.state, address.postalCode && `C.P. ${address.postalCode}`]
    .filter(Boolean)
    .join(', ') || null
})

const pickupBy = computed(() => (isPickup.value ? order.value?.pickupBy ?? null : null))
const overdue = computed(() => isPickupOverdue(order.value, props.sale.deliveryStatus, today))

const shipping = computed(() => order.value?.shipping ?? null)
const isOwnRoute = computed(() => method.value === 'OWN_ROUTE' || shipping.value?.selectedOptionId === 'own_route')
const rateText = computed(() => {
  const s = shipping.value
  if (!s) return null
  if (isOwnRoute.value) return 'Reparto propio'
  const service = [s.carrier, s.service].filter(Boolean).join(' ')
  return [service, providerLabel(s.provider), etaText(s.etaDays)].filter(Boolean).join(' · ') || null
})
const hasInsurance = computed(() => !isOwnRoute.value && (shipping.value?.insuranceCostCents ?? 0) > 0)
const insuranceNote = computed(() =>
  shipping.value?.insuranceChargedToCustomer === false ? 'lo absorbe la tienda' : 'cobrado al cliente',
)
const chargeAdjustments = computed(() =>
  (shipping.value?.adjustments ?? []).filter(
    (row) => (row.kind === 'CHARGE' && row.newCents !== null) || row.kind === 'OPTION_CHANGE',
  ),
)
const support = computed(() => shipping.value?.support ?? null)
const supportTitle = computed(() =>
  support.value?.winningRule ? `Apoyo · ${supportRuleLabel(support.value.winningRule)}` : 'Apoyo de envío',
)
function adjustmentTitle(row: OrderAdjustment): string {
  if (row.kind === 'OPTION_CHANGE') return 'Cambio de tarifa'
  const preset = chargePresetLabel(row.preset, row.value)
  return preset ? `Ajuste del cobro · ${preset}` : 'Ajuste del cobro'
}
/**
 * Audit ENVIOS-09: the charge (and each adjustment's before/after) carries the insurance charged to
 * the customer on top of the shipping (OrderChargeAdjustModal). The block shows them apart so the
 * numbers add up, and with an adjustment in force it shows the apoyo actually given
 * (cost − shipping charged) next to the policy one it replaced.
 */
const insuranceChargedCents = computed(() =>
  shipping.value?.insuranceChargedToCustomer === true ? shipping.value.insuranceCostCents ?? 0 : 0,
)
const shippingOnly = (cents: number) => Math.max(0, cents - insuranceChargedCents.value)
const isChargeAdjusted = computed(() => {
  const s = shipping.value
  return !!s && s.chargeCents !== null && s.computedChargeCents !== null && s.chargeCents !== s.computedChargeCents
})
const appliedSupportCents = computed(() => {
  const s = shipping.value
  if (!s || !isChargeAdjusted.value || s.costCents === null || s.chargeCents === null) return null
  return Math.max(0, s.costCents - shippingOnly(s.chargeCents))
})
const chargeTotalLabel = computed(() =>
  insuranceChargedCents.value > 0 ? 'Cobrado al cliente por envío y seguro' : 'Cobrado al cliente por envío',
)
function adjustmentAmounts(row: OrderAdjustment): string {
  const amounts = `Envío ${formatCentsMXN(shippingOnly(row.previousCents ?? 0))} → ${formatCentsMXN(shippingOnly(row.newCents ?? 0))}`
  return insuranceChargedCents.value > 0 ? `${amounts} (+ ${formatCentsMXN(insuranceChargedCents.value)} de seguro)` : amounts
}
function adjustmentText(row: OrderAdjustment): string {
  // An option change keeps the charge (handoff 37 §2.6): only the reason and who.
  const parts = row.kind === 'OPTION_CHANGE' ? ['cobro sin cambio'] : [adjustmentAmounts(row)]
  if (row.reason) parts.push(row.reason)
  if (row.userName) parts.push(row.userName)
  return parts.join(' · ')
}

const contact = computed(() => order.value?.contact ?? null)
const contactWarning = computed(
  () => method.value === 'CARRIER' && !!contact.value?.usesStoreEmail && !contact.value.storeEmailConfigured,
)

const permissions = usePosOrderPermissions()
const BAR_ACTIONS: ReadonlySet<string> = new Set(['buy_label', 'handover', 'collect_balance'])
const ACTION_LABELS: Record<string, string> = { buy_label: 'Generar guía', handover: 'Entregar pedido' }
const canReselect = computed(
  () =>
    props.sale.status === 'CONFIRMED' &&
    props.sale.deliveryStatus === 'PENDING' &&
    method.value === 'CARRIER' &&
    !!shipping.value &&
    !hasActiveShipment(order.value?.shipments) &&
    permissions.canCreateShipment.value &&
    permissions.canUseOrders.value,
)
/** T9: after a failed purchase the label panel offers «Generar guía» / «Cambiar tarifa» itself. */
const failedPanel = computed(() => shipment.value?.status === 'FAILED')
const PANEL_ACTIONS: ReadonlySet<string> = new Set(['buy_label', 'reselect'])
const actions = computed(() => {
  const list = orderActionsForSlice(order.value?.actions)
    .filter((action) => BAR_ACTIONS.has(action.key))
    .map((action) => ({ key: action.key as string, icon: action.icon, label: ACTION_LABELS[action.key] ?? action.label }))
  if (canReselect.value) list.push({ key: 'reselect', icon: 'i-lucide-repeat', label: 'Cambiar tarifa' })
  return failedPanel.value ? list.filter((action) => !PANEL_ACTIONS.has(action.key)) : list
})
const backendActions = computed(() => order.value?.actions ?? [])
const stockShortage = computed(() => props.sale.hasStockShortage === true)
const shortageBlocksHandover = computed(() => stockShortage.value && actions.value.some((a) => a.key === 'handover'))
/** The first action leads, unless it is a handover blocked by a stock shortage (M4). */
function isPrimary(key: string, index: number): boolean {
  return index === 0 && !(key === 'handover' && stockShortage.value)
}
function actionClass(key: string, index: number): string {
  if (isPrimary(key, index)) return 'hf-primary-control'
  // The demoted handover keeps its 44 px so the bar does not jump when the shortage clears.
  return key === 'handover' && stockShortage.value ? 'min-h-11' : 'min-h-11 sm:min-h-0'
}
const handoverOpen = ref(false)
const purchaseOpen = ref(false)
const reprintOpen = ref(false)
const reconcileOpen = ref(false)
const reselectOpen = ref(false)
const cancelLabelOpen = ref(false)
const pickupOpen = ref(false)
const panel = ref<InstanceType<typeof OrderShipmentPanel> | null>(null)

/** Points the cashier at «Cancelar guía» (focus + scroll); `false` when the backend does not offer it. */
function revealCancelLabel(): boolean {
  return panel.value?.focusCancelLabel() ?? false
}

defineExpose({ revealCancelLabel })

const handoverTitle = computed(() => {
  const folio = props.sale.folio ? `Venta ${props.sale.folio}` : 'Venta'
  return props.sale.customer?.name ? `${folio} · ${props.sale.customer.name}` : folio
})

function runAction(key: string) {
  if (key === 'handover') handoverOpen.value = true
  else if (key === 'collect_balance') emit('collect-balance')
  else if (key === 'buy_label') purchaseOpen.value = true
  else if (key === 'reselect') reselectOpen.value = true
}
</script>

<template>
  <HfSectionCard v-if="order" title="Pedido" class="sale-order-block" data-testid="sale-order-block">
    <template #meta>
      <span class="sale-order-block__method" data-testid="order-method">
        <UIcon :name="orderMethodIcon(method)" class="size-4" aria-hidden="true" />
        {{ orderMethodLabel(method) }}
      </span>
    </template>

    <dl class="sale-order-block__rows">
      <div class="sale-order-block__row">
        <dt>Estado</dt>
        <dd data-testid="order-delivery-status">
          <StatusBadge v-bind="statusBadge" aria-prefix="Pedido:" />
        </dd>
      </div>

      <div v-if="shipTo" class="sale-order-block__row">
        <dt>Envía a</dt>
        <dd data-testid="order-ship-to">{{ shipTo }}</dd>
      </div>

      <template v-if="isPickup">
        <div class="sale-order-block__row">
          <dt>Recoge en</dt>
          <dd data-testid="order-pickup-location">
            <template v-if="pickup?.name || pickupAddress">
              <span v-if="pickup?.name" class="block font-semibold text-(--hf-heading)">{{ pickup.name }}</span>
              <span v-if="pickupAddress" class="block">{{ pickupAddress }}</span>
              <span v-if="pickup?.hours?.summary" class="block text-(--hf-muted)">{{ pickup.hours.summary }}</span>
            </template>
            <span v-else class="text-(--hf-muted)">Sucursal sin dirección configurada</span>
          </dd>
        </div>
        <div class="sale-order-block__row">
          <dt>Recoger antes de</dt>
          <dd data-testid="order-pickup-by">
            <template v-if="pickupBy">
              <span class="hf-figure">{{ calendarDateText(pickupBy) }}</span>
              <StatusBadge
                v-if="overdue"
                class="ml-2"
                tone="warning"
                urgent
                :label="overdueLabel(pickupBy, today)"
                aria-prefix="Recoger:"
                data-testid="order-pickup-overdue"
              />
            </template>
            <span v-else class="text-(--hf-muted)">Sin fecha</span>
            <span class="block text-xs text-(--hf-muted)">Fecha informativa: el pedido no se cancela solo.</span>
          </dd>
        </div>
      </template>

      <div v-if="rateText" class="sale-order-block__row">
        <dt>{{ isOwnRoute ? 'Entrega' : 'Tarifa elegida' }}</dt>
        <dd data-testid="order-rate">{{ rateText }}</dd>
      </div>

      <div v-if="contact" class="sale-order-block__row">
        <dt>Contacto</dt>
        <dd data-testid="order-contact">
          <span v-if="contact.customerEmail">{{ contact.customerEmail }}</span>
          <span v-else class="text-(--hf-muted)">Sin correo del cliente: se usará el de la tienda.</span>
          <span v-if="contactWarning" class="block text-xs font-semibold text-(--hf-warning)">
            La tienda no tiene correo de contacto. Agrégalo en Envíos → Origen antes de generar la guía.
          </span>
        </dd>
      </div>
    </dl>

    <dl v-if="shipping" class="sale-order-block__charges" data-testid="order-charges">
      <div v-if="shipping.costCents !== null" class="sale-order-block__charge">
        <dt>Costo del envío</dt>
        <dd class="hf-figure">{{ formatCentsMXN(shipping.costCents) }}</dd>
      </div>
      <div v-if="support && !support.winningRule" class="sale-order-block__charge" data-testid="support-none">
        <dt>Apoyo</dt>
        <dd class="text-(--hf-muted)">Sin apoyo</dd>
      </div>
      <div v-else-if="(shipping.creditCents ?? 0) > 0" class="sale-order-block__charge">
        <dt>{{ supportTitle }}<span v-if="appliedSupportCents !== null" class="text-(--hf-muted)"> · según la política (reemplazado por el ajuste)</span></dt>
        <dd class="hf-figure">−{{ formatCentsMXN(shipping.creditCents ?? 0) }}</dd>
      </div>
      <div v-if="support" class="sale-order-block__support">
        <dt class="sr-only">Por qué este apoyo</dt>
        <dd><ShippingSupportWhy :support="support" /></dd>
      </div>
      <div v-if="hasInsurance" class="sale-order-block__charge">
        <dt>Seguro <span class="text-(--hf-muted)">· {{ insuranceNote }}</span></dt>
        <dd class="hf-figure">{{ formatCentsMXN(shipping.insuranceCostCents ?? 0) }}</dd>
      </div>
      <div
        v-for="(row, index) in chargeAdjustments"
        :key="`${row.createdAt}-${index}`"
        class="sale-order-block__charge"
        data-testid="order-adjustment"
      >
        <dt>{{ adjustmentTitle(row) }}</dt>
        <dd class="text-right">{{ adjustmentText(row) }}</dd>
      </div>
      <div v-if="appliedSupportCents !== null" class="sale-order-block__charge" data-testid="support-applied">
        <dt>Apoyo aplicado</dt>
        <dd class="hf-figure">−{{ formatCentsMXN(appliedSupportCents) }}</dd>
      </div>
      <div v-if="shipping.chargeCents !== null" class="sale-order-block__charge sale-order-block__charge--total">
        <dt>{{ chargeTotalLabel }}</dt>
        <dd class="hf-figure">{{ formatCentsMXN(shipping.chargeCents) }}</dd>
      </div>
    </dl>

    <OrderShipmentPanel
      v-if="shipment"
      ref="panel"
      :shipment="shipment"
      :actions="backendActions"
      :sale-id="sale.id"
      :estimated-delivery-at="sale.estimatedDeliveryAt ?? null"
      :can-reselect="canReselect"
      @buy-label="purchaseOpen = true"
      @reselect="reselectOpen = true"
      @reprint="reprintOpen = true"
      @reconcile="reconcileOpen = true"
      @cancel-label="cancelLabelOpen = true"
      @request-pickup="pickupOpen = true"
    />

    <div v-if="actions.length > 0" class="sale-order-block__actions">
      <p
        v-if="shortageBlocksHandover"
        id="order-handover-shortage"
        class="sale-order-block__shortage"
        data-testid="order-handover-shortage"
      >
        Falta stock: vuelve a apartarlo antes de entregar.
      </p>
      <UButton
        v-for="(action, index) in actions"
        :key="action.key"
        :icon="action.icon"
        :color="isPrimary(action.key, index) ? 'primary' : 'neutral'"
        :variant="isPrimary(action.key, index) ? 'solid' : 'outline'"
        size="sm"
        :class="actionClass(action.key, index)"
        :aria-describedby="action.key === 'handover' && shortageBlocksHandover ? 'order-handover-shortage' : undefined"
        :data-testid="`order-action-${action.key}`"
        @click="runAction(action.key)"
      >
        {{ action.label }}
      </UButton>
    </div>

    <OrderHandoverDialog
      v-if="actions.some((action) => action.key === 'handover')"
      v-model:open="handoverOpen"
      :sale-id="sale.id"
      :open-debt-cents="Math.max(0, sale.debtCents)"
      :title="handoverTitle"
      :items="sale.items"
      :portal-class="portalClass"
    />
    <LabelPurchaseDialog
      v-if="backendActions.includes('buy_label') || purchaseOpen"
      v-model:open="purchaseOpen"
      :sale="sale"
      :can-reselect="canReselect"
      :portal-class="portalClass"
      @collect-balance="emit('collect-balance')"
      @reselect="reselectOpen = true"
      @reconcile="reconcileOpen = true"
    />
    <LabelReprintDialog
      v-if="shipment && (backendActions.includes('reprint_label') || reprintOpen)"
      v-model:open="reprintOpen"
      :shipment="shipment"
      :portal-class="portalClass"
    />
    <ShipmentReconcileDialog
      v-if="shipment && (backendActions.includes('reconcile') || reconcileOpen)"
      v-model:open="reconcileOpen"
      :sale-id="sale.id"
      :shipment="shipment"
      :portal-class="portalClass"
    />
    <!-- Kept mounted while open: the answer refreshes the sale (and drops the action) under the dialog. -->
    <ShipmentCancelDialog
      v-if="shipment && (backendActions.includes('cancel_label') || cancelLabelOpen)"
      v-model:open="cancelLabelOpen"
      :sale-id="sale.id"
      :shipment="shipment"
      :portal-class="portalClass"
    />
    <PickupRequestDialog
      v-if="shipment && (backendActions.includes('request_pickup') || pickupOpen)"
      v-model:open="pickupOpen"
      :sale-id="sale.id"
      :shipment="shipment"
      :shipping="shipping"
      :portal-class="portalClass"
    />
    <!-- Kept mounted while open: a saved change refreshes the sale under the dialog. -->
    <OrderReselectDialog
      v-if="canReselect || reselectOpen"
      v-model:open="reselectOpen"
      :sale="sale"
      :portal-class="portalClass"
    />
  </HfSectionCard>
</template>

<style scoped>
.sale-order-block__method { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--hf-ink); }
.sale-order-block__rows { display: grid; gap: 12px; font-size: 14px; }
.sale-order-block__row { display: grid; grid-template-columns: minmax(7.5rem, 9rem) 1fr; gap: 4px 16px; align-items: baseline; }
.sale-order-block__row dt { color: var(--hf-muted); }
.sale-order-block__row dd { color: var(--hf-ink); min-width: 0; overflow-wrap: anywhere; }
.sale-order-block__charges { display: grid; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--hf-border); font-size: 14px; }
.sale-order-block__charge { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
.sale-order-block__charge dt { color: var(--hf-muted); }
.sale-order-block__charge dd { color: var(--hf-ink); }
.sale-order-block__support { margin-top: -4px; }
.sale-order-block__charge--total dt, .sale-order-block__charge--total dd { color: var(--hf-heading); font-weight: 600; }
.sale-order-block__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--hf-border); }
.sale-order-block__shortage { flex: 1 1 100%; font-size: 13px; font-weight: 600; color: var(--hf-warning); }
@media (max-width: 639px) {
  .sale-order-block__row { grid-template-columns: 1fr; }
  .sale-order-block__actions > * { flex: 1 1 100%; justify-content: center; }
}
</style>
