<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import type { ChecklistBlocker } from '@/features/procurement/receipts/utils/receipt-checklist'
import type { BranchTransfer, ReceiveInput, ReceivePreview, TransferScaleMismatch } from '../interfaces/transfer.types'
import { arrivesNothing, createReceiveRows, needsAttention, receivedOf, receiveSummary, rowAmountText, rowInputText, rowName, scanRow, serializeReceive, withScaleMismatches, type ReceiveRow } from '../utils/transfer-receive'
import { plural, productsText } from '../utils/plural'
import TransferChecklistSummary from './TransferChecklistSummary.vue'
import TransferReceiveRow from './TransferReceiveRow.vue'

// Handoff 71 §10 as design 01 «Recibir»: it supposes everything arrived; rows with a difference, a warning or no
// destination open by themselves; the sticky summary links to what blocks «Recibir». Audit M9: «Escanea o busca para
// sumar 1», «Todos / Revisar» and the branch policy («Productos nuevos: preguntar · costo: último costo · Cambiar»).
// `mismatches`: the rows the last receive refused with TRANSFER_SCALE_MISMATCH (§9, handoff 73 §10.2).
const props = defineProps<{ transfer: BranchTransfer; preview: ReceivePreview; context: OrderProductReadContext; mobile: boolean; disabled?: boolean; copyPrices: boolean | null; costPolicy?: string | null; canOpenSettings?: boolean; mismatches?: readonly TransferScaleMismatch[] }>()
const emit = defineEmits<{ submit: [input: ReceiveInput, copies: string[]]; dirty: [value: boolean]; close: []; 'open-settings': [] }>()
defineSlots<{ error?: () => unknown }>()
const formRef = useTemplateRef<HTMLFormElement>('form')

// The panel keys this component on the preview version; refreshes never reset what is typed.
const rows = ref<ReceiveRow[]>(createReceiveRows(props.transfer, props.preview))
const baseline = JSON.stringify(rows.value)
watch(rows, value => emit('dirty', JSON.stringify(value) !== baseline), { deep: true, flush: 'sync' })
// §9: mark exactly the rows the server named; applied once per answer (by content), so a later pick is never undone.
watch(() => JSON.stringify(props.mismatches ?? []), () => {
  if (props.mismatches?.length) rows.value = withScaleMismatches(rows.value, props.mismatches)
}, { immediate: true })
const summary = computed(() => receiveSummary(rows.value))
const blocked = computed(() => summary.value.blockers.length > 0)
// A bulk row counts as 1 (handoff 73 §12.15), like `summary.units`; it differs when its grams differ.
const sent = computed(() => rows.value.reduce((sum, row) => sum + (row.bulk ? 1 : row.sent), 0))
const differing = computed(() => rows.value.filter(row => row.bulk ? receivedOf(row) !== row.sent : row.quantity.trim() !== String(row.sent)).length)

// A row that needed attention once stays open while it is fixed; ▾ always wins.
const autoOpened = reactive(new Set<string>())
const toggled = reactive(new Map<string, boolean>())
watch(() => rows.value.filter(needsAttention).map(row => row.lineId), keys => { keys.forEach(key => autoOpened.add(key)) }, { immediate: true, flush: 'sync' })
const isExpanded = (row: ReceiveRow) => toggled.get(row.lineId) ?? autoOpened.has(row.lineId)
function toggle(row: ReceiveRow) { toggled.set(row.lineId, !isExpanded(row)) }
function update(index: number, row: ReceiveRow) { rows.value[index] = row }
function allIn() {
  if (props.disabled) return
  rows.value = rows.value.map(row => ({ ...row, quantity: rowInputText(row, row.sent) }))
  scanStatus.value = ''
}

