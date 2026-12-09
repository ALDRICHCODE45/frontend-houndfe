<script setup lang="ts">
import { computed, nextTick, reactive, shallowRef, useTemplateRef, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import type { TransferProduct } from '../api/transfer-products.api'
import type { Branch, BranchTransfer, TransferScaleMismatch } from '../interfaces/transfer.types'
import { scaledQuantityText } from '@/features/POS/products/utils/bulk'
import { draftFromTransfer, draftIssues, exceedsAvailable, rowQuantity, serializeDraft, totalPieces, withProduct, type DraftRow } from '../utils/transfer-draft'
import { amountSummary } from '../utils/transfer-presentation'
import type { ShortageNotice } from '../utils/transfer-errors'
import type { PendingDraft } from '../composables/useTransferPanel'
import TransferDraftLine from './TransferDraftLine.vue'
import TransferProductSearch from './TransferProductSearch.vue'
import { piecesText, plural, productsText } from '../utils/plural'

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
  // §9 / handoff 73 §10.2: lines the last send refused because their product changed scale since the draft.
  mismatches?: readonly TransferScaleMismatch[]
  sourceName: string
}>()
const emit = defineEmits<{ save: [input: PendingDraft['input']]; send: [draft: PendingDraft]; dirty: [value: boolean]; edited: []; close: [] }>()
defineSlots<{ error?: () => unknown }>()
const formRef = useTemplateRef<HTMLFormElement>('form')

// The panel keys this component on each saved version; query refreshes never reset what is typed.
const buffer = reactive(draftFromTransfer(props.transfer))
const baseline = JSON.stringify(buffer)
const dirty = computed(() => JSON.stringify(buffer) !== baseline)
watch(dirty, value => emit('dirty', value), { flush: 'sync', immediate: true })
// Audit A4: a line edit makes the last send's out-of-stock answer stale; the panel drops it.
watch(() => JSON.stringify(buffer.lines), () => emit('edited'), { flush: 'sync' })
const attempted = shallowRef(false)
const issues = computed(() => draftIssues(buffer, props.mismatches ?? []))
// A scale mismatch the server just named shows at once on its line, without waiting for another attempt.
const shown = computed(() => attempted.value || props.mismatches?.length ? issues.value : [])
const messagesAt = (path: string) => shown.value.filter(issue => issue.path === path).map(issue => issue.message)
const lineMessages = (index: number) => shown.value.filter(issue => issue.path === `/lines/${index}` || issue.path.startsWith(`/lines/${index}/`)).map(issue => issue.message)
// Only shortages of lines still in the draft (audit A4).
const liveShortages = computed(() => props.shortages.filter(item => buffer.lines.some(row => row.lineId === item.lineId)))
const shortageOf = (row: DraftRow) => liveShortages.value.find(item => item.lineId === row.lineId) ?? null
const availableOf = (row: DraftRow) => shortageOf(row)?.available ?? null

const branchItems = computed(() => props.branches.map(branch => ({ label: branch.name, value: branch.id })))
const destinationName = computed(() => props.branches.find(branch => branch.id === buffer.destTenantId)?.name ?? props.transfer?.destination.name ?? '')
function pickDestination(value: string | string[] | null) { if (typeof value === 'string' && !props.disabled) buffer.destTenantId = value }

// The search answers the exact product chosen (live L3); a repeated product without variants adds one more piece.
function addProduct(product: TransferProduct) {
  if (props.disabled) return
  const existing = buffer.lines.findIndex(row => row.productId === product.id && !product.hasVariants)
  // A bulk product is weighed, not counted (handoff 73 §10.2): scanning it again leaves its kg as typed.
  if (existing >= 0 && buffer.lines[existing]!.bulk) return
  if (existing >= 0) { buffer.lines[existing] = { ...buffer.lines[existing]!, quantity: String((Number(buffer.lines[existing]!.quantity) || 0) + 1) }; return }
  buffer.lines.push(withProduct(product))
}
function updateLine(index: number, row: DraftRow) { buffer.lines[index] = row }
function removeLine(index: number) { buffer.lines.splice(index, 1) }

