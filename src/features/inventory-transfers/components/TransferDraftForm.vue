<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { usePurchaseOrderProducts, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import OrderReferencePicker, { type OrderReferenceOption } from '@/features/procurement/purchase-orders/components/OrderReferencePicker.vue'
import type { Branch, BranchTransfer } from '../interfaces/transfer.types'
import { draftFromTransfer, draftIssues, serializeDraft, totalPieces, withProduct, type DraftRow } from '../utils/transfer-draft'
import type { ShortageNotice } from '../utils/transfer-errors'
import type { PendingDraft } from '../composables/useTransferPanel'
import TransferDraftLine from './TransferDraftLine.vue'

// Handoff 71 §3.1 and design 01 «Armar y enviar»: destination from the branches directory, products from this
// branch's catalog, integer quantities. Saving keeps a draft (no stock moves); sending is confirmed by the panel.
const props = defineProps<{
  transfer: BranchTransfer | null
  branches: readonly Branch[]
  context: OrderProductReadContext
  mobile: boolean
  disabled?: boolean
  canSave: boolean
  canSend: boolean
  shortages: readonly ShortageNotice[]
  sourceName: string
}>()
const emit = defineEmits<{ save: [input: PendingDraft['input']]; send: [draft: PendingDraft]; dirty: [value: boolean]; close: [] }>()
defineSlots<{ error?: () => unknown }>()

// The panel keys this component on each saved version; query refreshes never reset what is typed.
const buffer = reactive(draftFromTransfer(props.transfer))
const baseline = JSON.stringify(buffer)
const dirty = computed(() => JSON.stringify(buffer) !== baseline)
watch(dirty, value => emit('dirty', value), { flush: 'sync', immediate: true })
const attempted = shallowRef(false)
const issues = computed(() => draftIssues(buffer))
const shown = computed(() => attempted.value ? issues.value : [])
const messagesAt = (path: string) => shown.value.filter(issue => issue.path === path).map(issue => issue.message)
const lineMessages = (index: number) => shown.value.filter(issue => issue.path === `/lines/${index}` || issue.path.startsWith(`/lines/${index}/`)).map(issue => issue.message)
const availableOf = (row: DraftRow) => props.shortages.find(item => item.lineId === row.lineId)?.available ?? null

const branchItems = computed(() => props.branches.map(branch => ({ label: branch.name, value: branch.id })))
const destinationName = computed(() => props.branches.find(branch => branch.id === buffer.destTenantId)?.name ?? props.transfer?.destination.name ?? '')
function pickDestination(value: string | string[] | null) { if (typeof value === 'string' && !props.disabled) buffer.destTenantId = value }

const products = usePurchaseOrderProducts(() => props.context)
const { search, items, error: productError, isFetching, hasNext, hasPrevious } = products
// §3.1: only products that keep stock can travel (services answer TRANSFER_PRODUCT_NOT_STOCKED).
const stocked = computed(() => items.value.filter(item => item.useStock && item.type === 'PRODUCT'))
const options = computed(() => stocked.value.map(item => ({ id: item.id, label: item.name })))
function addProduct(option: OrderReferenceOption | null) {
  const product = stocked.value.find(item => item.id === option?.id)
  if (!product || props.disabled) return
  const existing = buffer.lines.findIndex(row => row.productId === product.id && !product.hasVariants)
  if (existing >= 0) { buffer.lines[existing] = { ...buffer.lines[existing]!, quantity: String((Number(buffer.lines[existing]!.quantity) || 0) + 1) }; return }
  buffer.lines.push(withProduct(product))
}
function updateLine(index: number, row: DraftRow) { buffer.lines[index] = row }
function removeLine(index: number) { buffer.lines.splice(index, 1) }

const pieces = computed(() => totalPieces(buffer))
const summary = computed(() => `${buffer.lines.length} ${buffer.lines.length === 1 ? 'producto' : 'productos'}`)
function valid() {
  attempted.value = true
  return !issues.value.length
}
function save() { if (!props.disabled && valid()) emit('save', serializeDraft(buffer)) }
function send() {
  if (props.disabled || !valid()) return
  emit('send', { input: serializeDraft(buffer), dirty: dirty.value || !props.transfer, pieces: pieces.value, destinationName: destinationName.value })
}
</script>

<template>
  <form class="rc-form" :class="{ 'is-mobile': mobile }" novalidate @submit.prevent="canSend ? send() : save()">
    <div class="tr-panel-body">
      <slot name="error" />
      <div v-if="shown.length" role="alert" class="rc-alert">
        <strong><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />No se guardó nada todavía</strong>
        Revisa {{ shown.length === 1 ? 'un dato' : `${shown.length} datos` }}. Lo que capturaste sigue aquí.
      </div>
      <fieldset :disabled="disabled" class="rc-fieldset">
        <div class="tr-header-grid">
          <div class="order-field">
            <span id="draft-destination-label">Envías a</span>
            <HfCombobox data-testid="draft-destination" label="Envías a" placeholder="Elige la sucursal" :items="branchItems" :model-value="buffer.destTenantId" :invalid="messagesAt('/destTenantId').length > 0" :disabled="disabled" @update:model-value="pickDestination" />
            <span v-for="(message, n) in messagesAt('/destTenantId')" :key="n" class="order-warning">{{ message }}</span>
          </div>
          <label class="order-field">Nota para quien recibe <span class="order-hint">(opcional)</span>
            <input v-model="buffer.notes" data-testid="draft-notes" type="text" maxlength="2000" placeholder="Ej. Para el fin de semana" />
          </label>
        </div>
        <div class="rc-tools">
          <div v-if="context.canReadProduct" class="tr-picker" data-testid="draft-product-picker">
            <OrderReferencePicker v-model:search-term="search" :model-value="null" label="Agregar producto" :items="options" placeholder="Escanea o busca para agregar" search-placeholder="Buscar producto de esta sucursal..."
              :loading="isFetching" :disabled="disabled" :error="!!productError" :has-next="hasNext" :has-previous="hasPrevious" @update:model-value="addProduct" @previous="products.back" @next="products.next" @retry="products.refresh" />
          </div>
          <p v-else class="order-warning">Para agregar productos necesitas permiso para ver productos.</p>
          <span class="rc-grow" />
          <p class="tr-policy"><UIcon name="i-lucide-clock" aria-hidden="true" />Lotes: <b>primero los que caducan antes</b> (los caducados nunca salen)</p>
        </div>
        <p v-for="(message, n) in messagesAt('/lines')" :key="n" class="order-warning">{{ message }}</p>
        <EmptyState v-if="!buffer.lines.length" title="Agrega lo que vas a enviar" description="Escanea cada producto o búscalo por nombre. El stock sale hasta que envías el traspaso." />
        <ul v-else-if="mobile" class="tr-cards" aria-label="Productos a enviar">
          <TransferDraftLine v-for="(row, index) in buffer.lines" :key="row.key" :row="row" :context="context" mobile :disabled="disabled" :messages="lineMessages(index)" :available="availableOf(row)" @update:row="updateLine(index, $event)" @remove="removeLine(index)" />
        </ul>
        <div v-else class="rc-lines" role="table" aria-label="Productos a enviar">
          <div class="tr-row is-draft tr-head" role="row">
            <span role="columnheader">Producto</span><span role="columnheader">Variante</span><span role="columnheader" class="rc-center">Envías</span><span role="columnheader">Resultado</span><span role="columnheader"><span class="sr-only">Quitar</span></span>
          </div>
          <TransferDraftLine v-for="(row, index) in buffer.lines" :key="row.key" :row="row" :context="context" :mobile="false" :disabled="disabled" :messages="lineMessages(index)" :available="availableOf(row)" @update:row="updateLine(index, $event)" @remove="removeLine(index)" />
        </div>
      </fieldset>
    </div>
    <footer class="rc-foot" :class="{ 'is-mobile': mobile }">
      <div class="rc-summary" aria-live="polite">
        <span class="rc-summary-item">{{ summary }}</span>
        <span v-for="item in shortages" :key="item.lineId" class="rc-summary-item is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ item.text }}</span>
      </div>
      <div class="tr-total"><span>Salen de {{ sourceName }} al enviar</span><b class="hf-figure">{{ pieces }} {{ pieces === 1 ? 'pieza' : 'piezas' }}</b></div>
      <div class="rc-actions">
        <UButton v-if="canSave" type="button" data-testid="draft-save" color="neutral" variant="outline" :disabled="disabled" @click="save">Guardar borrador</UButton>
        <UButton v-else type="button" color="neutral" variant="outline" :disabled="disabled" @click="emit('close')">Cerrar</UButton>
        <button v-if="canSend" type="button" data-testid="draft-send" class="hf-primary-control" :disabled="disabled" @click="send">
          <UIcon name="i-lucide-send" aria-hidden="true" />{{ mobile || !destinationName ? 'Enviar' : `Enviar a ${destinationName}` }}
        </button>
      </div>
    </footer>
  </form>
</template>
