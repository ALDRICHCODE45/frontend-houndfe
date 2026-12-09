<script setup lang="ts">
import { computed } from 'vue'
import HfCombobox, { type HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { decimalMoneyTitle, formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { usePurchaseOrderVariants } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { lineSubtotalOf } from '@/features/procurement/purchase-orders/utils/order-money'
import type { CostPolicy } from '../interfaces/goods-receipt.types'
import { arrivingOf, isNotArriving, type CostChange } from '../utils/receipt-checklist'
import { emptyLot, lineAmountText, lineDecimalText, lineInputText, lineQuantity, lotsEnabled, overReceiptOf, type LotBuffer, type OverReceiptSettings, type ReceiptLineBuffer } from '../utils/receipt-form'
import { costPolicyHelp, costPolicyLabels } from '../utils/receipt-presentation'
import ReceiptDateField from './ReceiptDateField.vue'

// What hides behind ▾ on a row: over-receipt note, lots, cost of this delivery, the line's cost policy and removal.
const props = defineProps<{
  modelValue: ReceiptLineBuffer
  index: number
  context: OrderProductReadContext
  disabled?: boolean
  messages: Record<string, string[]>
  settings: OverReceiptSettings | null
  costChange: CostChange
  policy: CostPolicy | ''
  // What «Como la recepción» means right now, e.g. «La de la sucursal (Último costo)».
  receiptPolicyLabel: string
  // Phone card: the four policies stack 2 × 2 so no label is cut.
  compact?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [line: ReceiptLineBuffer]; quantity: [value: string]; remove: [] }>()
const line = computed(() => props.modelValue)
function update(patch: Partial<ReceiptLineBuffer>) { emit('update:modelValue', { ...props.modelValue, ...patch }) }
const at = (field: string) => props.messages[`/lines/${props.index}/${field}`] ?? []
const uid = computed(() => `receipt-line-${line.value.key}`)

// Lines of the order keep the ordered product; only outside products pick a variant here.
const variants = usePurchaseOrderVariants(() => line.value.orderLineId === null && line.value.hasVariants === true ? line.value.productId : null, () => props.context)
const variantItems = computed<HfComboboxItem[]>(() => variants.items.value.map(variant => ({ label: variant.name, value: variant.id })))
function pickVariant(value: string | string[] | null) {
  if (typeof value !== 'string') return
  const variant = variants.items.value.find(item => item.id === value)
  // Variants have no lots yet (§3.1): picking one drops the lots typed for the product.
  update({ variantId: value, variantName: variant?.name ?? null, lots: [], captureLots: false })
}
const taxItems: HfComboboxItem[] = [{ label: 'Sin impuestos', value: 'EXCLUDES_TAX' }, { label: 'Con impuestos', value: 'INCLUDES_TAX' }]
function pickTax(value: string) { if (value === 'INCLUDES_TAX' || value === 'EXCLUDES_TAX') update({ taxBasis: value }) }
const INHERIT = '__receipt'
// Short names so the four options read whole in the segmented control; the full name and its meaning go in the hint.
const shortPolicyLabels: Record<CostPolicy, string> = { LAST_COST: 'Último costo', WEIGHTED_AVERAGE: 'Promedio', KEEP: 'Conservar' }
const policyItems: HfComboboxItem[] = [{ label: 'Como la recepción', value: INHERIT }, ...(Object.keys(shortPolicyLabels) as CostPolicy[]).map(value => ({ label: shortPolicyLabels[value], value }))]
const policyHint = computed(() => line.value.costPolicy
  ? `${costPolicyLabels[line.value.costPolicy]}: ${costPolicyHelp[line.value.costPolicy]}`
  : `Como la recepción: ${props.receiptPolicyLabel}.`)
function pickPolicy(value: string) { update({ costPolicy: value === INHERIT ? '' : value as CostPolicy }) }

const over = computed(() => overReceiptOf(line.value, props.settings))
// Handoff 73 §10.1: on a bulk line every figure is grams, written in kg by the shared helper.
const amount = (value: number) => lineAmountText(line.value, value)
const unit = computed(() => line.value.bulk?.unit ?? null)
const overText = computed(() => {
  const current = over.value
  if (current.kind === 'none') return ''
  const base = `Recibes ${amount(current.excess)} más de lo pendiente.`
  if (current.kind === 'blocked') return `${base} La sucursal no permite recibir de más.`
  if (current.kind === 'note') return `${base} La sucursal lo permite con una nota.`
  const percent = props.settings?.overReceiptTolerancePercent ?? 0
  if (current.kind === 'tolerance') return `${base} Está dentro de la tolerancia de la sucursal (${percent} %): puedes recibir hasta ${amount(current.allowed)}.`
  if (current.kind === 'exceeded') return `${base} Rebasa la tolerancia de la sucursal (${percent} %): puedes recibir hasta ${amount(current.allowed)}.`
  return `${base} Según la configuración de la sucursal, puede requerir una nota.`
})
const refused = computed(() => over.value.kind === 'blocked' || over.value.kind === 'exceeded')
const showNote = computed(() => !['none', 'blocked', 'exceeded'].includes(over.value.kind))
// «Dejar en 28»: back to what the branch accepts.
const leaveAt = computed(() => {
  const current = over.value
  if (current.kind === 'blocked') return line.value.pendingQuantity ?? 0
  if (current.kind === 'exceeded') return current.allowed
  return null
})

const lots = computed(() => lotsEnabled(line.value) && !isNotArriving(line.value))
// Unknown lot control (older backend): the person may capture lots; a variant never has them.
const canToggleLots = computed(() => line.value.lotsMode === 'unknown' && !line.value.variantId)
function toggleLots() {
  const capture = !line.value.captureLots
  update({ captureLots: capture, lots: capture ? [emptyLot(line.value.quantity)] : [] })
}
function updateLot(n: number, patch: Partial<LotBuffer>) { update({ lots: line.value.lots.map((lot, i) => i === n ? { ...lot, ...patch } : lot) }) }
function addLot() {
  const quantity = lineQuantity(line.value)
  const used = line.value.lots.reduce((sum, lot) => sum + (lineQuantity(line.value, lot.quantity) ?? 0), 0)
  update({ lots: [...line.value.lots, emptyLot(quantity !== null && quantity > used ? lineInputText(line.value, quantity - used) : '')] })
}
function removeLot(n: number) { update({ lots: line.value.lots.filter((_, i) => i !== n) }) }
const lotAt = (n: number, field: string) => at(`lots/${n}/${field}`)
const lotRequired = computed(() => line.value.lotsMode === 'required')

const money = (amount: string) => formatDecimalMoney(amount, 'MXN')
const costNote = computed(() => {
  const change = props.costChange
  const current = change.current
  if (!current) return ''
  const now = `Costo actual del producto ${money(current.amount)}`
  if (change.kind === 'basis') return `${now} ${current.taxBasis === 'INCLUDES_TAX' ? 'con' : 'sin'} impuestos; esta compra se captura ${line.value.taxBasis === 'INCLUDES_TAX' ? 'con' : 'sin'} impuestos.`
  if (change.kind === 'same' || change.kind === 'unknown') return `${now}: no cambia.`
  if (change.kind === 'keep') return `${now}: se conserva con «${costPolicyLabels.KEEP.toLowerCase()}».`
  if (change.kind === 'average') return `${now}: se promedia con ${money(line.value.amount)} según las existencias.`
  return `${now} → quedará en ${money(line.value.amount)}${props.policy ? ` con ${costPolicyLabels[props.policy].toLowerCase()}` : ' si la sucursal usa el último costo'}.`
})
// An estimate of quantity × cost while typing; the receipt total is the server's.
const subtotal = computed(() => {
  const quantity = lineDecimalText(line.value)
  const value = quantity !== null ? lineSubtotalOf(quantity, line.value.amount) : null
  return value ? { text: formatDecimalMoney(value, 'MXN'), title: decimalMoneyTitle(value, 'MXN') } : null
})
const arrivingText = computed(() => unit.value ? `los ${amount(arrivingOf(line.value))}` : `las ${arrivingOf(line.value)} piezas`)
const value = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <div :id="`${uid}-detail`" data-testid="line-detail" class="rc-detail" :class="{ 'is-attention': refused || over.kind !== 'none' || lots }">
    <p v-for="(message, n) in at('productId')" :key="`p${n}`" class="order-warning rc-span-all">{{ message }}</p>
    <label v-if="line.orderLineId === null && line.hasVariants === true" class="order-field rc-span-all">Variante
      <HfCombobox data-testid="line-variant" label="Variante" placeholder="Elige la variante" :items="variantItems" :model-value="line.variantId" :disabled="disabled || variants.isFetching.value" :invalid="at('variantId').length > 0" @update:model-value="pickVariant" />
      <span v-for="(message, n) in at('variantId')" :key="n" class="order-warning">{{ message }}</span>
    </label>

    <template v-if="overText">
      <p data-testid="line-over-receipt" class="rc-detail-title rc-span-all" :class="refused ? 'is-danger' : 'is-warning'">
        <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ overText }}
      </p>
      <div v-if="leaveAt !== null" class="rc-span-all rc-detail-actions">
        <UButton type="button" color="neutral" variant="outline" data-testid="line-leave-pending" :disabled="disabled" @click="emit('quantity', lineInputText(line, leaveAt))">Dejar en {{ amount(leaveAt) }}</UButton>
        <span class="order-hint">La regla de sobre-recepción se cambia en la configuración de recepciones.</span>
      </div>
      <label v-if="showNote" class="order-field rc-span-all">Nota de sobre-recepción{{ over.kind === 'note' ? '' : ' (opcional)' }}
        <textarea data-testid="line-over-note" rows="2" :value="line.overReceiptNote" :disabled="disabled" placeholder="Ej. El proveedor mandó 2 de regalo" :aria-invalid="at('overReceiptNote').length ? 'true' : undefined" @input="update({ overReceiptNote: value($event) })" />
        <span v-for="(message, n) in at('overReceiptNote')" :key="n" class="order-warning">{{ message }}</span>
      </label>
    </template>

    <section v-if="lots || canToggleLots" class="rc-lots rc-span-all" :aria-label="`Lotes del renglón ${index + 1}`">
      <div class="rc-detail-heading">
        <h3 class="rc-detail-title" :class="{ 'is-warning': lotRequired && lots }"><UIcon name="i-lucide-tag" aria-hidden="true" />Lote y caducidad{{ lotRequired ? ' · obligatorio para este producto' : '' }}</h3>
        <UButton v-if="canToggleLots" type="button" color="neutral" variant="outline" data-testid="line-toggle-lots" :disabled="disabled" @click="toggleLots">{{ line.captureLots ? 'No capturar lotes' : 'Capturar lotes' }}</UButton>
      </div>
      <template v-if="lots">
        <div v-for="(lot, n) in line.lots" :key="lot.key" class="rc-lot" role="group" :aria-label="`Lote ${n + 1}`">
          <label class="order-field">Lote
            <input data-testid="lot-number" type="text" placeholder="Ej. AMX-2611" :value="lot.lotNumber" :disabled="disabled" :aria-invalid="lotAt(n, 'lotNumber').length ? 'true' : undefined" @input="updateLot(n, { lotNumber: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'lotNumber')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <div class="order-field">
            <span>Caducidad</span>
            <ReceiptDateField data-testid="lot-expiration" :label="`Caducidad del lote ${n + 1}`" :model-value="lot.expirationDate" :disabled="disabled" :invalid="lotAt(n, 'expirationDate').length > 0" @update:model-value="updateLot(n, { expirationDate: $event })" />
            <span v-for="(message, k) in lotAt(n, 'expirationDate')" :key="k" class="order-warning">{{ message }}</span>
          </div>
          <div class="order-field">
            <span>Fabricación (opcional)</span>
            <ReceiptDateField data-testid="lot-manufacture" :label="`Fabricación del lote ${n + 1}`" :model-value="lot.manufactureDate" :disabled="disabled" :invalid="lotAt(n, 'manufactureDate').length > 0" @update:model-value="updateLot(n, { manufactureDate: $event })" />
            <span v-for="(message, k) in lotAt(n, 'manufactureDate')" :key="k" class="order-warning">{{ message }}</span>
          </div>
          <label class="order-field">{{ unit ? `Cantidad (${unit})` : 'Piezas' }}
            <input data-testid="lot-quantity" class="hf-figure" type="text" :inputmode="unit ? 'decimal' : 'numeric'" :value="lot.quantity" :disabled="disabled" :readonly="line.lots.length === 1" :aria-invalid="lotAt(n, 'quantity').length ? 'true' : undefined" @input="updateLot(n, { quantity: value($event) })" />
            <span v-for="(message, k) in lotAt(n, 'quantity')" :key="k" class="order-warning">{{ message }}</span>
          </label>
          <UButton v-if="line.lots.length > 1" type="button" color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Quitar lote ${n + 1}`" :disabled="disabled" @click="removeLot(n)" />
        </div>
        <p v-for="(message, n) in at('lots')" :key="n" data-testid="line-lots-error" class="order-warning">{{ message }}</p>
        <div class="rc-detail-actions">
          <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-plus" data-testid="line-add-lot" :disabled="disabled" @click="addLot">{{ line.lots.length ? 'Dividir en otro lote' : 'Agregar lote' }}</UButton>
          <span class="order-hint">Si llegaron dos lotes, divide {{ arrivingText }}. Si el lote ya existe, se suma a él.</span>
        </div>
      </template>
    </section>

    <h3 class="rc-detail-title rc-span-all">Costo de esta entrega</h3>
    <label class="order-field rc-cost-amount">{{ unit ? `Costo por ${unit} (MXN)` : 'Costo unitario (MXN)' }}
      <input data-testid="line-amount" class="hf-figure" type="text" inputmode="decimal" placeholder="0.00" :value="line.amount" :disabled="disabled" :aria-invalid="at('unitCost/amount').length ? 'true' : undefined" @input="update({ amount: value($event) })" />
      <span v-for="(message, n) in at('unitCost/amount')" :key="n" class="order-warning">{{ message }}</span>
    </label>
    <div class="order-field rc-cost-tax">
      <span :id="`${uid}-tax`">Impuestos</span>
      <HfSegmented data-testid="line-tax" label="Impuestos" :labelledby="`${uid}-tax`" :items="taxItems" :model-value="line.taxBasis || null" :disabled="disabled" @update:model-value="pickTax" />
      <span v-for="(message, n) in at('unitCost/taxBasis')" :key="n" class="order-warning">{{ message }}</span>
    </div>
    <div class="order-field rc-cost-policy">
      <span :id="`${uid}-policy`">Política para este producto</span>
      <HfSegmented data-testid="line-cost-policy" label="Política de costo del renglón" :labelledby="`${uid}-policy`" :items="policyItems" :model-value="line.costPolicy || INHERIT" :columns="compact ? 2 : undefined" :disabled="disabled" :aria-describedby="`${uid}-policy-hint`" @update:model-value="pickPolicy" />
      <span :id="`${uid}-policy-hint`" data-testid="line-cost-policy-hint" class="order-hint">{{ policyHint }}</span>
    </div>
    <p v-if="costNote" data-testid="line-cost-note" class="order-hint rc-span-all">{{ costNote }}</p>
    <div class="rc-detail-foot rc-span-all">
      <span class="order-hint">Subtotal estimado <strong data-testid="line-subtotal" class="order-money" :title="subtotal?.title">{{ subtotal?.text ?? '—' }}</strong></span>
      <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-x" data-testid="line-remove" :aria-label="`Quitar ${line.name || 'renglón'} de esta recepción`" :disabled="disabled" @click="emit('remove')">Quitar de esta recepción</UButton>
    </div>
  </div>
</template>