const pieces = computed(() => totalPieces(buffer))
// Handoff 73 §12.15: a bulk line counts as 1 in the total, and the text says its kg apart («3 piezas y 0.500 kg de …»).
const hasBulk = computed(() => buffer.lines.some(row => row.bulk))
const amountText = computed(() => amountSummary(buffer.lines.map(row => ({
  quantity: rowQuantity(row) ?? 0, quantityDisplay: row.bulk ? scaledQuantityText(rowQuantity(row) ?? 0, row.bulk.scale, null) : undefined,
  productName: [row.name, row.variantName].filter(Boolean).join(' · '), quantityScale: row.bulk?.scale ?? 1, displayUnit: row.bulk?.unit ?? null, unit: null,
}))))
// Read gap §4.2: «Disponible» shows when the backend sends availableAtSource (source, DRAFT only) or the search seeded it.
const showAvailable = computed(() => buffer.lines.some(row => row.available !== null))
// Audit M2: a quantity above what is available now is a known rejection; it blocks «Enviar» and says why.
const short = computed(() => buffer.lines.filter(exceedsAvailable).length)
const shortText = computed(() => short.value ? `${productsText(short.value)} ${plural(short.value, 'no alcanza', 'no alcanzan')} con lo disponible en ${props.sourceName}` : '')
// Integration smoke L6: nothing to send yet (no destination or no products) keeps «Enviar» disabled and says what is
// missing; «Guardar borrador» still validates on click with the errors under each field.
const missing = computed(() => {
  const parts = [!buffer.destTenantId ? 'elige la sucursal' : '', !buffer.lines.length ? 'agrega productos' : ''].filter(Boolean)
  return parts.length ? `Para enviar, ${parts.join(' y ')}` : ''
})
const blocker = computed(() => shortText.value || missing.value)
const blockerNote = computed(() => blocker.value && `No se puede enviar: ${blocker.value.charAt(0).toLowerCase()}${blocker.value.slice(1)}.`)
const summary = computed(() => productsText(buffer.lines.length))
async function valid() {
  attempted.value = true
  if (!issues.value.length) return true
  // Audit M7: the focus goes to the first field to fix, or to the banner.
  await nextTick()
  const target = formRef.value?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button, [data-invalid="true"] input') ?? formRef.value?.querySelector<HTMLElement>('.rc-alert')
  target?.focus()
  return false
}
async function save() { if (!props.disabled && await valid()) emit('save', serializeDraft(buffer)) }
async function send() {
  if (props.disabled || short.value || !await valid()) return
  emit('send', { input: serializeDraft(buffer), dirty: dirty.value || !props.transfer, pieces: pieces.value, destinationName: destinationName.value, short: short.value, ...(hasBulk.value ? { amountText: amountText.value } : {}) })
}
</script>

