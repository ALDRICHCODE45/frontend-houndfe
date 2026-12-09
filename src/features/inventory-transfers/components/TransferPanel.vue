<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useTransferPanel, type TransferPanelContext } from '../composables/useTransferPanel'
import { useTransferSettings } from '../composables/useTransfers'
import { nextStep } from '../utils/transfer-presentation'
import { piecesText, plural, productsText, thePiecesText } from '../utils/plural'
import TransferDraftForm from './TransferDraftForm.vue'
import TransferHeader from './TransferHeader.vue'
import TransferReceiveForm from './TransferReceiveForm.vue'
import TransferReceived from './TransferReceived.vue'
import TransferResult from './TransferResult.vue'
import '@/features/procurement/receipts/styles/receipt-checklist.css'
import '../styles/transfers.css'

// The slideover of design 01: one transfer, the step it is in, and the one thing to do next for the branch that looks
// (handoff 71 §11: `direction` decides the actions; the destination never sees edit, send or cancel).
const props = defineProps<{ transferId: string | null; context: TransferPanelContext & { canReadSettings?: boolean } }>()
const emit = defineEmits<{ close: []; closed: []; created: [id: string]; locked: [value: boolean]; dirty: [value: boolean] }>()
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
const now = shallowRef(new Date())
const panel = useTransferPanel(() => props.transferId, () => props.context, { created: id => emit('created', id), deleted: () => emit('closed'), branchChanged: () => emit('closed') })
const { transfer, mode, dialog, reason, notice, pending, formKey, message, readMessage, previewMessage, locked, shortages, commands } = panel
const preview = panel.preview.preview
const branches = panel.branches.branches
watch(locked, value => emit('locked', value), { immediate: true })
// Polish 2: only typed edits of an open draft or receive form are unsaved. Once a command applies (success screen,
// a sent or cancelled transfer) the form is gone and the leave guard is released.
const dirty = shallowRef(false)
const unsaved = computed(() => dirty.value && (mode.value === 'new' || mode.value === 'draft' || mode.value === 'receive'))
watch(unsaved, value => emit('dirty', value))
// copyPrices is shown when the branch settings can be read; the server applies them either way.
const settings = useTransferSettings(() => ({ ...props.context, canRead: Boolean(props.context.canReadSettings) && mode.value === 'receive' })).settings
const copyPrices = computed(() => settings.value?.copyPrices ?? null)

const title = computed(() => {
  const current = transfer.value
  if (mode.value === 'new') return 'Nuevo traspaso'
  if (!current) return 'Traspaso'
  return mode.value === 'receive' ? `Recibir traspaso ${current.folio}` : `Traspaso ${current.folio}`
})
const sourceName = computed(() => transfer.value?.source.name ?? 'tu sucursal')
const canCancelSent = computed(() => transfer.value?.direction === 'OUTGOING' && transfer.value.status === 'SENT' && props.context.canCancel)
const draftMenu = computed(() => {
  if (mode.value !== 'draft' || !transfer.value) return []
  const items = []
  if (props.context.canCancel) items.push({ label: 'Cancelar borrador…', icon: 'i-lucide-ban', testId: 'draft-cancel', onSelect: () => panel.open('cancel') })
  items.push({ label: 'Eliminar borrador…', icon: 'i-lucide-trash-2', color: 'error' as const, testId: 'draft-delete', onSelect: () => panel.open('delete') })
  return [items]
})
const productContext = computed(() => ({ userId: props.context.userId, tenantId: props.context.tenantId, ready: props.context.ready, canReadProduct: props.context.canReadProduct }))