// «Todos / Revisar»: «Revisar» keeps the rows that needed attention (they stay while being fixed).
type Filter = 'all' | 'review'
const filter = shallowRef<Filter>('all')
const reviewCount = computed(() => rows.value.filter(row => needsAttention(row) || autoOpened.has(row.lineId)).length)
const filterItems = computed(() => [{ label: `Todos ${rows.value.length}`, value: 'all' }, { label: `Revisar ${reviewCount.value}`, value: 'review' }])
const visible = computed(() => rows.value.map((row, index) => ({ row, index })).filter(({ row }) => filter.value === 'all' || needsAttention(row) || autoOpened.has(row.lineId)))
function pickFilter(value: string) { if (value === 'all' || value === 'review') filter.value = value }

// Scan or type, Enter adds one to the row whose SKU or name matches.
const scanText = shallowRef('')
const scanStatus = shallowRef('')
function scan() {
  const text = scanText.value.trim()
  if (!text || props.disabled) return
  const index = scanRow(rows.value, text)
  if (index < 0) { scanStatus.value = `«${text}» no está en este traspaso.`; return }
  const row = rows.value[index]!
  // A bulk row is weighed, not counted: the scan says to type its kg instead of adding 1 kg.
  if (row.bulk) { scanStatus.value = `${rowName(row)} se recibe en ${row.bulk.unit}: escribe cuánto llegó (se enviaron ${rowAmountText(row, row.sent)}).`; scanText.value = ''; return }
  const next = String((receivedOf(row) ?? 0) + 1)
  rows.value[index] = { ...row, quantity: next }
  scanStatus.value = `Se sumó 1 a ${rowName(row)}: llegan ${next} de ${row.sent}.`
  scanText.value = ''
}

async function go(blocker: ChecklistBlocker) {
  const row = blocker.index !== null ? rows.value[blocker.index] : null
  if (!row) return
  filter.value = 'all'
  toggled.set(row.lineId, true)
  await nextTick()
  const box = formRef.value?.querySelector<HTMLElement>(`[id="receive-line-${row.lineId}"]`)
  const target = blocker.field === 'note' ? box?.querySelector<HTMLElement>('[data-testid="surplus-note"]')
    : blocker.field === 'quantity' ? box?.querySelector<HTMLElement>('[data-testid="line-quantity"]')
      : box?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ?? box?.querySelector<HTMLElement>('[role="radio"]')
  ;(target ?? box)?.focus()
  box?.scrollIntoView?.({ block: 'nearest' })
}
// Audit A3: which lines create a new product here: COPY on a line with no match. §10.2: a COPY whose SKU or barcode
// already belongs to a product here (a row that had a MATCH) lands in that product, so it is not a new copy.
const copies = computed(() => rows.value.filter(row => !arrivesNothing(row) && row.choice === 'COPY' && row.proposal.mode === 'COPY').map(row => row.lineId))
function submit() {
  if (props.disabled || blocked.value) return
  emit('submit', serializeReceive(rows.value, props.preview.version), copies.value)
}
const policyText = computed(() => props.preview.copyPolicy === 'AUTO' ? 'crear copia automáticamente' : 'preguntar')
</script>

