<script setup lang="ts">
import { computed, nextTick, shallowRef, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints, useNow } from '@vueuse/core'
import { useTransferPanel, type TransferPanelContext } from '../composables/useTransferPanel'
import { useTransferSettings } from '../composables/useTransfers'
import { costPolicyLabels, nextStep } from '../utils/transfer-presentation'
import { piecesText, plural, productsText, thePiecesText } from '../utils/plural'
import { amountSummary, isBulkLine } from '../utils/transfer-presentation'
import TransferDraftForm from './TransferDraftForm.vue'
import TransferHeader from './TransferHeader.vue'
import TransferReceiveForm from './TransferReceiveForm.vue'
import TransferReceived from './TransferReceived.vue'
import TransferResult from './TransferResult.vue'
import '@/features/procurement/receipts/styles/receipt-checklist.css'
import '../styles/transfers.css'

// The slideover of design 01: one transfer, the step it is in, and the one thing to do next for the branch that looks
// (handoff 71 §11: `direction` decides the actions; the destination never sees edit, send or cancel).
const props = defineProps<{ transferId: string | null; context: TransferPanelContext & { canReadSettings?: boolean; branchName?: string }; initialAction?: 'cancel' | null }>()
const emit = defineEmits<{ close: []; closed: []; created: [id: string]; locked: [value: boolean]; dirty: [value: boolean]; 'open-settings': []; 'action-done': [] }>()
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
// Audit B8: «hoy …» and «Lleva N días» advance in a panel left open.
const now = useNow({ interval: 60_000 })
const panel = useTransferPanel(() => props.transferId, () => props.context, { created: id => emit('created', id), deleted: () => emit('closed'), branchChanged: () => emit('closed') })
const { transfer, mode, dialog, reason, notice, pending, formKey, message, readMessage, previewMessage, locked, shortages, sendMismatches, receiveMismatches, commands, receivedCopies } = panel
const preview = panel.preview.preview
const branches = panel.branches.branches
watch(locked, value => emit('locked', value), { immediate: true })
// Polish 2: only typed edits of an open draft or receive form are unsaved. Once a command applies (success screen,
// a sent or cancelled transfer) the form is gone and the leave guard is released.
const dirty = shallowRef(false)
const unsaved = computed(() => dirty.value && (mode.value === 'new' || mode.value === 'draft' || mode.value === 'receive'))
watch(unsaved, value => emit('dirty', value))
// copyPrices and the cost policy show when the branch settings can be read; the server applies them either way.
const settings = useTransferSettings(() => ({ ...props.context, canRead: Boolean(props.context.canReadSettings) && (mode.value === 'receive' || mode.value === 'received') })).settings
const copyPrices = computed(() => settings.value?.copyPrices ?? null)
const costPolicy = computed(() => settings.value ? costPolicyLabels[settings.value.costPolicy] : null)

const title = computed(() => {
  const current = transfer.value
  if (mode.value === 'new') return 'Nuevo traspaso'
  if (!current) return 'Traspaso'
  return mode.value === 'receive' ? `Recibir traspaso ${current.folio}` : `Traspaso ${current.folio}`
})
// A new draft has no transfer yet: its source is the session branch.
const sourceName = computed(() => transfer.value?.source.name ?? (props.context.branchName || 'tu sucursal'))
const canCancelSent = computed(() => mode.value === 'view' && transfer.value?.direction === 'OUTGOING' && transfer.value.status === 'SENT' && props.context.canCancel)
// Audit B9 says the difference: cancelling keeps the record and its folio; deleting leaves a gap.
const menu = computed(() => {
  const items = []
  if (mode.value === 'draft' && transfer.value) {
    if (props.context.canCancel) items.push({ label: 'Cancelar borrador…', description: 'Queda en la lista como cancelado', icon: 'i-lucide-ban', testId: 'draft-cancel', onSelect: () => panel.open('cancel') })
    items.push({ label: 'Eliminar borrador…', description: 'Desaparece y su folio queda sin usar', icon: 'i-lucide-trash-2', color: 'error' as const, testId: 'draft-delete', onSelect: () => panel.open('delete') })
  }
  // Audit A7: on a phone «Cancelar envío» goes in ⋮, so the title keeps its width.
  if (canCancelSent.value && mobile.value) items.push({ label: 'Cancelar envío…', description: 'El stock regresa a tu sucursal', icon: 'i-lucide-undo-2', testId: 'cancel-transfer-menu', onSelect: () => panel.open('cancel') })
  return items.length ? [items] : []
})
// Audit B3: «Cancelar envío…» chosen in a row's ⋮ opens its dialog once the transfer is loaded.
const stopInitial = watch(() => [mode.value, canCancelSent.value] as const, ([current, cancellable]) => {
  if (!props.initialAction || current === 'loading') return
  if (props.initialAction === 'cancel' && cancellable) panel.open('cancel')
  emit('action-done')
  queueMicrotask(() => stopInitial())
}, { immediate: true })
const productContext = computed(() => ({ userId: props.context.userId, tenantId: props.context.tenantId, ready: props.context.ready, canReadProduct: props.context.canReadProduct }))