<template>
  <form ref="form" class="rc-form" :class="{ 'is-mobile': mobile }" novalidate @submit.prevent="canSend ? send() : save()">
    <div class="tr-panel-body">
      <slot name="error" />
      <div v-if="shown.length" role="alert" tabindex="-1" class="rc-alert">
        <strong><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ transfer ? 'Tus cambios no se han guardado' : 'No se guardó nada todavía' }}</strong>
        Revisa {{ plural(shown.length, 'un dato', `${shown.length} datos`) }}. Lo que capturaste sigue aquí.
      </div>
      <fieldset :disabled="disabled" class="rc-fieldset">
        <div class="tr-header-grid">
          <div class="order-field" :data-invalid="messagesAt('/destTenantId').length ? 'true' : undefined">
            <span id="draft-destination-label" class="tr-label">Envías a</span>
            <HfCombobox data-testid="draft-destination" label="Envías a" placeholder="Elige la sucursal" :items="branchItems" :model-value="buffer.destTenantId" :invalid="messagesAt('/destTenantId').length > 0" :disabled="disabled" @update:model-value="pickDestination" />
            <span v-for="(message, n) in messagesAt('/destTenantId')" :key="n" data-testid="field-error-destination" class="tr-field-error">{{ message }}</span>
          </div>
          <label class="order-field">
            <span class="tr-label">Nota para quien recibe <span class="tr-hint">(opcional)</span></span>
            <input v-model="buffer.notes" data-testid="draft-notes" type="text" maxlength="2000" placeholder="Ej. Para el fin de semana" />
          </label>
        </div>
        <div class="rc-tools tr-draft-tools">
          <div v-if="context.canReadProduct" class="tr-picker" data-testid="draft-product-picker">
            <TransferProductSearch :context="context" label="Agregar producto" placeholder="Escanea o busca para agregar" :disabled="disabled" @pick="addProduct" />
          </div>
          <p v-else class="order-warning">Para agregar productos necesitas permiso para ver productos.</p>
          <span class="rc-grow" />
          <p class="tr-policy"><UIcon name="i-lucide-clock" aria-hidden="true" />Lotes: <b>primero los que caducan antes</b> (los caducados nunca salen)</p>
        </div>
        <p v-for="(message, n) in messagesAt('/lines')" :key="n" data-testid="field-error-lines" class="tr-field-error">{{ message }}</p>
        <EmptyState v-if="!buffer.lines.length" title="Agrega lo que vas a enviar" description="Escanea cada producto o búscalo por nombre. El stock sale hasta que envías el traspaso." />
        <ul v-else-if="mobile" class="tr-cards" aria-label="Productos a enviar">
          <TransferDraftLine v-for="(row, index) in buffer.lines" :key="row.key" :row="row" :context="context" mobile :disabled="disabled" :messages="lineMessages(index)" :available="availableOf(row)" :available-text="shortageOf(row)?.availableText ?? null" :source-name="sourceName" :show-available="showAvailable" @update:row="updateLine(index, $event)" @remove="removeLine(index)" />
        </ul>
        <div v-else class="rc-lines" role="table" aria-label="Productos a enviar">
          <div class="tr-row is-draft tr-head" :class="{ 'has-available': showAvailable }" role="row">
            <span role="columnheader">Producto</span><span v-if="showAvailable" role="columnheader" class="rc-num" :title="`Disponible en ${sourceName}`">Disponible</span>
            <span role="columnheader" class="rc-center">Envías</span><span role="columnheader">Resultado</span><span role="columnheader"><span class="sr-only">Quitar</span></span>
          </div>
          <TransferDraftLine v-for="(row, index) in buffer.lines" :key="row.key" :row="row" :context="context" :mobile="false" :disabled="disabled" :messages="lineMessages(index)" :available="availableOf(row)" :available-text="shortageOf(row)?.availableText ?? null" :source-name="sourceName" :show-available="showAvailable" @update:row="updateLine(index, $event)" @remove="removeLine(index)" />
        </div>
      </fieldset>
    </div>
    <footer class="rc-foot" :class="{ 'is-mobile': mobile }">
      <div class="rc-summary" aria-live="polite">
        <span class="rc-summary-item">{{ summary }}</span>
        <span v-if="shortText" data-testid="draft-blocker" class="rc-summary-item is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ shortText }}</span>
        <span v-else-if="canSend && missing" data-testid="draft-send-missing" class="rc-summary-item">{{ missing }}</span>
        <span v-for="item in liveShortages" :key="item.lineId" class="rc-summary-item is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ item.text }}</span>
      </div>
      <div class="tr-total"><span>Salen de {{ sourceName }} al enviar</span><b class="hf-figure">{{ hasBulk ? amountText : piecesText(pieces) }}</b></div>
      <div class="rc-actions">
        <UButton v-if="canSave" type="button" data-testid="draft-save" color="neutral" variant="outline" :disabled="disabled" @click="save">Guardar borrador</UButton>
        <UButton v-else type="button" color="neutral" variant="outline" :disabled="disabled" @click="emit('close')">Cerrar</UButton>
        <button v-if="canSend" type="button" data-testid="draft-send" class="hf-primary-control" :disabled="disabled || Boolean(blocker)" :aria-describedby="blocker ? 'draft-blocker-note' : undefined" @click="send">
          <UIcon name="i-lucide-send" aria-hidden="true" />{{ mobile || !destinationName ? 'Enviar' : `Enviar a ${destinationName}` }}
        </button>
        <span v-if="blocker" id="draft-blocker-note" class="sr-only">{{ blockerNote }}</span>
      </div>
    </footer>
  </form>
</template>
