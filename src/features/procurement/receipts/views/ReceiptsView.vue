<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { confirmLeave, useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import { useGoodsReceipts } from '../composables/useGoodsReceipts'
import { useReceiptsWorkspace } from '../composables/useReceiptsWorkspace'
import type { GoodsReceiptSummary, PaymentStatus } from '../interfaces/goods-receipt.types'
import ReceiptList from '../components/ReceiptList.vue'
import ReceiptDetail from '../components/ReceiptDetail.vue'
import ReceiptDetailHeader from '../components/ReceiptDetailHeader.vue'
import ReceiptPaymentFields from '../components/ReceiptPaymentFields.vue'
import ReceivingSettingsForm from '../components/ReceivingSettingsForm.vue'
import { formatDay } from '../utils/receipt-presentation'
import { paymentFilterItems, receiptPaymentState } from '../utils/receipt-payment-state'
import { focusDetailTitle } from '@/features/procurement/purchase-orders/utils/detail-focus'
import '@/features/procurement/purchase-orders/styles/purchase-orders-visual.css'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const context = computed(() => {
  const canRead = auth.userCan('read', 'ProcurementGoodsReceipt')
  const canReadSettings = auth.userCan('read', 'ProcurementReceivingSettings')
  return { userId: auth.user?.id ?? '', tenantId: auth.currentTenantId, ready: auth.authPhase === 'authenticated' && auth.permissionsLoaded,
    canRead, canCreate: auth.userCan('create', 'ProcurementGoodsReceipt'),
    canReverse: canRead && auth.userCan('create', 'ProcurementGoodsReceiptReversal'),
    canUpdatePayment: canRead && auth.userCan('update', 'ProcurementGoodsReceipt'),
    canReadSettings, canUpdateSettings: canReadSettings && auth.userCan('update', 'ProcurementReceivingSettings') }
})
const list = useGoodsReceipts(context)
const { paymentStatus, items, hasNext, hasPrevious, isLoading, isFetching, error } = list
// The open receipt lives in the URL (?recepcion=<id>), so the kardex and the order can link to it.
const selectedId = computed(() => typeof route.query.recepcion === 'string' && route.query.recepcion ? route.query.recepcion : null)
const workspace = useReceiptsWorkspace(context, selectedId)
const { receipt, settings, notice, dialog, reason, paymentStatus: newPayment, dueDate, settingsDirty, locked, message, consumed, rejected, canReverse, canChangePayment, paymentChanged, commands } = workspace
const { isPending, hasUncertainResult } = commands
const detailLoading = workspace.detail.isLoading
const detailError = workspace.detail.error
const detailOpen = computed({ get: () => selectedId.value !== null, set: value => { if (!value && !locked.value) closeDetail() } })
function openReceipt(row: Pick<GoodsReceiptSummary, 'id'>) { void router.push({ query: { ...route.query, recepcion: row.id } }) }
function closeDetail() { const { recepcion: _, ...rest } = route.query; void router.push({ query: rest }) }
const modalOpen = computed({ get: () => dialog.value === 'reverse' || dialog.value === 'payment', set: value => { if (!value) workspace.dismiss() } })
// Unsaved settings ask before the slideover closes, like any editor.
const settingsOpen = computed({ get: () => dialog.value === 'settings', set: value => { if (!value) void closeSettings() } })
async function closeSettings() {
  if (locked.value || (settingsDirty.value && !(await confirmLeave()))) return
  settingsDirty.value = false
  workspace.dismiss()
}
const paymentItems = paymentFilterItems
const paymentFilter = computed({ get: () => paymentStatus.value ?? 'ALL', set: value => { paymentStatus.value = value === 'ALL' ? undefined : value as PaymentStatus } })
const filtered = computed(() => Boolean(paymentStatus.value))
function goCreate() { void router.push('/procurement/receipts/nueva') }
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
// Report 7.4: the one primary of the detail, for an owed receipt; on the phone it rides the sticky bar.
const showRegisterPayment = computed(() => canChangePayment.value && Boolean(receipt.value && receiptPaymentState(receipt.value).owes))
// The payment dialog keeps the words of what opened it: «Registrar pago…» or «Cambiar pago…» (report 7.10).
const paymentTitle = shallowRef('Cambiar pago')
function openPayment(register: boolean) {
  paymentTitle.value = register ? 'Registrar pago' : 'Cambiar pago'
  workspace.open('payment', register ? 'PAID' : undefined)
}
const modalTitle = computed(() => dialog.value === 'reverse' ? 'Revertir recepción' : paymentTitle.value)
const reverseDescription = 'Se restará del inventario todo lo que entró con esta recepción, incluidos sus lotes, y la orden recalculará lo pendiente. El costo de los productos no se revierte: queda como lo dejó esta recepción.'
useLeaveGuard(() => locked.value || settingsDirty.value)
</script>

<template>
  <div class="hf-theme hf-ui purchase-orders-page md:px-10">
    <header class="hf-page-header"><h1 class="hf-page-title">Recepciones de compra</h1></header>
    <p v-if="notice && !detailOpen" data-testid="receipts-notice" role="status" class="order-notice">{{ notice }}</p>
    <p v-if="message && dialog === null && !detailOpen" role="alert" class="order-warning">{{ message }}</p>
    <p v-if="!context.ready || !context.canRead" role="status">No tienes acceso a las recepciones de esta sucursal.</p>
    <UCard v-else :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm" aria-label="Recepciones de compra">
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <ReceiptList :items="items" :loading="isLoading" :fetching="isFetching" :error="!!error" :filtered="filtered" :can-create="context.canCreate" :active-filter-count="filtered ? 1 : 0" @refresh="list.refresh" @open="openReceipt" @create="goCreate" @clear-filters="paymentFilter = 'ALL'">
          <template #filters><ToolbarSelectFilter v-model="paymentFilter" :items="paymentItems" label="Pago" portal-class="hf-theme hf-ui purchase-orders-portal" test-id="receipt-payment-filter" /></template>
          <template #actions>
            <!-- Report 7.17: on the phone both actions share the row in equal columns, no gap on the left. -->
            <UButton v-if="context.canReadSettings" data-testid="open-receiving-settings" type="button" color="neutral" variant="outline" icon="i-lucide-settings" class="max-md:flex-1 max-md:justify-center" :disabled="locked" @click="workspace.open('settings')">Configuración</UButton>
            <UButton v-if="context.canCreate" data-testid="create-direct-purchase" class="hf-primary-control max-md:flex-1 max-md:justify-center" icon="i-lucide-plus" @click="goCreate">Compra directa</UButton>
          </template>
        </ReceiptList>
        <div v-if="hasNext || hasPrevious" class="order-pagination" aria-label="Páginas de recepciones"><UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || isFetching" @click="list.back">Anterior</UButton><UButton type="button" color="neutral" variant="outline" :disabled="!hasNext || isFetching" @click="list.next">Siguiente</UButton></div>
      </div>
    </UCard>
    <USlideover v-model:open="detailOpen" :content="{ onOpenAutoFocus: focusDetailTitle }" :title="receipt ? `Recepción ${receipt.folio}` : 'Recepción'" description="Detalle de la mercancía recibida, su costo y su pago." :dismissible="!locked" :ui="{ content: 'hf-theme hf-ui hf-form-overlay purchase-orders-portal max-w-3xl' }">
      <template #content>
        <div class="order-shell">
          <ReceiptDetailHeader :receipt="receipt" :can-change-payment="canChangePayment" :can-reverse="canReverse" :disabled="locked" :mobile="mobile"
            @register-payment="openPayment(true)" @payment="openPayment(false)" @reverse="workspace.open('reverse')" @close="closeDetail" />
          <div class="order-body">
            <p v-if="notice" data-testid="receipt-notice" role="status" class="order-notice">{{ notice }}</p>
            <p v-if="detailLoading && !receipt" role="status">Consultando recepción…</p>
            <p v-else-if="detailError && !receipt" role="alert" class="order-warning">No se pudo consultar la recepción. <UButton type="button" color="neutral" variant="outline" @click="workspace.detail.refresh">Reintentar</UButton></p>
            <ReceiptDetail v-if="receipt" :receipt="receipt" />
          </div>
          <div v-if="mobile && showRegisterPayment" class="order-action-bar">
            <button type="button" data-testid="register-payment" class="hf-primary-control" :disabled="locked" @click="openPayment(true)"><UIcon name="i-lucide-wallet" aria-hidden="true" />Registrar pago…</button>
          </div>
        </div>
      </template>
    </USlideover>
    <UModal v-model:open="modalOpen" :title="modalTitle" :description="dialog === 'reverse' ? reverseDescription : 'No hay pagos parciales: la recepción queda pagada o por pagar completa.'" :dismissible="!locked" :close="locked ? false : { class: 'size-11 justify-center' }" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal' }">
      <template #body>
        <!-- Report N6: the reason is required, and while it is empty the disabled confirmation says why. -->
        <label v-if="dialog === 'reverse'" data-testid="reverse-reason-field" class="order-field">Motivo (obligatorio)
          <textarea v-model="reason" data-testid="reverse-reason" rows="3" required aria-required="true" placeholder="Ej. Se registró con la factura equivocada" :disabled="locked" />
          <span v-if="!reason.trim()" id="reverse-reason-hint" data-testid="reverse-reason-hint" class="order-hint">Escribe el motivo para poder revertir.</span>
        </label>
        <template v-else>
          <ReceiptPaymentFields v-model:status="newPayment" v-model:due-date="dueDate" id-prefix="change" :amount-cents="receipt?.totals.totalCents" :disabled="locked" />
          <!-- §3.3: PAID always clears the due date on the server. -->
          <p v-if="newPayment === 'PAID' && receipt?.payment.dueDate" data-testid="change-paid-clears" class="order-hint">Al marcarla pagada se borra la fecha de vencimiento ({{ formatDay(receipt.payment.dueDate) }}).</p>
        </template>
        <div v-if="message" data-testid="receipt-command-error" role="alert" class="order-warning">
          {{ message }}
          <ul v-if="consumed.length" class="receipt-consumed"><li v-for="item in consumed" :key="item">{{ item }}</li></ul>
        </div>
      </template>
      <!-- System «Pie de diálogo»: right-aligned, Cancelar outline then the confirmation; stacked full width on phones. -->
      <template #footer>
        <div class="order-dialog-footer">
          <UButton type="button" data-testid="cancel-receipt-command" color="neutral" variant="outline" :disabled="locked" @click="workspace.dismiss">Cancelar</UButton>
          <button v-if="hasUncertainResult" type="button" data-testid="retry-receipt-command" class="hf-primary-control" :disabled="isPending" @click="workspace.retry">Reintentar</button>
          <button v-else-if="dialog === 'reverse'" type="button" data-testid="confirm-reverse" class="hf-primary-control order-confirm-danger" :disabled="isPending || rejected || !reason.trim()" :aria-describedby="reason.trim() ? undefined : 'reverse-reason-hint'" @click="workspace.confirmReverse"><UIcon name="i-lucide-undo-2" aria-hidden="true" />Sí, revertir</button>
          <button v-else type="button" data-testid="confirm-payment" class="hf-primary-control" :disabled="isPending || rejected || !newPayment || !paymentChanged" @click="workspace.confirmPayment">Guardar pago</button>
        </div>
      </template>
    </UModal>
    <USlideover v-model:open="settingsOpen" title="Configuración de recepciones" description="Folio, sobre-recepción y política de costo de esta sucursal." :dismissible="!locked" :ui="{ content: 'hf-theme hf-ui hf-form-overlay purchase-orders-portal max-w-2xl' }">
      <template #body>
        <div v-if="message" role="alert" class="order-warning">{{ message }}<UButton v-if="hasUncertainResult" type="button" color="neutral" variant="outline" :disabled="isPending" @click="workspace.retry">Reintentar</UButton></div>
        <p v-if="!settings" role="status">Consultando configuración…</p>
        <ReceivingSettingsForm v-else :key="settings.version" :settings="settings" :can-update="context.canUpdateSettings" :disabled="locked" @save="workspace.saveSettings" @dirty="settingsDirty = $event" />
      </template>
    </USlideover>
  </div>
</template>

<style scoped>
.receipt-consumed { margin-top: 8px; padding-left: 20px; list-style: disc; }
</style>
