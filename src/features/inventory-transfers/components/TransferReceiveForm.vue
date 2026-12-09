<script setup lang="ts">
import { computed, nextTick, reactive, ref, useTemplateRef, watch } from 'vue'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import ReceiptChecklistSummary from '@/features/procurement/receipts/components/ReceiptChecklistSummary.vue'
import type { ChecklistBlocker } from '@/features/procurement/receipts/utils/receipt-checklist'
import type { BranchTransfer, ReceiveInput, ReceivePreview } from '../interfaces/transfer.types'
import { createReceiveRows, needsAttention, receiveSummary, serializeReceive, type ReceiveRow } from '../utils/transfer-receive'
import TransferReceiveRow from './TransferReceiveRow.vue'
import { plural, productsText } from '../utils/plural'

// Handoff 71 §10 as design 01 «Recibir»: it supposes everything arrived; rows with a difference, a warning or no
// destination open by themselves; the sticky summary links to what blocks «Recibir».
const props = defineProps<{ transfer: BranchTransfer; preview: ReceivePreview; context: OrderProductReadContext; mobile: boolean; disabled?: boolean; copyPrices: boolean | null }>()
const emit = defineEmits<{ submit: [input: ReceiveInput]; dirty: [value: boolean]; close: [] }>()
defineSlots<{ error?: () => unknown }>()
const formRef = useTemplateRef<HTMLFormElement>('form')

// The panel keys this component on the preview version; refreshes never reset what is typed.
const rows = ref<ReceiveRow[]>(createReceiveRows(props.transfer, props.preview))
const baseline = JSON.stringify(rows.value)
watch(rows, value => emit('dirty', JSON.stringify(value) !== baseline), { deep: true, flush: 'sync' })
const summary = computed(() => receiveSummary(rows.value))
const blocked = computed(() => summary.value.blockers.length > 0)
const sent = computed(() => rows.value.reduce((sum, row) => sum + row.sent, 0))
const differing = computed(() => rows.value.filter(row => row.quantity.trim() !== String(row.sent)).length)

// A row that needed attention once stays open while it is fixed; ▾ always wins.
const autoOpened = reactive(new Set<string>())
const toggled = reactive(new Map<string, boolean>())
watch(() => rows.value.filter(needsAttention).map(row => row.lineId), keys => { keys.forEach(key => autoOpened.add(key)) }, { immediate: true, flush: 'sync' })
const isExpanded = (row: ReceiveRow) => toggled.get(row.lineId) ?? autoOpened.has(row.lineId)
function toggle(row: ReceiveRow) { toggled.set(row.lineId, !isExpanded(row)) }
function update(index: number, row: ReceiveRow) { rows.value[index] = row }
function allIn() { if (!props.disabled) rows.value = rows.value.map(row => ({ ...row, quantity: String(row.sent) })) }

async function go(blocker: ChecklistBlocker) {
  const row = blocker.index !== null ? rows.value[blocker.index] : null
  if (!row) return
  toggled.set(row.lineId, true)
  await nextTick()
  const box = formRef.value?.querySelector<HTMLElement>(`[id="receive-line-${row.lineId}"]`)
  const target = blocker.field === 'note' ? box?.querySelector<HTMLElement>('[data-testid="surplus-note"]')
    : blocker.field === 'quantity' ? box?.querySelector<HTMLElement>('[data-testid="line-quantity"]')
      : box?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ?? box?.querySelector<HTMLElement>('[role="radio"]')
  ;(target ?? box)?.focus()
  box?.scrollIntoView?.({ block: 'nearest' })
}
function submit() {
  if (props.disabled || blocked.value) return
  emit('submit', serializeReceive(rows.value, props.preview.version))
}
const policyText = computed(() => props.preview.copyPolicy === 'AUTO' ? 'crear copia automáticamente' : 'preguntar')
</script>

<template>
  <form ref="form" class="rc-form" :class="{ 'is-mobile': mobile }" novalidate @submit.prevent="submit">
    <ReceiptChecklistSummary v-if="mobile" :summary="summary" placement="top" @go="go" />
    <div class="tr-panel-body">
      <slot name="error" />
      <div class="rc-quick" :class="{ 'is-mobile': mobile }">
        <UIcon v-if="!mobile" name="i-lucide-list-checks" aria-hidden="true" />
        <p class="rc-quick-message" role="status">
          <template v-if="!differing"><strong>Supusimos que llegó todo.</strong> Ajusta solo lo que llegó diferente.</template>
          <template v-else><strong>{{ productsText(differing) }} {{ plural(differing, 'llega', 'llegan') }} diferente a lo enviado.</strong> Están resaltados.</template>
        </p>
        <div class="rc-quick-actions">
          <UButton type="button" color="neutral" variant="outline" icon="i-lucide-check-check" :disabled="disabled || !differing" @click="allIn">Todo llegó completo</UButton>
        </div>
      </div>
      <p class="tr-policy"><UIcon name="i-lucide-sliders-horizontal" aria-hidden="true" />Productos nuevos: <b>{{ policyText }}</b></p>
      <fieldset :disabled="disabled" class="rc-fieldset">
        <ul v-if="mobile" class="tr-cards" aria-label="Productos del traspaso">
          <TransferReceiveRow v-for="(row, index) in rows" :key="row.lineId" :row="row" :index="index" :context="context" mobile :expanded="isExpanded(row)" :disabled="disabled"
            :source-name="transfer.source.name" :destination-name="transfer.destination.name" :copy-prices="copyPrices" @update:row="update(index, $event)" @toggle="toggle(row)" />
        </ul>
        <div v-else class="rc-lines" role="table" aria-label="Productos del traspaso">
          <div class="tr-row is-receive tr-head" role="row">
            <span role="columnheader">Producto</span><span role="columnheader" class="rc-num">Enviado</span><span role="columnheader" class="rc-center">Llega ahora</span>
            <span role="columnheader">Resultado</span><span role="columnheader">Se guarda en</span><span role="columnheader"><span class="sr-only">Detalle</span></span>
          </div>
          <TransferReceiveRow v-for="(row, index) in rows" :key="row.lineId" :row="row" :index="index" :context="context" :mobile="false" :expanded="isExpanded(row)" :disabled="disabled"
            :source-name="transfer.source.name" :destination-name="transfer.destination.name" :copy-prices="copyPrices" @update:row="update(index, $event)" @toggle="toggle(row)" />
        </div>
      </fieldset>
    </div>
    <footer class="rc-foot" :class="{ 'is-mobile': mobile }">
      <ReceiptChecklistSummary v-if="!mobile" :summary="summary" placement="footer" @go="go" />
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
