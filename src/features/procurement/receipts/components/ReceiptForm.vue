<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, shallowRef, useTemplateRef, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { useSuppliers } from '@/features/procurement/suppliers/composables/useSuppliers'
import { usePurchaseOrderProducts, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { purchaseOrderProductsApi, type CatalogCost } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { lineSubtotalOf, sumByBasis } from '@/features/procurement/purchase-orders/utils/order-money'
import OrderReferencePicker, { type OrderReferenceOption } from '@/features/procurement/purchase-orders/components/OrderReferencePicker.vue'
import OrderTotals from '@/features/procurement/purchase-orders/components/OrderTotals.vue'
import type { CostPolicy, CreateReceiptInput } from '../interfaces/goods-receipt.types'
import { useReceiptCatalogCosts } from '../composables/useReceiptCatalogCosts'
import {
  arrivingBuffer, arrivingOf, offersOrderLine, checklistSummary, costChangeOf, costMoves, effectivePolicy, isComplete, isNotArriving, lineStatus, onScreenIssues,
  scanMatch, stepQuantity, withQuantity, withStarterLot, type ChecklistBlocker,
} from '../utils/receipt-checklist'
import type { BulkScale } from '@/features/POS/products/utils/bulk'
import { createReceiptBuffer, lineAmountText, lineDecimalText, lineInputText, lineQuantity, orderLineOf, RECEIPT_FORM_ID, outsideLine, receiptErrors, serializeReceipt, type BulkLookup, type OverReceiptSettings, type ReceiptLineBuffer } from '../utils/receipt-form'
import { costPolicyHelp, costPolicyItems, costPolicyLabels } from '../utils/receipt-presentation'
import ReceiptChecklistSummary from './ReceiptChecklistSummary.vue'
import ReceiptLineEditor from './ReceiptLineEditor.vue'
import ReceiptPaymentSection from './ReceiptPaymentSection.vue'
import '../styles/receipt-checklist.css'

// One form for both cases of handoff 69 §8: a receipt of `order` (prefilled with its pending lines) or, without
// it, a direct purchase. `settings` is null when the branch settings cannot be read; the server still applies them.
// Design 01 «Lista de verificación»: it starts as if everything pending arrived and the person adjusts what differs.
const props = defineProps<{
  order: PurchaseOrder | null
  context: OrderProductReadContext & { canReadSupplier: boolean }
  settings: (OverReceiptSettings & { defaultCostPolicy?: CostPolicy }) | null
  disabled?: boolean
  // Handoff 73 §10.1: the products of the order sold in bulk (received in kg), read before the form opens.
  bulkProducts?: Readonly<Record<string, BulkScale | null>>
}>()
const emit = defineEmits<{ submit: [input: CreateReceiptInput]; dirty: [value: boolean] }>()
defineSlots<{ actions?: (props: { mobile: boolean }) => unknown }>()
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
const formRef = useTemplateRef<HTMLFormElement>('form')

// The parent keys this component on each new receipt; query refreshes never reset what is typed.
const bulkOf: BulkLookup = productId => props.bulkProducts?.[productId] ?? null
const initial = createReceiptBuffer(props.order, null, bulkOf)
const buffer = reactive({ ...initial, lines: initial.lines.map(withStarterLot) })
const baseline = JSON.stringify(buffer)
watch(buffer, () => emit('dirty', JSON.stringify(buffer) !== baseline), { flush: 'sync' })
const attempted = shallowRef(false)
// Order lines at 0 «no llegó»: they never reach the body, as removing them did; paths come back to the rows on screen.
const submission = computed(() => arrivingBuffer(buffer))
const issues = computed(() => onScreenIssues(receiptErrors(submission.value.buffer, props.settings), submission.value.indexes, buffer.lines.length))
const messages = computed(() => {
  const grouped: Record<string, string[]> = {}
  if (attempted.value) for (const issue of issues.value) (grouped[issue.path] ??= []).push(issue.message)
  return grouped
})

const suppliers = useSuppliers(() => ({ ...props.context, canRead: props.context.canReadSupplier && !props.order }))
const { search: supplierSearch, items: supplierItems, error: supplierError, isFetching: supplierFetching, hasNext: supplierNext, hasPrevious: supplierPrevious } = suppliers
const supplierOption = shallowRef<OrderReferenceOption | null>(null)
const supplierOptions = computed(() => supplierItems.value.map(item => ({ id: item.id, label: item.displayName })))
function selectSupplier(option: OrderReferenceOption | null) {
  if (props.disabled) return
  supplierOption.value = option
  buffer.supplierId = option?.id ?? null
}

const products = usePurchaseOrderProducts(() => props.context)
const { search: productSearch, items: productItems, resultsFor: productResultsFor, error: productError, isFetching: productFetching, hasNext: productNext, hasPrevious: productPrevious } = products
const picking = shallowRef(false)
const productOptions = computed(() => productItems.value.map(item => ({ id: item.id, label: item.name })))
// D30: the current cost of each product shows how this delivery moves it; an added product gets it proposed,
// never over a typed one.
const { costs } = useReceiptCatalogCosts(() => buffer.lines, (key: string, productId: string, cost: CatalogCost | null) => {
  const line = buffer.lines.find(item => item.key === key)
  if (cost && line && line.orderLineId === null && line.variantId === null && line.productId === productId && !line.amount) Object.assign(line, { amount: cost.amount, taxBasis: cost.taxBasis })
})
function addProduct(option: OrderReferenceOption | null) {
  const product = productItems.value.find(item => item.id === option?.id)
  if (!product || props.disabled) return
  buffer.lines.push(withStarterLot(outsideLine(product)))
  picking.value = false
  scanStatus.value = ''
}
// «Buscar producto» and «Agregar producto» open the search at once: the picker shows, scrolls into view, takes the
// focus on its trigger, and opens its list (OrderReferencePicker auto-open moves the focus into the search).
async function openPicker() {
  if (props.disabled || !props.context.canReadProduct) return
  picking.value = true
  await nextTick()
  const box = formRef.value?.querySelector<HTMLElement>('[data-testid="receipt-product-picker"]')
  if (!box) return
  box.scrollIntoView?.({ block: 'nearest' })
  ;(box.querySelector<HTMLElement>('button, input') ?? box).focus()
}
// Order lines not in the receipt (removed, or nothing pending, as on a RECEIVED order) can be added back to
// receive more on them, under the branch over-receipt policy (owner 2026-12-09).
const orderLineItems = computed(() => (props.order?.lines ?? [])
  .filter(line => !buffer.lines.some(item => item.orderLineId === line.lineId) && orderLineOf(props.order!, line.lineId, bulkOf) !== null && offersOrderLine(line))
  .map(line => {
    const display = props.order!.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
    return { label: [display?.productName || 'Sin nombre', display?.variantName].filter(Boolean).join(' · '), value: line.lineId }
  }))
function orderLine(lineId: string): ReceiptLineBuffer | null {
  const line = props.order ? orderLineOf(props.order, lineId, bulkOf) : null
  return line ? withStarterLot({ ...line, quantity: line.quantity || '0' }) : null
}
function addOrderLine(value: string | string[] | null) {
  if (typeof value !== 'string' || !props.order || props.disabled) return
  const line = orderLine(value)
  if (line && !buffer.lines.some(item => item.orderLineId === value)) buffer.lines.push(line)
}
// «Recibir mercancía adicional»: every line of a received order at 0, to count what came on top.
function receiveAdditional() {
  if (props.disabled) return
  for (const item of orderLineItems.value) addOrderLine(item.value)
}
const allReceived = computed(() => Boolean(props.order?.lines.length) && props.order!.lines.every(line => !line.pendingQuantity || /^0+(\.0+)?$/.test(line.pendingQuantity)))
function updateLine(index: number, line: ReceiptLineBuffer) { buffer.lines[index] = line }
function removeLine(index: number) {
  const [line] = buffer.lines.splice(index, 1)
  if (line) { toggled.delete(line.key); autoOpened.delete(line.key) }
}

const INHERIT = '__branch'
const branchDefault = computed(() => props.settings?.defaultCostPolicy)
const policyItems = computed(() => costPolicyItems(branchDefault.value ? `La de la sucursal (${costPolicyLabels[branchDefault.value]})` : 'La de la sucursal', INHERIT))
const policyHelp = computed(() => {
  const policy = buffer.costPolicy || branchDefault.value
  return policy ? costPolicyHelp[policy] : 'Se aplica la política de costo configurada en la sucursal.'
})
function pickPolicy(value: string | string[] | null) { if (typeof value === 'string') buffer.costPolicy = value === INHERIT ? '' : value as CostPolicy }
// What a line «Como la recepción» gets: the receipt's own policy, or the branch's.
const receiptPolicyLabel = computed(() => buffer.costPolicy ? costPolicyLabels[buffer.costPolicy] : policyItems.value[0]!.label)

// The checklist: result, cost change and attention of every row, and the footer summary.
const statuses = computed(() => buffer.lines.map(line => lineStatus(line, props.settings, { withOrder: Boolean(props.order), attempted: attempted.value })))
const policies = computed(() => buffer.lines.map(line => effectivePolicy(line, buffer, branchDefault.value)))
const costChanges = computed(() => buffer.lines.map((line, index) => costChangeOf(line, costs.get(line.key), policies.value[index]!)))
const issuePaths = computed(() => attempted.value ? issues.value.map(issue => issue.path) : [])
const summary = computed(() => checklistSummary({ lines: buffer.lines, statuses: statuses.value, costChanges: costChanges.value, settings: props.settings, issuePaths: issuePaths.value }))
const needsAttention = (line: ReceiptLineBuffer, index: number) => {
  const status = statuses.value[index]!
  if (status.kind === 'over' || status.kind === 'lot' || status.kind === 'invalid') return true
  if (!isNotArriving(line) && costMoves(costChanges.value[index]!)) return true
  if (line.orderLineId === null && (!line.amount || !line.taxBasis || (line.hasVariants === true && !line.variantId))) return true
  return issuePaths.value.some(path => path.startsWith(`/lines/${index}/`))
}
// A row that needed attention once stays open while it is fixed; ▾ always wins.
const autoOpened = reactive(new Set<string>())
const toggled = reactive(new Map<string, boolean>())
watch(() => buffer.lines.filter((line, index) => needsAttention(line, index)).map(line => line.key), keys => { keys.forEach(key => autoOpened.add(key)) }, { immediate: true })
const isExpanded = (line: ReceiptLineBuffer) => toggled.get(line.key) ?? autoOpened.has(line.key)
function toggle(line: ReceiptLineBuffer) { toggled.set(line.key, !isExpanded(line)) }

type Filter = 'all' | 'review' | 'complete'
const filter = shallowRef<Filter>('all')
const reviewing = (index: number) => (!isComplete(statuses.value[index]!) && statuses.value[index]!.kind !== 'idle')
  || (!isNotArriving(buffer.lines[index]!) && costMoves(costChanges.value[index]!))
const counts = computed(() => {
  const review = buffer.lines.filter((_, index) => reviewing(index)).length
  const complete = buffer.lines.filter((_, index) => isComplete(statuses.value[index]!) && !reviewing(index)).length
  return { all: buffer.lines.length, review, complete }
})
const filterItems = computed(() => [
  { label: `Todos ${counts.value.all}`, value: 'all' }, { label: `Revisar ${counts.value.review}`, value: 'review' }, { label: `Completos ${counts.value.complete}`, value: 'complete' },
])
const visible = computed(() => buffer.lines.map((line, index) => ({ line, index })).filter(({ index }) =>
  filter.value === 'all' || (filter.value === 'review' ? reviewing(index) : isComplete(statuses.value[index]!) && !reviewing(index))))
function pickFilter(value: string) { if (value === 'all' || value === 'review' || value === 'complete') filter.value = value }

// «Todo llegó completo» / «Empezar en cero» act on the lines of the order.
const orderLines = computed(() => buffer.lines.filter(line => line.orderLineId !== null))
const pendingLines = computed(() => orderLines.value.filter(line => (line.pendingQuantity ?? 0) > 0))
const differing = computed(() => orderLines.value.filter(line => arrivingOf(line) !== (line.pendingQuantity ?? 0) || (!isNotArriving(line) && lineQuantity(line) === null)).length)
const allZero = computed(() => orderLines.value.every(isNotArriving))
function setAll(quantity: (line: ReceiptLineBuffer) => string) {
  if (props.disabled) return
  buffer.lines = buffer.lines.map(line => line.orderLineId === null ? line : withQuantity(line, quantity(line)))
}
const allIn = () => setAll(line => lineInputText(line, line.pendingQuantity ?? 0))
const allOut = () => setAll(() => '0')

// Scan or type, Enter adds one: a product name on the receipt first, then the catalog (a barcode or SKU search).
const scanText = shallowRef('')
const scanStatus = shallowRef('')
let scanRequest: AbortController | null = null
onBeforeUnmount(() => scanRequest?.abort())
function bump(index: number) {
  const line = buffer.lines[index]!
  // §10.1: a bulk product is weighed, not counted; a scan points at its kg field instead of adding 1 kg.
  if (line.bulk) {
    scanStatus.value = `${[line.name || 'El producto', line.variantName].filter(Boolean).join(' · ')} se recibe en ${line.bulk.unit}: escribe cuánto llegó${line.pendingQuantity !== null ? ` (pendiente ${lineAmountText(line, line.pendingQuantity)})` : ''}.`
    scanText.value = ''
    return
  }
  const next = withQuantity(line, stepQuantity(line, 1))
  buffer.lines[index] = next
  const name = [line.name || 'el producto', line.variantName].filter(Boolean).join(' · ')
  scanStatus.value = `Se sumó 1 a ${name}: llegan ${next.quantity}${line.pendingQuantity !== null ? ` de ${line.pendingQuantity} pendientes` : ''}.`
  scanText.value = ''
}
async function scan() {
  const text = scanText.value.trim()
  if (!text || props.disabled) return
  const index = scanMatch(buffer.lines, text)
  if (index >= 0) return bump(index)
  if (!props.context.canReadProduct) { scanStatus.value = `«${text}» no está en esta recepción.`; return }
  scanRequest?.abort()
  const controller = new AbortController()
  scanRequest = controller
  try {
    const found = await purchaseOrderProductsApi.list({ search: text, page: 1, limit: 5 }, controller.signal)
    if (controller.signal.aborted) return
    const matches = buffer.lines.map((line, at) => ({ line, at })).filter(({ line }) => found.some(product => product.id === line.productId))
    if (matches.length === 1) return bump(matches[0]!.at)
  } catch {
    if (controller.signal.aborted) return
  }
  productSearch.value = text
  picking.value = true
  scanText.value = ''
  scanStatus.value = `«${text}» no está en esta recepción: elige el producto para agregarlo.`
}

// An estimate while typing (quantity × cost per tax basis) of what arrives; the receipt keeps the server's totals.
const totals = computed(() => sumByBasis(submission.value.buffer.lines.map(line => {
  const quantity = lineDecimalText(line)
  const amount = quantity !== null ? lineSubtotalOf(quantity, line.amount) : null
  return amount && line.taxBasis ? { amount, taxBasis: line.taxBasis } : null
})))
// Pieces are never added to kg (handoff 73 §12.15): the bulk lines that arrive are counted apart.
const unitsText = computed(() => {
  const pieces = `${summary.value.units} ${summary.value.units === 1 ? 'pieza' : 'piezas'}`
  const bulk = summary.value.bulk ?? 0
  if (!bulk) return pieces
  const granel = `${bulk} ${bulk === 1 ? 'producto' : 'productos'} a granel`
  return summary.value.units ? `${pieces} · ${granel}` : granel
})
const issueCount = computed(() => attempted.value ? issues.value.length : 0)
// At most three distinct messages; the rest are on their fields and in the summary links.
const issueTexts = computed(() => [...new Set(issues.value.map(issue => issue.message))].slice(0, 3))
const paymentOpen = shallowRef(false)

// A link of the summary opens its row (or the payment) and focuses what is missing.
async function go(blocker: ChecklistBlocker) {
  if (blocker.target === 'payment') {
    if (mobile.value) { paymentOpen.value = true; return }
    await nextTick()
    formRef.value?.querySelector<HTMLElement>('#receipt-payment [role="radio"]')?.focus()
    return
  }
  if (blocker.target === 'supplier') { formRef.value?.querySelector<HTMLElement>('.rc-supplier button, .rc-supplier input')?.focus(); return }
  const line = blocker.index !== null ? buffer.lines[blocker.index] : null
  if (!line) return
  filter.value = 'all'
  toggled.set(line.key, true)
  await nextTick()
  const row = formRef.value?.querySelector<HTMLElement>(`[id="receipt-line-${line.key}"]`)
  const fields = (selector: string) => Array.from(row?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(selector) ?? [])
  const target = blocker.field === 'lot' ? fields('[data-testid="lot-number"], [data-testid="lot-expiration"]').find(input => !input.value.trim())
    : blocker.field === 'note' ? fields('[data-testid="line-over-note"]')[0]
      : blocker.field === 'quantity' ? fields('[data-testid="line-quantity"]')[0]
        : fields('[aria-invalid="true"]')[0]
  ;(target ?? row)?.focus()
  row?.scrollIntoView?.({ block: 'nearest' })
}

function submit() {
  if (props.disabled) return
  attempted.value = true
  if (issues.value.length) return
  emit('submit', serializeReceipt(submission.value.buffer))
}
</script>

<template>
  <form :id="RECEIPT_FORM_ID" ref="form" class="rc-form" :class="{ 'is-mobile': mobile }" novalidate @submit.prevent="submit">
    <div class="rc-body">
      <div v-if="issueCount" data-testid="receipt-issues" role="alert" class="rc-alert">
        <strong><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />No se registró nada todavía</strong>
        Revisa {{ issueCount === 1 ? 'un dato' : `${issueCount} datos` }} antes de registrar la recepción.{{ buffer.lines.length ? ' Tus cantidades siguen aquí.' : '' }}
        <!-- Report 7.7: name what blocks (for example the payment); a partial delivery is never the problem. -->
        <ul data-testid="receipt-issue-list" class="rc-alert-list"><li v-for="text in issueTexts" :key="text">{{ text }}</li></ul>
      </div>
      <p v-if="buffer.skipped.length" data-testid="receipt-skipped" role="status" class="order-warning">
        Por ahora solo se reciben cantidades enteras. No se incluyeron: {{ buffer.skipped.map(item => `${item.name} (pendiente ${item.pending})`).join(', ') }}.
      </p>
      <ReceiptChecklistSummary v-if="mobile && buffer.lines.length" :summary="summary" placement="top" @go="go" />
      <fieldset :disabled="disabled" class="rc-fieldset">
        <div v-if="!order" class="order-field rc-supplier">
          <span>Proveedor</span>
          <OrderReferencePicker v-model:search-term="supplierSearch" :model-value="supplierOption" label="Elegir proveedor" :items="supplierOptions" placeholder="Seleccionar proveedor" search-placeholder="Buscar proveedor activo..." :loading="supplierFetching" :disabled="disabled" :error="!!supplierError" :has-next="supplierNext" :has-previous="supplierPrevious" @update:model-value="selectSupplier" @previous="suppliers.back" @next="suppliers.next" @retry="suppliers.refresh" />
          <span v-for="(message, n) in messages['/supplierId']" :key="n" class="order-warning">{{ message }}</span>
          <span v-if="!messages['/supplierId']" class="order-hint">Para compras sin proveedor fijo, usa el proveedor genérico de tu sucursal (por ejemplo «VARIOS»).</span>
        </div>

        <div v-if="pendingLines.length" class="rc-quick" :class="{ 'is-mobile': mobile }">
          <UIcon v-if="!mobile" name="i-lucide-list-checks" aria-hidden="true" />
          <p data-testid="receipt-quick-message" class="rc-quick-message" role="status">
            <template v-if="!differing"><strong>Supusimos que llegó todo lo pendiente.</strong> Ajusta solo lo que llegó diferente.</template>
            <template v-else><strong>{{ differing }} {{ differing === 1 ? 'producto con cantidad distinta' : 'productos con cantidad distinta' }} a lo pendiente.</strong> Se registra tal cual: lo que falte sigue pendiente en la orden.</template>
          </p>
          <div class="rc-quick-actions">
            <UButton type="button" color="neutral" variant="outline" icon="i-lucide-check-check" data-testid="receipt-all-in" :disabled="disabled || !differing" @click="allIn">Todo llegó completo</UButton>
            <UButton type="button" color="neutral" variant="ghost" data-testid="receipt-all-zero" :disabled="disabled || allZero" @click="allOut">Empezar en cero</UButton>
          </div>
        </div>
        <p v-else-if="orderLines.length" data-testid="receipt-quick-message" class="order-hint" role="status">Ya llegó todo lo pedido. Suma lo que llegó de más: se aplica la regla de sobre-recepción de la sucursal.</p>

        <div class="rc-tools">
          <div class="rc-scan">
            <UIcon name="i-lucide-scan-barcode" class="rc-scan-icon" aria-hidden="true" />
            <input v-model="scanText" data-testid="receipt-scan" class="rc-scan-input" type="search" enterkeyhint="done" autocomplete="off" :placeholder="mobile ? 'Escanea o busca' : 'Escanea o busca para sumar 1'" aria-label="Escanear código o buscar producto para sumar una pieza" :disabled="disabled" @keydown.enter.prevent="scan" />
          </div>
          <HfSegmented v-if="!mobile && buffer.lines.length > 1" label="Mostrar" :items="filterItems" :model-value="filter" @update:model-value="pickFilter" />
          <span v-if="!mobile" class="rc-grow" />
          <label v-if="!mobile" class="rc-policy">Costo al recibir
            <HfCombobox data-testid="receipt-cost-policy" label="Política de costo de la recepción" :items="policyItems" :model-value="buffer.costPolicy || INHERIT" :disabled="disabled" @update:model-value="pickPolicy" />
          </label>
        </div>
        <p data-testid="receipt-scan-status" class="order-hint rc-scan-status" role="status" aria-live="polite">{{ scanStatus }}</p>
        <p v-if="!mobile" class="order-hint rc-policy-help">{{ policyHelp }} Puedes cambiarla en cada producto.</p>

        <div v-if="picking" data-testid="receipt-product-picker" class="order-picker" tabindex="-1">
          <h3>Agregar producto</h3>
          <OrderReferencePicker v-model:search-term="productSearch" :model-value="null" label="Elegir producto" :results-for="productResultsFor" :auto-open="true" :items="productOptions" placeholder="Seleccionar producto" search-placeholder="Buscar producto..." :loading="productFetching" :disabled="disabled" :error="!!productError" :has-next="productNext" :has-previous="productPrevious" @update:model-value="addProduct" @previous="products.back" @next="products.next" @retry="products.refresh" />
          <div class="order-actions"><UButton type="button" color="neutral" variant="outline" :disabled="disabled" @click="picking = false">Cerrar búsqueda</UButton></div>
        </div>
        <label v-if="orderLineItems.length && buffer.lines.length" class="order-field">Agregar renglón de la orden
          <HfCombobox data-testid="receipt-add-order-line" label="Agregar renglón de la orden" placeholder="Elige un producto de la orden" :items="orderLineItems" :model-value="null" :disabled="disabled" @update:model-value="addOrderLine" />
        </label>
        <p v-for="(message, n) in messages['/lines']" :key="n" class="order-warning">{{ message }}</p>

        <EmptyState v-if="order && !buffer.lines.length && allReceived" data-testid="receipt-all-received" icon="i-lucide-circle-check" title="Ya llegó todo lo de esta orden"
          description="Si llegó algo de más o un producto que no estaba en la orden, regístralo aquí. Se aplica la regla de sobre-recepción de la sucursal."
          action-label="Recibir mercancía adicional" action-icon="i-lucide-plus" action-test-id="receipt-receive-additional" @action="receiveAdditional" />
        <EmptyState v-else-if="!buffer.lines.length && !order" data-testid="receipt-empty" title="Agrega lo que llegó" description="Escanea cada producto o búscalo por nombre. Después ajustas cantidad, costo y lote."
          :action-label="context.canReadProduct ? 'Buscar producto' : undefined" action-icon="i-lucide-search" action-test-id="receipt-empty-search" @action="openPicker" />
        <p v-else-if="!buffer.lines.length" class="order-empty">No hay productos en esta recepción.</p>
        <template v-else>
          <ul v-if="mobile" class="rc-cards" aria-label="Productos de la recepción">
            <ReceiptLineEditor v-for="{ line, index } in visible" :key="line.key" :model-value="line" :index="index" :context="context" :disabled="disabled" :messages="messages" :settings="settings" :from-order="Boolean(order)" mobile :expanded="isExpanded(line)" :status="statuses[index]!" :cost-change="costChanges[index]!" :policy="policies[index]!" :receipt-policy-label="receiptPolicyLabel" @update:model-value="updateLine(index, $event)" @toggle="toggle(line)" @remove="removeLine(index)" />
          </ul>
          <div v-else class="rc-lines" :class="{ 'is-direct': !order }" role="table" :aria-label="order ? 'Productos de la orden' : 'Productos de la compra'">
            <div class="rc-head" role="rowgroup">
              <div class="rc-row rc-head-row" role="row">
                <span role="columnheader">Producto</span>
                <!-- Report N1: a direct purchase has no order to compare with, so no Pedido / Ya recibido columns. -->
                <template v-if="order"><span role="columnheader" class="rc-num">Pedido</span><span role="columnheader" class="rc-num">Ya recibido</span></template>
                <span role="columnheader" class="rc-center">Llega ahora</span><span role="columnheader">Resultado</span><span role="columnheader">Costo unitario</span><span role="columnheader"><span class="sr-only">Detalle</span></span>
              </div>
            </div>
            <ReceiptLineEditor v-for="{ line, index } in visible" :key="line.key" :model-value="line" :index="index" :context="context" :disabled="disabled" :messages="messages" :settings="settings" :from-order="Boolean(order)" :mobile="false" :expanded="isExpanded(line)" :status="statuses[index]!" :cost-change="costChanges[index]!" :policy="policies[index]!" :receipt-policy-label="receiptPolicyLabel" @update:model-value="updateLine(index, $event)" @toggle="toggle(line)" @remove="removeLine(index)" />
            <p v-if="!visible.length" class="rc-filter-empty">Nada que mostrar con este filtro. <button type="button" class="rc-link" @click="filter = 'all'">Ver todos</button></p>
          </div>
        </template>
        <!-- Report 7.15: one way in at a time. The empty direct purchase already offers «Buscar producto», and an open search needs no second button. -->
        <button v-if="(buffer.lines.length || order) && !picking" type="button" data-testid="receipt-add-product" class="rc-add" :disabled="disabled || !context.canReadProduct" @click="openPicker">
          <UIcon name="i-lucide-plus" aria-hidden="true" />{{ order ? 'Agregar producto fuera de la orden' : 'Agregar producto' }}
        </button>

        <label v-if="mobile" class="order-field">Costo al recibir
          <HfCombobox data-testid="receipt-cost-policy" label="Política de costo de la recepción" :items="policyItems" :model-value="buffer.costPolicy || INHERIT" :disabled="disabled" @update:model-value="pickPolicy" />
          <span class="order-hint">{{ policyHelp }} Puedes cambiarla en cada producto.</span>
        </label>
        <ReceiptPaymentSection v-model:status="buffer.paymentStatus" v-model:due-date="buffer.dueDate" v-model:invoice="buffer.supplierInvoiceNumber" v-model:received-at="buffer.receivedAt" v-model:note="buffer.note" v-model:open="paymentOpen" :mobile="mobile" :disabled="disabled" :messages="messages" />
      </fieldset>
    </div>
    <footer class="rc-foot" :class="{ 'is-mobile': mobile }">
      <ReceiptChecklistSummary v-if="!mobile" :summary="summary" placement="footer" @go="go" />
      <div class="rc-total">
        <span>{{ unitsText }} · total estimado</span>
        <OrderTotals v-bind="totals" hide-label />
      </div>
      <slot name="actions" :mobile="mobile" />
    </footer>
  </form>
</template>