const isSentCancel = computed(() => transfer.value?.status === 'SENT')
// Handoff 73 §12.15: totalQuantity counts a bulk line as 1; the dialogs and the hint write its kg instead.
const bulkAmount = computed(() => transfer.value?.lines.some(isBulkLine) ? amountSummary(transfer.value.lines) : '')
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const reasonLength = computed(() => [...reason.value.trim()].length)
const modalOpen = computed({ get: () => dialog.value !== null, set: value => { if (!value) panel.dismiss() } })
// Audit M10: «a los mismos lotes» only when lots left; otherwise the stock simply comes back.
const withLots = computed(() => Boolean(transfer.value?.lines.some(line => line.sentLots?.length)))
const modal = computed(() => {
  const current = transfer.value
  switch (dialog.value) {
    case 'send': {
      const draft = pending.value
      const destination = draft?.destinationName || current?.destination.name || 'la sucursal destino'
      const count = draft?.pieces ?? current?.totalQuantity ?? 0
      // Handoff 73 §12.15: with a bulk line the kg are said apart («3 piezas y 0.500 kg de Croqueta salen…»).
      const amount = draft ? draft.amountText : bulkAmount.value
      if (amount) return { title: `Enviar a ${destination}`, description: `${capitalize(amount)} salen del stock de ${sourceName.value} en cuanto confirmes, y ${destination} podrá recibirlos. Si te equivocas, puedes cancelar el envío y el stock regresa.` }
      return { title: `Enviar a ${destination}`, description: `${thePiecesText(count, 'sale', 'salen')} del stock de ${sourceName.value} en cuanto confirmes, y ${destination} podrá ${plural(count, 'recibirla', 'recibirlas')}. Si te equivocas, puedes cancelar el envío y el stock regresa.` }
    }
    case 'cancel': {
      if (!isSentCancel.value) return { title: `Cancelar borrador ${current?.folio ?? ''}`, description: 'El borrador queda en la lista como cancelado, con su folio. No se mueve stock.' }
      const count = current?.totalQuantity ?? 0
      const where = withLots.value ? `, ${plural(count, 'al mismo lote de donde salió', 'a los mismos lotes de donde salieron')}` : ''
      if (bulkAmount.value) return { title: `Cancelar envío de ${current?.folio ?? ''}`, description: `${capitalize(bulkAmount.value)} regresan al stock de ${current?.source.name ?? ''}${withLots.value ? ', a los mismos lotes de donde salieron' : ''}. ${current?.destination.name ?? ''} ya no podrá recibirlo.` }
      return { title: `Cancelar envío de ${current?.folio ?? ''}`, description: `${thePiecesText(count, 'regresa', 'regresan')} al stock de ${current?.source.name ?? ''}${where}. ${current?.destination.name ?? ''} ya no podrá recibirlo.` }
    }
    case 'delete':
      return { title: `Eliminar borrador ${current?.folio ?? ''}`, description: 'El borrador desaparece de la lista y su folio queda sin usar. No se mueve stock.' }
    default: return { title: '', description: '' }
  }
})
const cancelReady = computed(() => !isSentCancel.value || (reasonLength.value >= 1 && reasonLength.value <= 500))
// Audit M1: the dialog opens on the required field, or on the safe action.
function focusDialog(event: Event) {
  event.preventDefault()
  void nextTick(() => {
    const target = document.querySelector<HTMLElement>('[data-testid="cancel-reason"]') ?? document.querySelector<HTMLElement>('[data-testid="confirm-back"]')
    target?.focus()
  })
}
const differencesNotice = computed(() => {
  const current = transfer.value
  if (!current || current.status !== 'RECEIVED_WITH_DIFFERENCES') return null
  if (current.direction === 'INCOMING') return { text: nextStep(current, now.value).text + '.', icon: 'i-lucide-info' }
  if (!props.context.canResolve) return { text: `${nextStep(current, now.value).text}. No tienes permiso para resolver faltantes de traspasos.`, icon: 'i-lucide-info' }
  return { text: `A ${current.destination.name} ${bulkAmount.value ? 'le llegó menos de lo enviado' : 'le llegaron menos piezas de las enviadas'}. Decide si regresan a tu stock o se dan de baja para cerrar el traspaso.`, icon: 'i-lucide-triangle-alert' }
})
const viewNotice = computed(() => {
  const current = transfer.value
  if (!current) return ''
  if (current.direction === 'INCOMING' && current.status === 'SENT' && !props.context.canReceive) return 'No tienes permiso para recibir traspasos en esta sucursal.'
  if (current.direction === 'OUTGOING' && current.status === 'SENT') return `${current.stale ? nextStep(current, now.value).text : `En camino a ${current.destination.name}`}. Si no va a llegar, cancela el envío y el stock regresa.`
  if (current.status === 'CANCELLED' && current.cancelReason) return `Cancelado: «${current.cancelReason}»`
  return ''
})
function close() { if (!locked.value) emit('close') }
</script>