<template>
  <form ref="form" class="rc-form" :class="{ 'is-mobile': mobile }" novalidate @submit.prevent="submit">
    <TransferChecklistSummary v-if="mobile" :summary="summary" placement="top" @go="go" />
    <div class="tr-panel-body">
      <slot name="error" />
      <div class="rc-quick" :class="{ 'is-mobile': mobile }">
        <UIcon v-if="!mobile" name="i-lucide-list-checks" aria-hidden="true" />
        <p class="rc-quick-message" role="status">
          <template v-if="!differing"><strong>Supusimos que llegó todo.</strong> Ajusta solo lo que llegó diferente.</template>
          <template v-else><strong>{{ productsText(differing) }} {{ plural(differing, 'llega', 'llegan') }} diferente a lo enviado.</strong> Están resaltados.</template>
        </p>
        <div class="rc-quick-actions tr-quick-actions">
          <UButton type="button" color="neutral" variant="outline" icon="i-lucide-check-check" class="tr-nowrap" :disabled="disabled || !differing" @click="allIn">{{ mobile ? 'Todo completo' : 'Todo llegó completo' }}</UButton>
        </div>
      </div>
      <div class="rc-tools tr-receive-tools">
        <div class="rc-scan">
          <UIcon name="i-lucide-scan-barcode" class="rc-scan-icon" aria-hidden="true" />
          <input v-model="scanText" data-testid="receive-scan" class="rc-scan-input" type="search" enterkeyhint="done" autocomplete="off" :placeholder="mobile ? 'Escanea o busca' : 'Escanea o busca para sumar 1'"
            aria-label="Escanear código o buscar producto para sumar una pieza" :disabled="disabled" @keydown.enter.prevent="scan" />
        </div>
        <HfSegmented v-if="!mobile && rows.length > 1" label="Mostrar" :items="filterItems" :model-value="filter" @update:model-value="pickFilter" />
        <span class="rc-grow" />
        <p class="tr-policy">
          <UIcon name="i-lucide-sliders-horizontal" aria-hidden="true" />Productos nuevos: <b>{{ policyText }}</b><template v-if="costPolicy"> · costo: <b>{{ costPolicy.toLowerCase() }}</b></template>
          <button v-if="canOpenSettings" type="button" class="rc-link" @click="emit('open-settings')">Cambiar</button>
        </p>
      </div>
      <p data-testid="receive-scan-status" class="order-hint rc-scan-status" role="status" aria-live="polite">{{ scanStatus }}</p>
      <fieldset :disabled="disabled" class="rc-fieldset">
        <ul v-if="mobile" class="tr-cards" aria-label="Productos del traspaso">
          <TransferReceiveRow v-for="{ row, index } in visible" :key="row.lineId" :row="row" :index="index" :context="context" mobile :expanded="isExpanded(row)" :disabled="disabled"
            :source-name="transfer.source.name" :destination-name="transfer.destination.name" :copy-prices="copyPrices" @update:row="update(index, $event)" @toggle="toggle(row)" />
        </ul>
        <div v-else class="rc-lines" role="table" aria-label="Productos del traspaso">
          <div class="tr-row is-receive tr-head" role="row">
            <span role="columnheader">Producto</span><span role="columnheader" class="rc-num">Enviado</span><span role="columnheader" class="rc-center">Llega ahora</span>
            <span role="columnheader">Resultado</span><span role="columnheader">Se guarda en</span><span role="columnheader"><span class="sr-only">Detalle</span></span>
          </div>
          <TransferReceiveRow v-for="{ row, index } in visible" :key="row.lineId" :row="row" :index="index" :context="context" :mobile="false" :expanded="isExpanded(row)" :disabled="disabled"
            :source-name="transfer.source.name" :destination-name="transfer.destination.name" :copy-prices="copyPrices" @update:row="update(index, $event)" @toggle="toggle(row)" />
          <p v-if="!visible.length" class="rc-filter-empty">Nada que revisar. <button type="button" class="rc-link" @click="filter = 'all'">Ver todos</button></p>
        </div>
      </fieldset>
    </div>
    <footer class="rc-foot" :class="{ 'is-mobile': mobile }">
      <TransferChecklistSummary v-if="!mobile" :summary="summary" placement="footer" @go="go" />
      <div class="tr-total"><span>Llegan</span><b class="hf-figure">{{ summary.units }} de {{ sent }}</b></div>
      <div class="rc-actions">
        <UButton type="button" color="neutral" variant="outline" :disabled="disabled" @click="emit('close')">Cancelar</UButton>
        <button type="button" data-testid="submit-receive" class="hf-primary-control" :disabled="disabled || blocked" aria-describedby="receive-summary-note" @click="submit">
          <UIcon name="i-lucide-package-check" aria-hidden="true" />{{ mobile ? 'Recibir' : `Recibir en ${transfer.destination.name}` }}
        </button>
        <span id="receive-summary-note" class="sr-only">{{ blocked ? 'No se puede recibir todavía: revisa lo marcado en el resumen.' : '' }}</span>
      </div>
    </footer>
  </form>
</template>
