<script setup lang="ts">
import { computed } from 'vue'
import HfCombobox, { type HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import { decimalMoneyTitle, formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { usePurchaseOrderVariants } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { lineSubtotalOf } from '@/features/procurement/purchase-orders/utils/order-money'
import { unitLabel } from '@/features/procurement/purchase-orders/utils/order-quantities'
import { emptyLot, integerQuantity, lotsEnabled, overReceiptOf, type LotBuffer, type OverReceiptSettings, type ReceiptLineBuffer } from '../utils/receipt-form'
import { costPolicyItems } from '../utils/receipt-presentation'
const props = defineProps<{ modelValue: ReceiptLineBuffer; index: number; context: OrderProductReadContext; disabled?: boolean; messages: Record<string, string[]>; settings: OverReceiptSettings | null; fromOrder: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [line: ReceiptLineBuffer]; remove: [] }>()
const line = computed(() => props.modelValue)
function update(patch: Partial<ReceiptLineBuffer>) { emit('update:modelValue', { ...props.modelValue, ...patch }) }
const at = (field: string) => props.messages[`/lines/${props.index}/${field}`] ?? []
// Lines of the order keep the ordered product; only outside products pick a variant here.
const variants = usePurchaseOrderVariants(() => line.value.orderLineId === null && line.value.hasVariants === true ? line.value.productId : null, () => props.context)
const variantItems = computed<HfComboboxItem[]>(() => variants.items.value.map(variant => ({ label: variant.name, value: variant.id })))
function pickVariant(value: string | string[] | null) {
  if (typeof value !== 'string') return
  const variant = variants.items.value.find(item => item.id === value)
  // Variants have no lots yet (§3.1): picking one drops the lots typed for the product.
  update({ variantId: value, variantName: variant?.name ?? null, lots: [], captureLots: false })
}
const taxItems: HfComboboxItem[] = [{ label: 'Incluye impuestos', value: 'INCLUDES_TAX' }, { label: 'No incluye impuestos', value: 'EXCLUDES_TAX' }]
function pickTax(value: string | string[] | null) { if (value === 'INCLUDES_TAX' || value === 'EXCLUDES_TAX') update({ taxBasis: value }) }
const INHERIT = '__receipt'
const policyItems = costPolicyItems('Usar la de la recepción', INHERIT)
function pickPolicy(value: string | string[] | null) { if (typeof value === 'string') update({ costPolicy: value === INHERIT ? '' : value as ReceiptLineBuffer['costPolicy'] }) }

const unit = computed(() => unitLabel(line.value.unit))
const outside = computed(() => props.fromOrder && line.value.orderLineId === null)
const pendingText = computed(() => line.value.pendingQuantity === null ? '' : `Pendiente ${line.value.pendingQuantity}${line.value.orderedQuantity !== null ? ` de ${line.value.orderedQuantity}` : ''}`)
const over = computed(() => overReceiptOf(line.value, props.settings))
const overText = computed(() => {
  const current = over.value
  if (current.kind === 'none') return ''
  const base = `Recibes ${current.excess} más de lo pendiente.`
  if (current.kind === 'blocked') return `${base} La sucursal no permite recibir de más.`
  if (current.kind === 'note') return `${base} La sucursal lo permite con una nota.`
  const percent = props.settings?.overReceiptTolerancePercent ?? 0
  if (current.kind === 'tolerance') return `${base} Está dentro de la tolerancia de la sucursal (${percent} %): puedes recibir hasta ${current.allowed}.`
  if (current.kind === 'exceeded') return `${base} Rebasa la tolerancia de la sucursal (${percent} %): puedes recibir hasta ${current.allowed}.`
  return `${base} Según la configuración de la sucursal, puede requerir una nota.`
})
const showNote = computed(() => !['none', 'blocked', 'exceeded'].includes(over.value.kind))
const lots = computed(() => lotsEnabled(line.value))
// Unknown lot control (older backend): the person may capture lots; a variant never has them.
const canToggleLots = computed(() => line.value.lotsMode === 'unknown' && !line.value.variantId)
function toggleLots() {
  const capture = !line.value.captureLots
  update({ captureLots: capture, lots: capture ? [emptyLot(line.value.quantity)] : [] })
}
function updateLot(n: number, patch: Partial<LotBuffer>) { update({ lots: line.value.lots.map((lot, i) => i === n ? { ...lot, ...patch } : lot) }) }
function addLot() {
  const quantity = integerQuantity(line.value.quantity)
  const used = line.value.lots.reduce((sum, lot) => sum + (integerQuantity(lot.quantity) ?? 0), 0)
  update({ lots: [...line.value.lots, emptyLot(quantity !== null && quantity > used ? String(quantity - used) : '')] })
}
function removeLot(n: number) { update({ lots: line.value.lots.filter((_, i) => i !== n) }) }
const lotAt = (n: number, field: string) => at(`lots/${n}/${field}`)
// An estimate of quantity × cost while typing; the receipt total is the server's.
const subtotal = computed(() => {
  const amount = integerQuantity(line.value.quantity) !== null ? lineSubtotalOf(line.value.quantity, line.value.amount) : null
  return amount ? { text: formatDecimalMoney(amount, 'MXN'), title: decimalMoneyTitle(amount, 'MXN') } : null
})
const value = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <div class="order-line-group receipt-line" role="group" :aria-label="`Renglón ${index + 1}: ${line.name || 'Sin producto'}`">
    <div class="receipt-line-head">
      <div class="order-line-product">
        <span class="order-line-name">{{ line.name || 'Sin producto' }}</span>
        <span v-if="line.variantName" class="order-line-variant">{{ line.variantName }}</span>
        <span v-if="pendingText" data-testid="line-pending" class="order-hint">{{ pendingText }}</span>
        <span v-if="outside" data-testid="line-outside" class="order-readonly-chip">Fuera de la orden</span>
      </div>
      <span data-testid="line-subtotal" class="order-money order-line-subtotal" :title="subtotal?.title">{{ subtotal?.text ?? '—' }}</span>
      <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="`Quitar ${line.name || 'renglón'} de esta recepción`" :disabled="disabled" @click="emit('remove')" />
    </div>
    <div class="order-edit-grid">
      <p v-for="(message, n) in at('productId')" :key="`p${n}`" class="order-warning order-edit-wide">{{ message }}</p>
      <label v-if="line.orderLineId === null && line.hasVariants === true" class="order-field order-edit-wide">Variante
        <HfCombobox data-testid="line-variant" label="Variante" placeholder="Elige la variante" :items="variantItems" :model-value="line.variantId" :disabled="disabled || variants.isFetching.value" :invalid="at('variantId').length > 0" @update:model-value="pickVariant" />
        <span v-for="(message, n) in at('variantId')" :key="n" class="order-warning">{{ message }}</span>
      </label>
      <label class="order-field">Cantidad recibida{{ unit ? ` · ${unit}` : '' }}
        <input data-testid="line-quantity" type="text" inputmode="numeric" :value="line.quantity" :disabled="disabled" :aria-invalid="at('quantity').length ? 'true' : undefined" @input="update({ quantity: value($event) })" />
        <span v-for="(message, n) in at('quantity')" :key="n" class="order-warning">{{ message }}</span>
      </label>
      <label class="order-field">Costo unitario (MXN)
        <input data-testid="line-amount" type="text" inputmode="decimal" placeholder="0.00" :value="line.amount" :disabled="disabled" :aria-invalid="at('unitCost/amount').length ? 'true' : undefined" @input="update({ amount: value($event) })" />
        <span v-for="(message, n) in at('unitCost/amount')" :key="n" class="order-warning">{{ message }}</span>
      </label>
      <label class="order-field">Impuestos
        <HfCombobox data-testid="line-tax" label="Impuestos" placeholder="Elige una opción" :items="taxItems" :model-value="line.taxBasis || null" :disabled="disabled" :invalid="at('unitCost/taxBasis').length > 0" @update:model-value="pickTax" />
        <span v-for="(message, n) in at('unitCost/taxBasis')" :key="n" class="order-warning">{{ message }}</span>
      </label>
      <label class="order-field">Política de costo
        <HfCombobox data-testid="line-cost-policy" label="Política de costo del renglón" :items="policyItems" :model-value="line.costPolicy || INHERIT" :disabled="disabled" @update:model-value="pickPolicy" />
      </label>
      <p v-if="overText" data-testid="line-over-receipt" class="order-edit-wide" :class="['blocked', 'note', 'exceeded'].includes(over.kind) ? 'order-warning' : 'order-hint'">{{ overText }}</p>
      <label v-if="showNote" class="order-field order-edit-wide">Nota de sobre-recepción{{ over.kind === 'note' ? '' : ' (opcional)' }}
        <textarea data-testid="line-over-note" rows="2" :value="line.overReceiptNote" :disabled="disabled" placeholder="Ej. llegaron 2 de más" @input="update({ overReceiptNote: value($event) })" />
        <span v-for="(message, n) in at('overReceiptNote')" :key="n" class="order-warning">{{ message }}</span>
      </label>
    </div>
    <section v-if="lots || canToggleLots" class="receipt-lots" :aria-label="`Lotes del renglón ${index + 1}`">
      <div class="order-section-heading">
        <h3>Lotes y caducidades</h3>
        <UButton v-if="canToggleLots" type="button" color="neutral" variant="outline" data-testid="line-toggle-lots" :disabled="disabled" @click="toggleLots">{{ line.captureLots ? 'No capturar lotes' : 'Capturar lotes' }}</UButton>
      </div>
      <template v-if="lots">
        <div v-for="(lot, n) in line.lots" :key="lot.key" class="receipt-lot" role="group" :aria-label="`Lote ${n + 1}`">
          <label class="order-field">Número de lote
            <input data-testid="lot-number" type="text" :value="lot.lotNumber" :disabled="disabled" @input="updateLot(n, { lotNumber: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'lotNumber')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <label class="order-field">Caducidad
            <input data-testid="lot-expiration" type="date" :value="lot.expirationDate" :disabled="disabled" @input="updateLot(n, { expirationDate: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'expirationDate')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <label class="order-field">Fabricación (opcional)
            <input data-testid="lot-manufacture" type="date" :value="lot.manufactureDate" :disabled="disabled" @input="updateLot(n, { manufactureDate: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'manufactureDate')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <label class="order-field">Cantidad
            <input data-testid="lot-quantity" type="text" inputmode="numeric" :value="lot.quantity" :disabled="disabled" @input="updateLot(n, { quantity: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'quantity')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Quitar lote ${n + 1}`" :disabled="disabled" @click="removeLot(n)" />
        </div>
        <p v-for="(message, n) in at('lots')" :key="n" data-testid="line-lots-error" class="order-warning">{{ message }}</p>
        <UButton type="button" color="neutral" variant="outline" icon="i-lucide-plus" data-testid="line-add-lot" :disabled="disabled" @click="addLot">Agregar lote</UButton>
      </template>
    </section>
  </div>
</template>

<style scoped>
.receipt-line { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); }
.receipt-line-head { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.receipt-line-head .order-line-product { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.receipt-lots { display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid var(--hf-border); }
.receipt-lots h3 { font-size: 14px; font-weight: 600; }
.receipt-lot { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)) auto; gap: 8px; align-items: end; }
</style>
