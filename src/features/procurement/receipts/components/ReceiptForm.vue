<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, shallowRef, watch } from 'vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { useSuppliers } from '@/features/procurement/suppliers/composables/useSuppliers'
import { usePurchaseOrderProducts, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { purchaseOrdersApi } from '@/features/procurement/purchase-orders/api/purchase-orders.api'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { lineSubtotalOf, sumByBasis } from '@/features/procurement/purchase-orders/utils/order-money'
import OrderReferencePicker, { type OrderReferenceOption } from '@/features/procurement/purchase-orders/components/OrderReferencePicker.vue'
import OrderTotals from '@/features/procurement/purchase-orders/components/OrderTotals.vue'
import type { CostPolicy, CreateReceiptInput } from '../interfaces/goods-receipt.types'
import { createReceiptBuffer, integerQuantity, orderLineOf, RECEIPT_FORM_ID, outsideLine, receiptErrors, serializeReceipt, type OverReceiptSettings, type ReceiptLineBuffer } from '../utils/receipt-form'
import { costPolicyHelp, costPolicyItems, costPolicyLabels } from '../utils/receipt-presentation'
import ReceiptLineEditor from './ReceiptLineEditor.vue'
import ReceiptPaymentFields from './ReceiptPaymentFields.vue'

// One form for both cases of handoff 69 §8: a receipt of `order` (prefilled with its pending lines) or, without
// it, a direct purchase. `settings` is null when the branch settings cannot be read; the server still applies them.
const props = defineProps<{
  order: PurchaseOrder | null
  context: OrderProductReadContext & { canReadSupplier: boolean }
  settings: (OverReceiptSettings & { defaultCostPolicy?: CostPolicy }) | null
  disabled?: boolean
}>()
const emit = defineEmits<{ submit: [input: CreateReceiptInput]; dirty: [value: boolean] }>()
// The parent keys this component on each new receipt; query refreshes never reset what is typed.
const buffer = reactive(createReceiptBuffer(props.order))
const baseline = JSON.stringify(buffer)
watch(buffer, () => emit('dirty', JSON.stringify(buffer) !== baseline), { flush: 'sync' })
const attempted = shallowRef(false)
const issues = computed(() => receiptErrors(buffer, props.settings))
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
const { search: productSearch, items: productItems, error: productError, isFetching: productFetching, hasNext: productNext, hasPrevious: productPrevious } = products
const picking = shallowRef(false)
const productOptions = computed(() => productItems.value.map(item => ({ id: item.id, label: item.name })))
// D30: an added product proposes the catalog's current cost, never over a typed one.
const costRequests = new Map<string, AbortController>()
async function proposeCost(key: string, productId: string) {
  const controller = new AbortController()
  costRequests.set(key, controller)
  try {
    const cost = await purchaseOrdersApi.currentCost(productId, null, controller.signal)
    const line = buffer.lines.find(item => item.key === key)
    if (cost && line && !controller.signal.aborted && line.productId === productId && !line.amount) Object.assign(line, { amount: cost.amount, taxBasis: cost.taxBasis })
  } catch { /* a courtesy: the cost can always be typed */ } finally { costRequests.delete(key) }
}
onBeforeUnmount(() => costRequests.forEach(controller => controller.abort()))
function addProduct(option: OrderReferenceOption | null) {
  const product = productItems.value.find(item => item.id === option?.id)
  if (!product || props.disabled) return
  const line = outsideLine(product)
  buffer.lines.push(line)
  picking.value = false
  void proposeCost(line.key, product.id)
}
// Order lines not in the receipt (removed, or nothing pending, as on a RECEIVED order) can be added back to
// receive more on them, under the branch over-receipt policy (owner 2026-12-09).
const orderLineItems = computed(() => (props.order?.lines ?? [])
  .filter(line => !buffer.lines.some(item => item.orderLineId === line.lineId) && orderLineOf(props.order!, line.lineId) !== null)
  .map(line => {
    const display = props.order!.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
    return { label: [display?.productName || 'Sin nombre', display?.variantName].filter(Boolean).join(' · '), value: line.lineId }
  }))
function addOrderLine(value: string | string[] | null) {
  if (typeof value !== 'string' || !props.order || props.disabled) return
  const line = orderLineOf(props.order, value)
  if (line && !buffer.lines.some(item => item.orderLineId === value)) buffer.lines.push(line)
}
const allReceived = computed(() => Boolean(props.order?.lines.length) && props.order!.lines.every(line => !line.pendingQuantity || /^0+(\.0+)?$/.test(line.pendingQuantity)))
function updateLine(index: number, line: ReceiptLineBuffer) { buffer.lines[index] = line }
function removeLine(index: number) { const [line] = buffer.lines.splice(index, 1); if (line) costRequests.get(line.key)?.abort() }

const INHERIT = '__branch'
const branchDefault = computed(() => props.settings?.defaultCostPolicy)
const policyItems = computed(() => costPolicyItems(branchDefault.value ? `La de la sucursal (${costPolicyLabels[branchDefault.value]})` : 'La de la sucursal', INHERIT))
const policyHelp = computed(() => {
  const policy = buffer.costPolicy || branchDefault.value
  return policy ? costPolicyHelp[policy] : 'Se aplica la política de costo configurada en la sucursal.'
})
function pickPolicy(value: string | string[] | null) { if (typeof value === 'string') buffer.costPolicy = value === INHERIT ? '' : value as CostPolicy }

// An estimate while typing (quantity × cost per tax basis); the receipt keeps the server's totals.
const totals = computed(() => sumByBasis(buffer.lines.map(line => {
  const amount = integerQuantity(line.quantity) !== null ? lineSubtotalOf(line.quantity, line.amount) : null
  return amount && line.taxBasis ? { amount, taxBasis: line.taxBasis } : null
})))
const supplierName = computed(() => props.order?.supplierDisplaySnapshot?.displayName || 'Proveedor de la orden')
const issueCount = computed(() => attempted.value ? issues.value.length : 0)

function submit() {
  if (props.disabled) return
  attempted.value = true
  if (issues.value.length) return
  emit('submit', serializeReceipt(buffer))
}
</script>

<template>
  <form :id="RECEIPT_FORM_ID" class="order-form receipt-form" novalidate @submit.prevent="submit">
    <p v-if="issueCount" data-testid="receipt-issues" role="alert" class="order-warning">Revisa {{ issueCount === 1 ? 'un dato' : `${issueCount} datos` }} antes de registrar la recepción.</p>
    <p v-if="buffer.skipped.length" data-testid="receipt-skipped" role="status" class="order-warning">
      Por ahora solo se reciben cantidades enteras. No se incluyeron: {{ buffer.skipped.map(item => `${item.name} (pendiente ${item.pending})`).join(', ') }}.
    </p>
    <fieldset :disabled="disabled" class="order-section">
      <div class="order-grid">
        <div v-if="order" class="order-field"><span>Proveedor</span><strong data-testid="receipt-supplier">{{ supplierName }}</strong></div>
        <UFormField v-else label="Proveedor" class="order-field">
          <OrderReferencePicker v-model:search-term="supplierSearch" :model-value="supplierOption" label="Elegir proveedor" :items="supplierOptions" placeholder="Seleccionar proveedor" search-placeholder="Buscar proveedor activo..." :loading="supplierFetching" :disabled="disabled" :error="!!supplierError" :has-next="supplierNext" :has-previous="supplierPrevious" @update:model-value="selectSupplier" @previous="suppliers.back" @next="suppliers.next" @retry="suppliers.refresh" />
          <span v-for="(message, n) in messages['/supplierId']" :key="n" class="order-warning">{{ message }}</span>
          <span v-if="!messages['/supplierId']" class="order-hint">Para compras sin proveedor fijo, usa el proveedor genérico de tu sucursal (por ejemplo «VARIOS»).</span>
        </UFormField>
        <label class="order-field">Factura del proveedor (opcional)<input v-model="buffer.supplierInvoiceNumber" data-testid="receipt-invoice" type="text" placeholder="Ej. FAC-1234" /></label>
        <label class="order-field">Fecha de recepción (opcional)
          <input v-model="buffer.receivedAt" data-testid="receipt-received-at" type="datetime-local" />
          <span v-for="(message, n) in messages['/receivedAt']" :key="n" class="order-warning">{{ message }}</span>
          <span v-if="!messages['/receivedAt'] && !buffer.receivedAt" class="order-hint">Si la dejas vacía, se usa la hora en que se registre.</span>
        </label>
        <label class="order-field">Política de costo
          <HfCombobox data-testid="receipt-cost-policy" label="Política de costo de la recepción" :items="policyItems" :model-value="buffer.costPolicy || INHERIT" :disabled="disabled" @update:model-value="pickPolicy" />
          <span class="order-hint">{{ policyHelp }} Cada renglón puede usar otra.</span>
        </label>
      </div>
      <label class="order-field">Nota (opcional)<textarea v-model="buffer.note" data-testid="receipt-note" rows="2" placeholder="Ej. Llegó con la caja dañada" />
        <span v-for="(message, n) in messages['/note']" :key="n" class="order-warning">{{ message }}</span>
      </label>
    </fieldset>
    <section class="order-section" aria-label="Productos recibidos">
      <div class="order-section-heading">
        <h2>Productos · {{ buffer.lines.length }}</h2>
        <UButton type="button" data-testid="receipt-add-product" color="neutral" variant="outline" icon="i-lucide-plus" :disabled="disabled || !context.canReadProduct" @click="picking = true">{{ order ? 'Agregar producto fuera de la orden' : 'Agregar producto' }}</UButton>
      </div>
      <p v-for="(message, n) in messages['/lines']" :key="n" class="order-warning">{{ message }}</p>
      <div v-if="picking" class="order-picker">
        <h3>Agregar producto</h3>
        <OrderReferencePicker v-model:search-term="productSearch" :model-value="null" label="Elegir producto" :items="productOptions" placeholder="Seleccionar producto" search-placeholder="Buscar producto..." :loading="productFetching" :disabled="disabled" :error="!!productError" :has-next="productNext" :has-previous="productPrevious" @update:model-value="addProduct" @previous="products.back" @next="products.next" @retry="products.refresh" />
        <div class="order-actions"><UButton type="button" color="neutral" variant="outline" :disabled="disabled" @click="picking = false">Cerrar búsqueda</UButton></div>
      </div>
      <label v-if="orderLineItems.length" class="order-field">Agregar renglón de la orden
        <HfCombobox data-testid="receipt-add-order-line" label="Agregar renglón de la orden" placeholder="Elige un producto de la orden" :items="orderLineItems" :model-value="null" :disabled="disabled" @update:model-value="addOrderLine" />
      </label>
      <p v-if="allReceived" data-testid="receipt-all-received" class="order-hint">Ya se recibió todo lo pedido. Puedes recibir de más en un renglón de la orden, según la política de la sucursal, o agregar productos fuera de la orden.</p>
      <p v-if="!buffer.lines.length" class="order-empty">{{ order ? 'No hay productos en esta recepción.' : 'Todavía no hay productos.' }}</p>
      <div v-else class="receipt-lines">
        <ReceiptLineEditor v-for="(line, index) in buffer.lines" :key="line.key" :model-value="line" :index="index" :context="context" :disabled="disabled" :messages="messages" :settings="settings" :from-order="Boolean(order)" @update:model-value="updateLine(index, $event)" @remove="removeLine(index)" />
      </div>
      <OrderTotals v-if="buffer.lines.length" v-bind="totals" />
    </section>
    <section class="order-section" aria-label="Pago">
      <h2>Pago</h2>
      <ReceiptPaymentFields v-model:status="buffer.paymentStatus" v-model:due-date="buffer.dueDate" id-prefix="receipt" :disabled="disabled" :status-message="messages['/payment/status']?.[0]" />
    </section>
  </form>
</template>

<style scoped>
.receipt-lines { display: grid; gap: 12px; }
</style>
