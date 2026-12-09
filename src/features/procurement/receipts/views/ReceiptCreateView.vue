<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import { usePurchaseOrder } from '@/features/procurement/purchase-orders/composables/usePurchaseOrders'
import { acceptsReceipts, statusLabels } from '@/features/procurement/purchase-orders/utils/order-presentation'
import { useGoodsReceiptCommands } from '../composables/useGoodsReceiptCommands'
import { useReceivingSettings } from '../composables/useGoodsReceipts'
import type { CreateReceiptInput, GoodsReceipt } from '../interfaces/goods-receipt.types'
import { receiptCommandMessage } from '../utils/receipt-errors'
import { RECEIPT_FORM_ID } from '../utils/receipt-form'
import ReceiptForm from '../components/ReceiptForm.vue'
import '@/features/procurement/purchase-orders/styles/purchase-orders-visual.css'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const context = computed(() => {
  const canReadProduct = auth.userCan('read', 'Product')
  const canReadSupplier = auth.userCan('read', 'ProcurementSupplier')
  return { userId: auth.user?.id ?? '', tenantId: auth.currentTenantId, ready: auth.authPhase === 'authenticated' && auth.permissionsLoaded,
    canCreate: auth.userCan('create', 'ProcurementGoodsReceipt'), canReadProduct, canReadSupplier,
    canReadOrder: auth.userCan('read', 'ProcurementPurchaseOrder'), canReadReceipts: auth.userCan('read', 'ProcurementGoodsReceipt'),
    canReadSettings: auth.userCan('read', 'ProcurementReceivingSettings') }
})
// Handoff 69 §8: ?orden=<id> receives that purchase order; without it the same form is a direct purchase.
const orderId = computed(() => typeof route.query.orden === 'string' && route.query.orden ? route.query.orden : null)
const orderQuery = usePurchaseOrder(orderId, () => ({ ...context.value, canRead: context.value.canReadOrder }))
const order = orderQuery.order
const settings = useReceivingSettings(() => ({ ...context.value, canRead: context.value.canReadSettings })).settings
const commands = useGoodsReceiptCommands(() => ({ ...context.value, canReverse: false, canUpdatePayment: false, canUpdateSettings: false }))
const { isPending, hasUncertainResult } = commands
const locked = computed(() => isPending.value || hasUncertainResult.value)
const message = computed(() => receiptCommandMessage(commands.error.value, hasUncertainResult.value, 'create'))
const created = shallowRef<GoodsReceipt | null>(null)
const dirty = shallowRef(false)
const formKey = shallowRef(0)
const title = computed(() => orderId.value ? 'Recibir mercancía' : 'Compra directa')
const blocked = computed(() => {
  const c = context.value
  if (!c.ready || !c.canCreate) return 'No tienes permiso para recibir mercancía en esta sucursal.'
  if (orderId.value && !c.canReadOrder) return 'Para recibir una orden necesitas permiso para ver las órdenes de compra.'
  if (orderId.value && order.value && !acceptsReceipts(order.value.status))
    return `Esta orden está «${statusLabels[order.value.status].toLowerCase()}» y ya no admite recepciones.`
  return ''
})
const ready = computed(() => !blocked.value && (!orderId.value || Boolean(order.value)))
const description = computed(() => order.value
  ? `Orden de ${order.value.supplierDisplaySnapshot?.displayName || 'proveedor'}. Se precargaron los productos pendientes; ajusta lo que llegó realmente.`
  : 'Registra mercancía que llegó sin orden de compra. Suma al inventario y actualiza el costo según la política.')

async function submit(input: CreateReceiptInput) {
  const outcome = await commands.create(input)
  if (outcome.status === 'applied' && outcome.kind === 'create') { created.value = outcome.receipt; dirty.value = false }
}
async function retry() {
  const outcome = await commands.retry()
  if (outcome.status === 'applied' && outcome.kind === 'create') { created.value = outcome.receipt; dirty.value = false }
}
// A session or branch change drops the success card of the old branch and starts a clean form.
watch(() => [context.value.userId, context.value.tenantId, context.value.ready], () => {
  created.value = null; dirty.value = false; formKey.value++
}, { flush: 'sync' })
function another() { created.value = null; commands.clearFeedback(); dirty.value = false; formKey.value++ }
function viewReceipt() { if (created.value) void router.push({ path: '/procurement/receipts', query: { recepcion: created.value.id } }) }
function back() { void router.push(orderId.value ? '/procurement/purchase-orders' : '/procurement/receipts') }
// A command in flight cannot be left mid-way; unsaved lines ask first and hold the tab close.
onBeforeRouteLeave(() => !locked.value)
useLeaveGuard(() => dirty.value || locked.value, { description: 'Tienes una recepción sin registrar. Si sales ahora, se pierde lo capturado.' })
</script>

<template>
  <div class="hf-theme hf-ui purchase-orders-page md:px-10">
    <header class="hf-page-header"><h1 class="hf-page-title">{{ title }}</h1></header>
    <!-- The success card wins: the refresh after a receipt that completes the order re-reads it as RECEIVED or CLOSED. -->
    <template v-if="created">
      <UCard data-testid="receipt-created" class="hf-table-surface">
        <p role="status" class="order-notice">Recepción {{ created.folio }} registrada. La mercancía ya se sumó al inventario.</p>
        <div class="order-actions">
          <UButton v-if="context.canReadReceipts" type="button" data-testid="view-created-receipt" class="hf-primary-control" @click="viewReceipt">Ver recepción</UButton>
          <UButton v-if="orderId" type="button" color="neutral" variant="outline" @click="back">Volver a las órdenes</UButton>
          <UButton v-else type="button" color="neutral" variant="outline" data-testid="another-receipt" @click="another">Registrar otra compra</UButton>
        </div>
      </UCard>
    </template>
    <p v-else-if="blocked" data-testid="receipt-blocked" role="status" class="order-warning">{{ blocked }}</p>
    <template v-else>
      <p v-if="orderId && orderQuery.isLoading.value" role="status">Consultando orden…</p>
      <p v-else-if="orderId && orderQuery.error.value" role="alert" class="order-warning">No se pudo consultar la orden. <UButton type="button" color="neutral" variant="outline" @click="orderQuery.refresh">Reintentar</UButton></p>
      <UCard v-if="ready" class="hf-table-surface w-full min-w-0">
        <p class="order-hint receipt-description">{{ description }}</p>
        <p v-if="!context.canReadSupplier && !orderId" role="status" class="order-warning">Para elegir el proveedor necesitas permiso para ver proveedores.</p>
        <ReceiptForm :key="formKey" :order="order" :context="context" :settings="settings" :disabled="locked" @submit="submit" @dirty="dirty = $event" />
        <div v-if="message" data-testid="receipt-create-error" role="alert" class="order-warning">{{ message }}</div>
        <div class="order-actions receipt-footer">
          <UButton type="button" color="neutral" variant="outline" :disabled="locked" @click="back">Cancelar</UButton>
          <button v-if="hasUncertainResult" type="button" data-testid="retry-receipt" class="hf-primary-control" :disabled="isPending" @click="retry">Reintentar</button>
          <button v-else type="submit" :form="RECEIPT_FORM_ID" data-testid="submit-receipt" class="hf-primary-control" :disabled="isPending"><UIcon name="i-lucide-package-check" aria-hidden="true" />{{ isPending ? 'Registrando…' : 'Registrar recepción' }}</button>
        </div>
      </UCard>
    </template>
  </div>
</template>

<style scoped>
.receipt-description { margin-bottom: 16px; }
.receipt-footer { justify-content: flex-end; margin-top: 16px; }
</style>