const isSentCancel = computed(() => transfer.value?.status === 'SENT')
const reasonLength = computed(() => [...reason.value.trim()].length)
const modalOpen = computed({ get: () => dialog.value !== null, set: value => { if (!value) panel.dismiss() } })
const modal = computed(() => {
  const current = transfer.value
  switch (dialog.value) {
    case 'send': {
      const draft = pending.value
      const destination = draft?.destinationName || current?.destination.name || 'la sucursal destino'
      const count = draft?.pieces ?? current?.totalQuantity ?? 0
      const short = draft?.short ? ` ${productsText(draft.short)} ${plural(draft.short, 'no alcanza', 'no alcanzan')} con lo disponible hoy en ${sourceName.value}; el envío se rechazará si no lo corriges.` : ''
      return { title: `Enviar a ${destination}`, description: `${thePiecesText(count, 'sale', 'salen')} del stock de ${sourceName.value} en cuanto confirmes, y ${destination} podrá ${plural(count, 'recibirla', 'recibirlas')}. Si te equivocas, puedes cancelar el envío y el stock regresa a los mismos lotes.${short}` }
    }
    case 'cancel':
      return isSentCancel.value
        ? { title: `Cancelar envío de ${current?.folio ?? ''}`, description: `${thePiecesText(current?.totalQuantity ?? 0, 'regresa', 'regresan')} al stock de ${current?.source.name ?? ''}, ${plural(current?.totalQuantity ?? 0, 'al mismo lote de donde salió', 'a los mismos lotes de donde salieron')}. ${current?.destination.name ?? ''} ya no podrá recibirlo.` }
        : { title: `Cancelar borrador ${current?.folio ?? ''}`, description: 'El borrador queda cancelado y no se mueve stock. Su folio no se vuelve a usar.' }
    case 'delete':
      return { title: `Eliminar borrador ${current?.folio ?? ''}`, description: 'Se elimina el borrador. No se mueve stock y su folio queda sin usar.' }
    default: return { title: '', description: '' }
  }
})
const cancelReady = computed(() => !isSentCancel.value || (reasonLength.value >= 1 && reasonLength.value <= 500))
const differencesNotice = computed(() => {
  const current = transfer.value
  if (!current || current.status !== 'RECEIVED_WITH_DIFFERENCES') return ''
  if (current.direction === 'INCOMING') return nextStep(current, now.value).text + '.'
  if (!props.context.canResolve) return `${nextStep(current, now.value).text}. No tienes permiso para resolver faltantes de traspasos.`
  return `A ${current.destination.name} le llegaron menos piezas de las enviadas. Decide si regresan a tu stock o se dan de baja para cerrar el traspaso.`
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
        <UButton v-if="canCancelSent && mode === 'view'" data-testid="cancel-transfer" type="button" color="neutral" variant="outline" icon="i-lucide-undo-2" :disabled="locked" @click="panel.open('cancel')">{{ mobile ? 'Cancelar envío' : 'Cancelar envío…' }}</UButton>
        <UDropdownMenu v-if="draftMenu.length" :items="draftMenu" :content="{ align: 'end' }" :ui="{ content: 'hf-theme hf-ui' }">
          <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" class="min-h-11 min-w-11" aria-label="Más acciones del borrador" :disabled="locked" />
        </UDropdownMenu>
        <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-x" class="min-h-11 min-w-11" aria-label="Cerrar" :disabled="locked" @click="close" />
      </template>
    </TransferHeader>

    <div v-if="mode === 'loading' || mode === 'error'" class="tr-panel-body">
      <p v-if="mode === 'loading'" role="status">Consultando traspaso…</p>
      <div v-else role="alert" class="order-warning">{{ readMessage || 'No se pudo consultar el traspaso.' }} <UButton type="button" color="neutral" variant="outline" @click="panel.detail.refresh">Reintentar</UButton></div>
    </div>

    <TransferDraftForm v-else-if="mode === 'new' || mode === 'draft'" :key="`draft-${formKey}`" :transfer="transfer" :branches="branches" :context="productContext" :mobile="mobile" :disabled="locked"
      :can-save="context.canCreate" :can-send="context.canSend" :shortages="shortages" :source-name="sourceName"
      @save="panel.saveDraft" @send="panel.requestSend" @dirty="dirty = $event" @close="close">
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
      <TransferReceiveForm v-else :key="`receive-${preview.version}`" :transfer="transfer" :preview="preview" :context="productContext" :mobile="mobile" :disabled="locked" :copy-prices="copyPrices"
        @submit="panel.receive" @dirty="dirty = $event" @close="close">
        <template #error>
          <div v-if="message" data-testid="transfer-error" role="alert" class="order-warning">{{ message }}
            <UButton v-if="commands.hasUncertainResult.value" type="button" data-testid="retry-command" color="neutral" variant="outline" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</UButton>
          </div>
        </template>
      </TransferReceiveForm>
    </template>

    <div v-else-if="mode === 'received' && transfer" class="tr-panel-body">
      <TransferReceived :transfer="transfer" :now="now" @view="panel.showTransfer" @back="emit('closed')" />
    </div>

    <div v-else-if="transfer" class="tr-panel-body">
      <p v-if="notice" role="status" class="order-notice">{{ notice }}</p>
      <div v-if="message && !dialog" data-testid="transfer-error" role="alert" class="order-warning">{{ message }}
        <UButton v-if="commands.hasUncertainResult.value" type="button" data-testid="retry-command" color="neutral" variant="outline" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</UButton>
      </div>
      <div v-if="differencesNotice" class="rc-quick" role="status"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><p class="rc-quick-message">{{ differencesNotice }}</p></div>
      <p v-if="viewNotice" class="order-hint" role="status">{{ viewNotice }}</p>
      <p v-if="transfer.notes && mobile" class="tr-title-note">{{ transfer.notes }}</p>
      <TransferResult :transfer="transfer" :mobile="mobile" :can-resolve="context.canResolve" :disabled="locked" @resolve="panel.resolve" />
      <p class="order-hint">{{ piecesText(transfer.totalQuantity) }} en {{ productsText(transfer.lines.length) }}.</p>
    </div>

    <UModal v-model:open="modalOpen" :title="modal.title" :description="modal.description" :dismissible="!locked" :close="locked ? false : undefined" :ui="{ content: 'hf-theme hf-ui purchase-orders-portal' }">
      <template #body>
        <label v-if="dialog === 'cancel'" class="order-field">Motivo <span class="order-hint">{{ isSentCancel ? '(obligatorio)' : '(opcional)' }}</span>
          <textarea v-model="reason" data-testid="cancel-reason" rows="3" maxlength="500" :placeholder="isSentCancel ? 'Ej. La sucursal no lo recibió; la mercancía sigue aquí' : 'Ej. Ya no se necesita'" :disabled="locked" />
        </label>
        <div v-if="message" data-testid="transfer-dialog-error" role="alert" class="order-warning">{{ message }}</div>
      </template>
      <template #footer>
        <UButton type="button" color="neutral" variant="outline" :disabled="locked" @click="panel.dismiss">Volver</UButton>
        <button v-if="commands.hasUncertainResult.value" type="button" class="hf-primary-control" :disabled="commands.isPending.value" @click="panel.retry">Reintentar</button>
        <button v-else-if="dialog === 'send'" type="button" data-testid="confirm-send" class="hf-primary-control" :disabled="locked" @click="panel.confirmSend"><UIcon name="i-lucide-send" aria-hidden="true" />Sí, enviar</button>
        <button v-else-if="dialog === 'cancel'" type="button" data-testid="confirm-cancel" class="hf-primary-control order-confirm-danger" :disabled="locked || !cancelReady" @click="panel.confirmCancel">{{ isSentCancel ? 'Cancelar envío' : 'Cancelar borrador' }}</button>
        <button v-else-if="dialog === 'delete'" type="button" data-testid="confirm-delete" class="hf-primary-control order-confirm-danger" :disabled="locked" @click="panel.confirmDelete">Eliminar borrador</button>
      </template>
    </UModal>
  </div>
</template>
