<script setup lang="ts">
/**
 * Label actions from the «Pedidos» row menu (design 04): a row only carries the summary
 * (`order.shipment`, `actions`), so «Generar guía…» and «Conciliar…» load the sale detail (same
 * query as the detail page, so both stay in sync) and open the same dialogs as the order block.
 * Slice 6: «Pedir recolección…» and «Cancelar guía…» open the same dialogs too, for the newest label.
 */
import { computed, ref, watch } from 'vue'
import { useSaleDetail } from '@/features/POS/sales/composables/useSaleDetail'
import type { OrderRowLabelAction } from '../interfaces/orders.types'
import { readOrderDetail } from '../utils/orderFormat'
import { currentShipment, hasActiveShipment } from '../utils/shipmentFormat'
import { usePosOrderPermissions } from '@/features/shipping/pos-order/composables/usePosOrderPermissions'
import LabelPurchaseDialog from './LabelPurchaseDialog.vue'
import OrderReselectDialog from './OrderReselectDialog.vue'
import PickupRequestDialog from './PickupRequestDialog.vue'
import ShipmentCancelDialog from './ShipmentCancelDialog.vue'
import ShipmentReconcileDialog from './ShipmentReconcileDialog.vue'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
declare const useToast: () => { add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void }

const props = defineProps<{
  open: boolean
  saleId: string
  action: OrderRowLabelAction
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; 'collect-balance': [] }>()

const { sale, isError } = useSaleDetail(computed(() => props.saleId))
const permissions = usePosOrderPermissions()
const order = computed(() => readOrderDetail(sale.value))
const shipment = computed(() => currentShipment(order.value?.shipments))
const reselectOpen = ref(false)
/** «Conciliar» from the purchase dialog after a 202 (backend `reconcile` action only). */
const reconcileOpen = ref(false)
const toast = useToast()

watch(isError, (failed) => {
  if (!failed || !props.open) return
  toast.add({ title: 'No se pudo abrir el pedido', description: 'Intenta de nuevo desde el detalle de la venta.', color: 'error' })
  emit('update:open', false)
})

const canReselect = computed(
  () =>
    !!sale.value &&
    sale.value.status === 'CONFIRMED' &&
    order.value?.deliveryMethod === 'CARRIER' &&
    !!order.value.shipping &&
    !hasActiveShipment(order.value.shipments) &&
    permissions.canCreateShipment.value &&
    permissions.canUseOrders.value,
)

const purchaseSale = computed(() => {
  const value = sale.value as { id: string; customer?: { id?: string } | null; order?: unknown } | undefined
  return value ? { id: value.id, customer: value.customer ?? null, order: value.order } : null
})
const reselectSale = computed(() => {
  const value = sale.value as { id: string; totalCents?: number; shippingChargeCents?: number | null; order?: unknown } | undefined
  return value ? { id: value.id, totalCents: value.totalCents ?? null, shippingChargeCents: value.shippingChargeCents ?? null, order: value.order } : null
})

function update(open: boolean) {
  emit('update:open', open)
}
</script>

<template>
  <LabelPurchaseDialog
    v-if="action === 'buy_label'"
    :open="open && !isError"
    :sale="purchaseSale"
    :can-reselect="canReselect"
    :portal-class="portalClass"
    @update:open="update"
    @collect-balance="emit('collect-balance')"
    @reselect="reselectOpen = true"
    @reconcile="reconcileOpen = true"
  />
  <ShipmentReconcileDialog
    v-if="action === 'buy_label' && shipment && reconcileOpen"
    v-model:open="reconcileOpen"
    :sale-id="saleId"
    :shipment="shipment"
    :portal-class="portalClass"
  />
  <ShipmentReconcileDialog
    v-if="action === 'reconcile'"
    :open="open && !isError"
    :sale-id="saleId"
    :shipment="shipment"
    :portal-class="portalClass"
    @update:open="update"
  />
  <ShipmentCancelDialog
    v-if="action === 'cancel_label' && shipment"
    :open="open && !isError"
    :sale-id="saleId"
    :shipment="shipment"
    :portal-class="portalClass"
    @update:open="update"
  />
  <PickupRequestDialog
    v-if="action === 'request_pickup' && shipment"
    :open="open && !isError"
    :sale-id="saleId"
    :shipment="shipment"
    :shipping="order?.shipping ?? null"
    :portal-class="portalClass"
    @update:open="update"
  />
  <OrderReselectDialog
    v-if="reselectSale && (canReselect || reselectOpen)"
    v-model:open="reselectOpen"
    :sale="reselectSale"
    :portal-class="portalClass"
  />
</template>
