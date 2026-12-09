<script setup lang="ts">
import { computed, getCurrentInstance, useTemplateRef, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { usePurchaseOrders } from '../composables/usePurchaseOrders'
import { ORDER_LEAVE_COPY, usePurchaseOrderWorkspace } from '../composables/usePurchaseOrderWorkspace'
import { usePurchaseOrderDocuments } from '../composables/usePurchaseOrderDocuments'
import { useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import PurchaseOrderList from '../components/PurchaseOrderList.vue'
import PurchaseOrderDetailHeader from '../components/PurchaseOrderDetailHeader.vue'
import PurchaseOrderEditorFooter from '../components/PurchaseOrderEditorFooter.vue'
import PurchaseOrderForm from '../components/PurchaseOrderForm.vue'
import PurchaseOrderReadonly from '../components/PurchaseOrderReadonly.vue'
import PurchaseOrderSummary from '../components/PurchaseOrderSummary.vue'
import OrderCloseShortfall from '../components/OrderCloseShortfall.vue'
import PurchaseOrderReceipts from '@/features/procurement/receipts/components/PurchaseOrderReceipts.vue'
import type { PurchaseOrderStatus, PurchaseOrderSummary as OrderRow } from '../interfaces/purchase-order.types'
import { buildChecklist, ORDER_FORM_ID } from '../utils/order-checklist'
import { orderHeaderActions, receivable } from '../utils/order-presentation'
import { focusDetailTitle } from '../utils/detail-focus'
import '../styles/purchase-orders-visual.css'
const auth = useAuthStore()
const context = computed(() => {
  const canRead = auth.userCan('read', 'ProcurementPurchaseOrder')
  const canReadSupplier = auth.userCan('read', 'ProcurementSupplier')
  const canReadProduct = auth.userCan('read', 'Product')
  return { userId: auth.user?.id ?? '', tenantId: auth.currentTenantId, ready: auth.authPhase === 'authenticated' && auth.permissionsLoaded,
    canRead, canReadSupplier, canReadProduct,
    canCreate: canRead && auth.userCan('create', 'ProcurementPurchaseOrder') && canReadSupplier && canReadProduct,
    canUpdate: canRead && auth.userCan('update', 'ProcurementPurchaseOrder'),
    canDelete: canRead && auth.userCan('delete', 'ProcurementPurchaseOrder'),
    canConfirm: canRead && auth.userCan('create', 'ProcurementOrderConfirmation'),
    canCancel: canRead && auth.userCan('create', 'ProcurementOrderCancellation'),
    // Handoff 69: receiving opens the receipt form; closing ends what is pending; receipts are read on the order.
    canReceive: canRead && auth.userCan('create', 'ProcurementGoodsReceipt'),
    canClose: canRead && auth.userCan('create', 'ProcurementOrderClosure'),
    canReadReceipts: auth.userCan('read', 'ProcurementGoodsReceipt') }
})
const list = usePurchaseOrders(context)
const { search, status, items, hasNext, hasPrevious, isLoading, isFetching, error } = list
const header = useTemplateRef<InstanceType<typeof PurchaseOrderDetailHeader>>('header')
const workspace = usePurchaseOrderWorkspace(context, list.refresh, () => header.value?.focusTarget() ?? null)
const { commands, selected, open, editorOpen, deleteOpen, dirty, formKey, detailLoading, detailError, deleteTarget, notice, locked, message, conflict, deleteRejected, canSave, transition, transitionOpen, transitionRejected, canConfirm, canCancel, canClose, closeReason, closeScope, closeLineIds, closableLines, transitionStale } = workspace
const documents = usePurchaseOrderDocuments(context)
const { emailTarget, sending, downloading } = documents
// Feedback about a document belongs to the order it was asked for.
watch(() => selected.value?.id, () => documents.clearFeedback())
const emailOpen = computed({ get: () => emailTarget.value !== null, set: value => { if (!value) documents.cancelEmail() } })
const emailDescription = computed(() => `Se enviará la orden con el PDF adjunto al correo registrado de «${emailTarget.value?.supplierDisplaySnapshot?.displayName || 'el proveedor'}». Cada envío manda un correo nuevo, aunque ya se haya enviado antes.`)
// D29: a supplier without email is edited in its own screen, which opens it from this link.
const supplierLink = computed(() => {
  const id = emailTarget.value?.supplierId ?? emailTarget.value?.supplierDisplaySnapshot?.id
  return id ? `/procurement/suppliers?proveedor=${encodeURIComponent(id)}` : '/procurement/suppliers'
})
const appRouter = getCurrentInstance()?.appContext.config.globalProperties.$router
function openSupplier(event: MouseEvent) {
  if (!appRouter || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  void appRouter.push(supplierLink.value)
}
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
const statusItems = [{ label: 'Todas', value: 'ALL' }, { label: 'Borradores', value: 'DRAFT' }, { label: 'Confirmadas', value: 'CONFIRMED' },
  { label: 'Recibidas parcialmente', value: 'PARTIALLY_RECEIVED' }, { label: 'Recibidas', value: 'RECEIVED' }, { label: 'Cerradas con faltante', value: 'CLOSED' }, { label: 'Canceladas', value: 'CANCELLED' }]
const statusFilter = computed({ get: () => status.value ?? 'ALL', set: value => { status.value = value === 'ALL' ? undefined : value as PurchaseOrderStatus } })
// Confirm/cancel-only and read-only users open drafts without update permission (S7).
// Search or a status make an empty page a "sin resultados" instead of "nada todavía".
const filtered = computed(() => search.value.trim() !== '' || Boolean(status.value))
function clearFilters() { search.value = ''; statusFilter.value = 'ALL' }
const hasPages = computed(() => hasNext.value || hasPrevious.value)
const readOnlyDraft = computed(() => selected.value?.status === 'DRAFT' && !context.value.canUpdate)
const editorTitle = computed(() => !selected.value ? 'Nueva orden' : readOnlyDraft.value ? 'Ver borrador' : {
  DRAFT: 'Continuar borrador', CONFIRMED: 'Orden confirmada', PARTIALLY_RECEIVED: 'Orden recibida parcialmente', RECEIVED: 'Orden recibida',
  CLOSED: 'Orden cerrada con faltante', CANCELLED: 'Orden cancelada' }[selected.value.status])
// Handoff 69: the order itself never moves stock; its receipts do.
const statusDescriptions: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Puedes guardar datos incompletos y retomarlos después.',
  CONFIRMED: 'Proveedor, productos y costos quedaron congelados. Las existencias suben cuando registras la recepción de la mercancía.',
  PARTIALLY_RECEIVED: 'Ya se recibió parte de la mercancía. Recibe lo pendiente o cierra la orden con faltante.',
  RECEIVED: 'Se recibió toda la mercancía de esta orden.',
  CLOSED: 'La orden se cerró con faltante: lo que quedaba pendiente se canceló.',
  CANCELLED: 'Esta orden fue cancelada y ya no admite cambios.',
}
const editorDescription = computed(() => readOnlyDraft.value ? 'Solo lectura: no tienes permiso para editar este borrador.' : statusDescriptions[selected.value?.status ?? 'DRAFT'])
const showReceive = computed(() => Boolean(selected.value && receivable(selected.value.status) && context.value.canReceive))
const appRouterForReceive = getCurrentInstance()?.appContext.config.globalProperties.$router
// The receipt form is its own page (handoff 69 §8): it is long and shared with direct purchases.
function receive(order: Pick<OrderRow, 'id'>) {
  if (!context.value.canReceive || locked.value) return
  void appRouterForReceive?.push({ path: '/procurement/receipts/nueva', query: { orden: order.id } })
}
const transitionCopy = computed(() => ({
  confirm: { title: 'Confirmar orden', description: 'Se congelarán el proveedor, los productos y los costos de esta orden. No se modifican existencias, pagos ni deuda.', action: 'Sí, confirmar' },
  cancel: { title: 'Cancelar orden', description: 'La orden quedará en el historial como cancelada; la cancelación es definitiva y no se puede deshacer. No se modifican existencias, pagos ni deuda.', action: 'Sí, cancelar orden' },
  close: closeScope.value === 'lines'
    ? { title: 'Cerrar con faltante', description: 'Lo pendiente de los renglones que elijas se cancelará; la orden sigue abierta para lo demás. Si ya no queda nada pendiente, la orden se cierra.', action: 'Sí, cerrar renglones' }
    : { title: 'Cerrar con faltante', description: 'Lo que falta por recibir se cancelará y la orden ya no admitirá recepciones. Lo que ya se recibió se conserva en el inventario.', action: 'Sí, cerrar orden' },
}[transition.value ?? 'confirm']))
// §9.1: the whole order or only some of its pending lines.
const closeScopeItems = [{ label: 'Toda la orden', value: 'order' }, { label: 'Solo algunos renglones', value: 'lines' }]
const closeLineItems = computed(() => closableLines.value.map(line => ({ label: line.label, value: line.lineId })))
function pickCloseScope(value: string | string[] | null) { if (value === 'order' || value === 'lines') closeScope.value = value }
function pickCloseLines(value: string | string[] | null) { closeLineIds.value = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [] }
const closeIncomplete = computed(() => transition.value === 'close' && (!closeReason.value.trim() || (closeScope.value === 'lines' && !closeLineIds.value.length)))
const { isPending, hasUncertainResult } = commands
const editable = computed(() => !selected.value || (selected.value.status === 'DRAFT' && !readOnlyDraft.value))
const showConfirm = computed(() => selected.value?.status === 'DRAFT' && context.value.canConfirm)
const busy = computed(() => locked.value || detailLoading.value)
const pending = computed(() => selected.value ? buildChecklist(selected.value).length : 0)
const headerActions = computed(() => selected.value ? orderHeaderActions(selected.value.status, { canCancel: context.value.canCancel, canDelete: context.value.canDelete, cancelEnabled: canCancel.value, busy: busy.value || sending.value || downloading.value, canSendEmail: context.value.canConfirm, canClose: context.value.canClose, closeEnabled: canClose.value, canReceive: context.value.canReceive }) : [])
// Read-only drafts still confirm on mobile, so the bar stays for them even though nothing can be saved.
const footerVisible = computed(() => open.value && (editable.value || (mobile.value && Boolean(showConfirm.value))))
// The discard dialog names the draft by supplier, the first line of its note and its line count (COMPRAS-08).
const discardLabel = computed(() => {
  const target = deleteTarget.value
  if (!target) return ''
  const count = target.lineCount ?? target.lines?.length
  return [target.supplierDisplaySnapshot?.displayName || 'Sin proveedor', target.note?.split('\n')[0]?.trim(),
    count === undefined ? '' : `${count} ${count === 1 ? 'renglón' : 'renglones'}`].filter(Boolean).join(' · ')
})
function onHeaderAction(key: string) {
  if (key === 'cancel') workspace.requestTransition('cancel', header.value?.menuTrigger())
  else if (key === 'close') workspace.requestTransition('close', header.value?.menuTrigger())
  else if (key === 'receive' && selected.value) receive(selected.value)
  else if (key === 'discard' && selected.value) workspace.requestDelete(selected.value)
  else if (key === 'pdf' && selected.value) void documents.downloadPdf(selected.value)
  else if (key === 'email' && selected.value) documents.requestEmail(selected.value)
}
// A command in flight cannot be left mid-way; unsaved changes ask first and hold the tab close.
if (getCurrentInstance()?.appContext.config.globalProperties.$router) onBeforeRouteLeave(() => !locked.value)
useLeaveGuard(() => dirty.value || locked.value, ORDER_LEAVE_COPY)
</script>

<template>
  <div class="hf-theme hf-ui purchase-orders-page md:px-10">
    <header class="hf-page-header"><h1 class="hf-page-title">Órdenes de compra</h1></header>
    <p v-if="notice" role="status" class="order-notice">{{ notice }}</p>
    <p v-if="!context.ready || !context.canRead" role="status">No tienes acceso a las órdenes de compra de esta sucursal.</p>
    <UCard v-else :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm" aria-label="Órdenes de compra">
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <PurchaseOrderList v-model:search="search" :items="items" :loading="isLoading" :fetching="isFetching" :error="!!error" :can-edit="context.canUpdate" :can-delete="context.canDelete" :can-create="context.ready && context.canCreate" :filtered="filtered" :can-confirm="context.canConfirm" :can-cancel="context.canCancel" :can-receive="context.canReceive" :disabled="busy" :active-filter-count="status ? 1 : 0" @refresh="list.refresh" @open="(order, origin) => workspace.show(order, false, origin)" @confirm="(order, origin) => workspace.showThenTransition(order, 'confirm', origin)" @cancel="(order, origin) => workspace.showThenTransition(order, 'cancel', origin)" @receive="receive" @discard="workspace.requestDelete" @create="workspace.create" @clear-filters="clearFilters">
          <template #filters>
            <ToolbarSelectFilter v-model="statusFilter" :items="statusItems" label="Estado" portal-class="hf-theme hf-ui purchase-orders-portal" test-id="order-status-filter" />
          </template>
          <template #actions><UButton v-if="context.ready && context.canCreate" data-testid="create-order" class="hf-primary-control" :disabled="busy" icon="i-lucide-plus" @click="workspace.create">Nueva orden</UButton></template>
        </PurchaseOrderList>
        <p v-if="detailLoading" role="status">Consultando orden…</p><p v-if="detailError && !open" role="alert">{{ detailError }}</p>
        <div v-if="hasPages" class="order-pagination" aria-label="Páginas de órdenes"><UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || isFetching || locked" @click="list.back">Anterior</UButton><UButton type="button" color="neutral" variant="outline" :disabled="!hasNext || isFetching || locked" @click="list.next">Siguiente</UButton></div>
      </div>
    </UCard>
    <!-- The title and description stay as the dialog's hidden name; the visible header is ours (#content). -->
    <USlideover v-model:open="editorOpen" :content="{ onOpenAutoFocus: focusDetailTitle, onCloseAutoFocus: workspace.restoreInvoker }" :title="editorTitle" :description="editorDescription" :dismissible="!busy" :ui="{ content: 'hf-theme hf-ui hf-form-overlay purchase-orders-portal max-w-3xl' }">
      <template #content>
        <div class="order-shell">
          <PurchaseOrderDetailHeader ref="header" :order="selected" :mobile="mobile" :read-only="readOnlyDraft" :close-disabled="busy" :show-confirm="Boolean(showConfirm)" :confirm-enabled="canConfirm" :show-receive="showReceive" :receive-enabled="!busy && !dirty" :actions="headerActions" :dirty="dirty" :pending="pending" @confirm="workspace.requestTransition('confirm')" @receive="selected && receive(selected)" @action="onHeaderAction" @close="workspace.close" />
          <div class="order-body">
            <div v-if="message" role="alert" class="order-warning">{{ message }}<div class="order-actions"><UButton v-if="hasUncertainResult" type="button" color="neutral" variant="outline" :disabled="isPending" @click="workspace.retry">Reintentar</UButton><UButton v-if="conflict && selected" type="button" color="neutral" variant="outline" :disabled="detailLoading || locked" @click="workspace.reload">Descartar cambios locales y cargar versión actual</UButton></div></div>
            <p v-if="detailError" role="alert">{{ detailError }}</p>
            <p v-if="documents.notice.value" data-testid="order-document-notice" role="status" class="order-notice">{{ documents.notice.value }}</p>
            <p v-if="documents.documentError.value" data-testid="order-document-error" role="alert" class="order-warning">{{ documents.documentError.value }}</p>
            <p v-if="downloading" role="status">Preparando PDF…</p>
            <p v-if="(!selected || (selected.status === 'DRAFT' && !readOnlyDraft)) && (!context.canReadSupplier || !context.canReadProduct)" role="status" class="order-warning">Para guardar cambios necesitas permiso de lectura de proveedores y productos.</p>
            <PurchaseOrderReadonly v-if="open && selected && (selected.status !== 'DRAFT' || readOnlyDraft)" :order="selected" :can-confirm="context.canConfirm" />
            <PurchaseOrderForm v-else-if="open" :key="formKey" :initial="selected" :context="context" :mobile="mobile" :disabled="busy || !canSave" @save="workspace.save" @dirty="dirty = $event" />
            <PurchaseOrderReceipts v-if="open && selected && selected.status !== 'DRAFT' && selected.status !== 'CANCELLED' && context.canReadReceipts" :order-id="selected.id" :context="{ ...context, canRead: context.canReadReceipts }" />
          </div>
          <!-- Report 7.3: on the phone «Recibir mercancía» rides the sticky bar, never over the status and the title. -->
          <div v-if="mobile && showReceive && !footerVisible" data-testid="order-receive-bar" class="order-action-bar">
            <button type="button" data-testid="receive-order" class="hf-primary-control" :disabled="busy || dirty" @click="selected && receive(selected)"><UIcon name="i-lucide-package-check" aria-hidden="true" />Recibir mercancía</button>
          </div>
          <PurchaseOrderEditorFooter v-if="footerVisible" :form-id="ORDER_FORM_ID" :saved-at="selected?.updatedAt ?? null" :dirty="dirty" :disabled="busy || !canSave" :mobile="mobile" :show-save="editable" :show-confirm="Boolean(showConfirm)" :confirm-enabled="canConfirm" @confirm="workspace.requestTransition('confirm')" />
        </div>
      </template>
    </USlideover>
    <UModal v-model:open="transitionOpen" :content="{ onCloseAutoFocus: workspace.restoreTransitionInvoker }" :title="transitionCopy.title" :description="transitionCopy.description" :dismissible="!locked" :close="locked ? false : { class: 'size-11 justify-center' }" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal' }">
      <template #body>
        <!-- Report N12: in «Cerrar con faltante» the controls that decide come first, then what gets cancelled, then the
             required reason (N6), 16px apart. -->
        <div class="order-dialog-body">
          <PurchaseOrderSummary v-if="selected && transition !== 'close'" :order="selected" />
          <template v-if="transition === 'close'">
            <label class="order-field">Qué cerrar<HfCombobox data-testid="close-scope" label="Qué cerrar" :items="closeScopeItems" :model-value="closeScope" :disabled="locked" @update:model-value="pickCloseScope" /></label>
            <label v-if="closeScope === 'lines'" class="order-field">Renglones a cerrar<HfCombobox data-testid="close-lines" label="Renglones a cerrar" multiple placeholder="Elige los renglones" :items="closeLineItems" :model-value="closeLineIds" :disabled="locked" @update:model-value="pickCloseLines" /></label>
            <OrderCloseShortfall v-if="selected" :order="selected" :line-ids="closeScope === 'lines' ? closeLineIds : null" />
            <label data-testid="close-reason-field" class="order-field">Motivo (obligatorio)
              <textarea v-model="closeReason" data-testid="close-reason" rows="2" required aria-required="true" placeholder="Ej. El proveedor ya no surtirá lo pendiente" :disabled="locked" />
              <span v-if="!closeReason.trim()" id="close-reason-hint" data-testid="close-reason-hint" class="order-hint">Escribe el motivo para poder cerrar.</span>
            </label>
          </template>
          <p v-if="detailLoading && transition" role="status">Consultando la versión actual de la orden…</p>
          <p v-if="transitionStale" data-testid="transition-stale" role="alert" class="order-warning">La orden cambió desde que la abriste y ya no permite esta acción. Revisa su estado actual.</p>
          <p v-if="message" role="alert" class="order-warning">{{ message }}</p>
        </div>
      </template>
      <!-- System «Pie de diálogo» (report 7.10): right-aligned, the dismiss outline then the confirmation. «Volver» only
           beside «Sí, cancelar orden», where «Cancelar» would read as the destructive action itself. -->
      <template #footer><div class="order-dialog-footer"><UButton type="button" data-testid="cancel-transition" color="neutral" variant="outline" :disabled="locked" @click="transition = null">{{ transition === 'cancel' ? 'Volver' : 'Cancelar' }}</UButton><button v-if="hasUncertainResult" type="button" data-testid="retry-transition" class="hf-primary-control" :disabled="isPending" @click="workspace.retry">Reintentar</button><button v-else type="button" data-testid="confirm-transition" class="hf-primary-control" :class="{ 'order-confirm-danger': transition === 'cancel' || transition === 'close' }" :disabled="isPending || transitionRejected || transitionStale || closeIncomplete" :aria-describedby="transition === 'close' && !closeReason.trim() ? 'close-reason-hint' : undefined" @click="workspace.confirmTransition">{{ transitionCopy.action }}</button></div></template>
    </UModal>
    <UModal v-model:open="emailOpen" title="Enviar orden por correo" :description="emailDescription" :dismissible="!sending" :close="sending ? false : { class: 'size-11 justify-center' }" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal' }">
      <template #body>
        <div v-if="documents.sendMessage.value" data-testid="send-email-error" role="alert" class="order-warning">
          {{ documents.sendMessage.value }}
          <a v-if="documents.missingEmail.value" data-testid="add-supplier-email" class="order-link" :href="supplierLink" @click="openSupplier">Agregar correo al proveedor</a>
        </div>
      </template>
      <template #footer><div class="order-dialog-footer"><UButton type="button" data-testid="cancel-send-email" color="neutral" variant="outline" :disabled="sending" @click="documents.cancelEmail">Volver</UButton><button type="button" data-testid="confirm-send-email" class="hf-primary-control" :disabled="sending || documents.missingEmail.value" @click="documents.sendEmail"><UIcon name="i-lucide-mail" aria-hidden="true" />{{ sending ? 'Enviando…' : 'Sí, enviar' }}</button></div></template>
    </UModal>
    <UModal v-model:open="deleteOpen" :content="{ onCloseAutoFocus: workspace.restoreInvoker }" title="Descartar borrador" description="El borrador se eliminará permanentemente y no quedará en el historial de órdenes (el registro de auditoría se conserva). Para conservarlo como cancelado, usa «Cancelar orden…»." :dismissible="!locked" :close="locked ? false : { class: 'size-11 justify-center' }" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal' }">
      <template #body><p data-testid="discard-target">{{ discardLabel }}</p><p v-if="message" role="alert" class="order-warning">{{ message }}</p></template>
      <template #footer><div class="order-dialog-footer"><UButton type="button" data-testid="cancel-discard" color="neutral" variant="outline" :disabled="locked" @click="deleteTarget = null">Volver</UButton><button v-if="hasUncertainResult" type="button" class="hf-primary-control" :disabled="isPending" @click="workspace.retry">Reintentar</button><button v-else type="button" data-testid="confirm-discard" class="hf-primary-control order-confirm-danger" :disabled="isPending || deleteRejected" @click="workspace.confirmDelete"><UIcon name="i-lucide-trash-2" aria-hidden="true" />Sí, descartar</button></div></template>
    </UModal>
  </div>
</template>
