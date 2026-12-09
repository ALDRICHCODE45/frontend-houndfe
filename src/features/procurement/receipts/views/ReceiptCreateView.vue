<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import { usePurchaseOrder } from '@/features/procurement/purchase-orders/composables/usePurchaseOrders'
import { acceptsReceipts, statusLabels, statusTones } from '@/features/procurement/purchase-orders/utils/order-presentation'
import { useGoodsReceiptCommands } from '../composables/useGoodsReceiptCommands'
import { useGoodsReceipt, useReceivingSettings } from '../composables/useGoodsReceipts'
import { useReceiptBulkProducts } from '../composables/useReceiptBulkProducts'
import type { CreateReceiptInput, GoodsReceipt } from '../interfaces/goods-receipt.types'
import { receiptCommandMessage } from '../utils/receipt-errors'
import { RECEIPT_FORM_ID } from '../utils/receipt-form'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import ReceiptCreated from '../components/ReceiptCreated.vue'
import ReceiptForm from '../components/ReceiptForm.vue'
import '@/features/procurement/purchase-orders/styles/purchase-orders-visual.css'
import '../styles/receipt-checklist.css'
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
// Handoff 73 §10.1: products of the order sold in bulk are received in kg; the form opens once this is known.
// Resolved once per open form; only another session or branch (where the form restarts anyway) reads it again.
const bulk = useReceiptBulkProducts(order, () => context.value.canReadProduct, () => `${context.value.userId}|${context.value.tenantId}`)
const settings = useReceivingSettings(() => ({ ...context.value, canRead: context.value.canReadSettings })).settings
const commands = useGoodsReceiptCommands(() => ({ ...context.value, canReverse: false, canUpdatePayment: false, canUpdateSettings: false }))
const { isPending, hasUncertainResult } = commands
const locked = computed(() => isPending.value || hasUncertainResult.value)
const message = computed(() => receiptCommandMessage(commands.error.value, hasUncertainResult.value, 'create'))
const created = shallowRef<GoodsReceipt | null>(null)
// Report 7.6: once registered, the URL carries ?recepcion=<id> (router.replace), so a reload shows the success panel
// again, read from the server, and never a fresh form that could register the same goods twice.
const registeredId = computed(() => typeof route.query.recepcion === 'string' && route.query.recepcion ? route.query.recepcion : null)
const registered = useGoodsReceipt(() => created.value ? null : registeredId.value, () => ({ ...context.value, canRead: context.value.canReadReceipts }))
const shown = computed(() => created.value ?? registered.receipt.value)
const dirty = shallowRef(false)
const formKey = shallowRef(0)
const title = computed(() => shown.value ? `Recepción ${shown.value.folio}` : registeredId.value ? 'Recepción registrada' : orderId.value ? 'Recibir mercancía' : 'Compra directa')
// Design 01 header meta: supplier and branch of the order, or «sin orden de compra».
const meta = computed(() => {
  if (!orderId.value) return 'Sin orden de compra'
  const current = order.value
  if (!current) return 'Orden de compra'
  return [current.supplierDisplaySnapshot?.displayName || 'Proveedor de la orden', current.locationSnapshot?.tenantName].filter(Boolean).join(' · ')
})
const blocked = computed(() => {
  const c = context.value
  if (!c.ready || !c.canCreate) return 'No tienes permiso para recibir mercancía en esta sucursal.'
  if (orderId.value && !c.canReadOrder) return 'Para recibir una orden necesitas permiso para ver las órdenes de compra.'
  if (orderId.value && order.value && !acceptsReceipts(order.value.status))
    return `Esta orden está «${statusLabels[order.value.status].toLowerCase()}» y ya no admite recepciones.`
  return ''
})
const ready = computed(() => !blocked.value && (!orderId.value || (Boolean(order.value) && bulk.settled.value)))

function done(receipt: GoodsReceipt) {
  created.value = receipt; dirty.value = false
  void router.replace({ query: { ...route.query, recepcion: receipt.id } })
}
async function submit(input: CreateReceiptInput) {
  if (registeredId.value) return
  const outcome = await commands.create(input)
  if (outcome.status === 'applied' && outcome.kind === 'create') done(outcome.receipt)
}
async function retry() {
  const outcome = await commands.retry()
  if (outcome.status === 'applied' && outcome.kind === 'create') done(outcome.receipt)
}
function dropRegistered() {
  if (!registeredId.value) return
  void router.replace({ query: Object.fromEntries(Object.entries(route.query).filter(([key]) => key !== 'recepcion')) })
}
// A session or branch change drops the success card of the old branch and starts a clean form.
watch(() => [context.value.userId, context.value.tenantId, context.value.ready], () => {
  created.value = null; dirty.value = false; formKey.value++; dropRegistered()
}, { flush: 'sync' })
function another() { created.value = null; commands.clearFeedback(); dirty.value = false; formKey.value++; dropRegistered() }
function viewReceipt() { if (shown.value) void router.push({ path: '/procurement/receipts', query: { recepcion: shown.value.id } }) }
function back() { void router.push(orderId.value ? '/procurement/purchase-orders' : '/procurement/receipts') }
// A command in flight cannot be left mid-way; unsaved lines ask first and hold the tab close.
onBeforeRouteLeave(() => !locked.value)
useLeaveGuard(() => dirty.value || locked.value, { description: 'Tienes una recepción sin registrar. Si sales ahora, se pierde lo capturado.' })
</script>