<template>
  <div class="tr-panel" :class="{ 'is-mobile': mobile }">
    <TransferHeader :transfer="transfer" :is-new="mode === 'new'" :title="title" :mobile="mobile" :now="now">
      <template #actions>
        <UButton v-if="canCancelSent" data-testid="cancel-transfer" type="button" color="neutral" variant="outline" icon="i-lucide-undo-2" :disabled="locked" @click="panel.open('cancel')">Cancelar envío…</UButton>
      </template>
      <template #menu>
        <UDropdownMenu v-if="menu.length" :items="menu" :content="{ align: 'end' }" :ui="{ content: 'hf-theme hf-ui', itemDescription: 'text-(--hf-muted)' }">
          <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" class="min-h-11 min-w-11" :aria-label="`Más acciones de ${title}`" :disabled="locked" />
        </UDropdownMenu>
      </template>
      <template #close>
        <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-x" class="min-h-11 min-w-11" aria-label="Cerrar" :disabled="locked" @click="close" />
      </template>
    </TransferHeader>

    <div v-if="mode === 'loading' || mode === 'error'" class="tr-panel-body">
      <p v-if="mode === 'loading'" role="status">Consultando traspaso…</p>
      <div v-else role="alert" class="order-warning">{{ readMessage || 'No se pudo consultar el traspaso.' }} <UButton type="button" color="neutral" variant="outline" @click="panel.detail.refresh">Reintentar</UButton></div>
    </div>

    <TransferDraftForm v-else-if="mode === 'new' || mode === 'draft'" :key="`draft-${formKey}`" :transfer="transfer" :branches="branches" :context="productContext" :mobile="mobile" :disabled="locked"
      :can-save="context.canCreate" :can-send="context.canSend" :shortages="shortages" :mismatches="sendMismatches" :source-name="sourceName"
      @save="panel.saveDraft" @send="panel.requestSend" @dirty="dirty = $event" @edited="panel.dropStaleShortages" @close="close">
      <template #error>
        <p v-if="notice" role="status" class="order-notice">{{ notice }}</p>
        <div v-if="message && !dialog" data-testid="transfer-error" role="alert" class="order-warning">{{ message }}
          <UButton v-if="commands.hasUncertainResult.value" type="button" data-testid="retry-command" color="neutral" variant="outline" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</UButton>
        </div>
      </template>
    </TransferDraftForm>

    <template v-else-if="mode === 'receive' && transfer">
      <div v-if="!preview" class="tr-panel-body">
        <p v-if="!panel.preview.error.value" role="status">Consultando qué producto corresponde a cada renglón…</p>
        <div v-else data-testid="preview-error" role="alert" class="order-warning">{{ previewMessage || 'No se pudo consultar la propuesta de recepción.' }} <UButton type="button" color="neutral" variant="outline" @click="panel.preview.refresh">Reintentar</UButton></div>
      </div>
      <TransferReceiveForm v-else :key="`receive-${preview.version}`" :transfer="transfer" :preview="preview" :context="productContext" :mobile="mobile" :disabled="locked" :copy-prices="copyPrices" :mismatches="receiveMismatches"
        :cost-policy="costPolicy" :can-open-settings="Boolean(context.canReadSettings)" @submit="panel.receive" @dirty="dirty = $event" @close="close" @open-settings="emit('open-settings')">
        <template #error>
          <div v-if="message" data-testid="transfer-error" role="alert" class="order-warning">{{ message }}
            <UButton v-if="commands.hasUncertainResult.value" type="button" data-testid="retry-command" color="neutral" variant="outline" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</UButton>
          </div>
        </template>
      </TransferReceiveForm>
    </template>

    <div v-else-if="mode === 'received' && transfer" class="tr-panel-body">
      <TransferReceived :transfer="transfer" :now="now" :copies="receivedCopies" :copy-prices="copyPrices" @view="panel.showTransfer" @back="emit('closed')" />
    </div>

    <div v-else-if="transfer" class="tr-panel-body">
      <p v-if="notice" role="status" class="order-notice">{{ notice }}</p>
      <div v-if="message && !dialog" data-testid="transfer-error" role="alert" class="order-warning">{{ message }}
        <UButton v-if="commands.hasUncertainResult.value" type="button" data-testid="retry-command" color="neutral" variant="outline" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</UButton>
      </div>
      <div v-if="differencesNotice" class="rc-quick" role="status"><UIcon :name="differencesNotice.icon" aria-hidden="true" /><p class="rc-quick-message">{{ differencesNotice.text }}</p></div>
      <p v-if="viewNotice" class="order-hint" role="status">{{ viewNotice }}</p>
      <p v-if="transfer.notes && mobile" class="tr-title-note">{{ transfer.notes }}</p>
      <TransferResult :transfer="transfer" :mobile="mobile" :can-resolve="context.canResolve" :disabled="locked" @resolve="panel.resolve" />
      <p class="order-hint">{{ bulkAmount ? capitalize(bulkAmount) : piecesText(transfer.totalQuantity) }} en {{ productsText(transfer.lines.length) }}.</p>
    </div>

    <!-- Audit M1/M16: a body only when there is something to type or say, footer on the right (equal 44px columns at
         the bottom of a phone), 44px ✕, and the focus on the required field or on the safe action. -->
    <UModal v-model:open="modalOpen" :title="modal.title" :description="modal.description" :dismissible="!locked" :close="locked ? false : { class: 'min-h-11 min-w-11' }"
      :content="{ onOpenAutoFocus: focusDialog }" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal tr-confirm', footer: 'tr-confirm-footer' }">
      <template v-if="dialog === 'cancel' || message" #body>
        <label v-if="dialog === 'cancel'" class="order-field"><span class="tr-label">Motivo <span class="tr-hint">{{ isSentCancel ? '(obligatorio)' : '(opcional)' }}</span></span>
          <textarea v-model="reason" data-testid="cancel-reason" rows="3" maxlength="500" :placeholder="isSentCancel ? 'Ej. La sucursal no lo recibió; la mercancía sigue aquí' : 'Ej. Ya no se necesita'" :disabled="locked" />
        </label>
        <div v-if="message" data-testid="transfer-dialog-error" role="alert" class="order-warning">{{ message }}</div>
      </template>
      <template #footer>
        <UButton type="button" data-testid="confirm-back" color="neutral" variant="outline" :disabled="locked" @click="panel.dismiss">Volver</UButton>
        <button v-if="commands.hasUncertainResult.value" type="button" class="hf-primary-control" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</button>
        <button v-else-if="dialog === 'send'" type="button" data-testid="confirm-send" class="hf-primary-control" :disabled="locked" @click="panel.confirmSend"><UIcon name="i-lucide-send" aria-hidden="true" />Sí, enviar</button>
        <button v-else-if="dialog === 'cancel'" type="button" data-testid="confirm-cancel" class="hf-primary-control order-confirm-danger" :disabled="locked || !cancelReady" @click="panel.confirmCancel">{{ isSentCancel ? 'Cancelar envío' : 'Cancelar borrador' }}</button>
        <button v-else-if="dialog === 'delete'" type="button" data-testid="confirm-delete" class="hf-primary-control order-confirm-danger" :disabled="locked" @click="panel.confirmDelete">Eliminar borrador</button>
      </template>
    </UModal>
  </div>
</template>