<template>
  <DetailPageFrame scroll-testid="receipt-scroll" class="hf-theme hf-ui purchase-orders-portal rc-page">
    <template #header>
      <header class="rc-header">
        <div class="rc-header-text">
          <div class="rc-header-meta">
            <StatusBadge v-if="order" :label="statusLabels[order.status]" :tone="statusTones[order.status]" />
            <span>{{ meta }}</span>
          </div>
          <div class="rc-header-title">
            <h1>{{ title }}</h1>
            <small v-if="order?.note && !registeredId && !created">{{ order.note }}</small>
          </div>
        </div>
        <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-x" class="min-h-11 min-w-11" :aria-label="created || registeredId ? 'Cerrar' : 'Cerrar sin registrar'" :disabled="locked" @click="back" />
      </header>
    </template>
    <div class="rc-content">
      <!-- The success card wins: the refresh after a receipt that completes the order re-reads it as RECEIVED or CLOSED. -->
      <div v-if="shown" class="rc-state">
        <ReceiptCreated :receipt="shown" :can-view="context.canReadReceipts" :from-order="Boolean(orderId)" @view="viewReceipt" @back="back" @another="another" />
      </div>
      <!-- Reloaded after registering: never the form again. While it loads, or without read permission, say so. -->
      <div v-else-if="registeredId" class="rc-state">
        <p v-if="registered.isLoading.value" role="status">Consultando la recepción…</p>
        <div v-else data-testid="receipt-already-registered" role="status" class="rc-created">
          <p>Esta recepción ya se registró{{ registered.error.value ? ', pero no se pudo consultar su detalle' : '' }}. Para recibir más mercancía, empieza una recepción nueva.</p>
          <div class="order-actions rc-done-actions">
            <UButton type="button" color="neutral" variant="outline" @click="back">{{ orderId ? 'Volver a las órdenes' : 'Volver a las recepciones' }}</UButton>
            <UButton v-if="!orderId" type="button" data-testid="another-receipt" class="hf-primary-control" @click="another">Registrar otra compra</UButton>
          </div>
        </div>
      </div>
      <div v-else-if="blocked" class="rc-state"><p data-testid="receipt-blocked" role="status" class="order-warning">{{ blocked }}</p></div>
      <template v-else>
        <div v-if="(orderId && (orderQuery.isLoading.value || orderQuery.error.value || (order && !bulk.settled.value))) || (!context.canReadSupplier && !orderId)" class="rc-state">
          <p v-if="orderId && orderQuery.isLoading.value" role="status">Consultando orden…</p>
          <p v-else-if="orderId && order && !bulk.settled.value" role="status">Consultando productos…</p>
          <p v-else-if="orderId && orderQuery.error.value" role="alert" class="order-warning">No se pudo consultar la orden. <UButton type="button" color="neutral" variant="outline" @click="orderQuery.refresh">Reintentar</UButton></p>
          <p v-if="!context.canReadSupplier && !orderId" role="status" class="order-warning">Para elegir el proveedor necesitas permiso para ver proveedores.</p>
        </div>
        <ReceiptForm v-if="ready" :key="formKey" :order="order" :context="context" :settings="settings" :bulk-products="bulk.bulkProducts.value" :disabled="locked" @submit="submit" @dirty="dirty = $event">
          <template #actions="{ mobile }">
            <div class="rc-actions">
              <div v-if="message" data-testid="receipt-create-error" role="alert" class="order-warning rc-actions-error">{{ message }}</div>
              <UButton type="button" color="neutral" variant="outline" :disabled="locked" @click="back">Cancelar</UButton>
              <button v-if="hasUncertainResult" type="button" data-testid="retry-receipt" class="hf-primary-control" :disabled="isPending" @click="retry">Reintentar</button>
              <button v-else type="submit" :form="RECEIPT_FORM_ID" data-testid="submit-receipt" class="hf-primary-control" :disabled="isPending"><UIcon name="i-lucide-package-check" aria-hidden="true" />{{ isPending ? 'Registrando…' : mobile ? 'Registrar' : 'Registrar recepción' }}</button>
            </div>
          </template>
        </ReceiptForm>
      </template>
    </div>
  </DetailPageFrame>
</template>
