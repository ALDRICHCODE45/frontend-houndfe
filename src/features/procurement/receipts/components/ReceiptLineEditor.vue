<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import { taxBasisLabels } from '@/features/procurement/purchase-orders/utils/order-lines'
import type { CostPolicy } from '../interfaces/goods-receipt.types'
import { percentText, withQuantity, type CostChange, type LineStatus } from '../utils/receipt-checklist'
import { lineAmountText, type OverReceiptSettings, type ReceiptLineBuffer } from '../utils/receipt-form'
import ReceiptLineDetail from './ReceiptLineDetail.vue'
import ReceiptQuantityStepper from './ReceiptQuantityStepper.vue'

// A card is tinted only for what needs attention (warning or danger); a neutral «Sin cantidad» before an attempt is not
// (report N2).
// One line of the checklist: «Pedido · Ya recibido · Llega ahora · Resultado» in one row (a card on a phone),
// with lot, cost, policy and note behind ▾. The parent decides when it is open.
const props = defineProps<{
  modelValue: ReceiptLineBuffer
  index: number
  context: OrderProductReadContext
  disabled?: boolean
  messages: Record<string, string[]>
  settings: OverReceiptSettings | null
  fromOrder: boolean
  mobile: boolean
  expanded: boolean
  status: LineStatus
  costChange: CostChange
  policy: CostPolicy | ''
  receiptPolicyLabel: string
}>()
const emit = defineEmits<{ 'update:modelValue': [line: ReceiptLineBuffer]; toggle: []; remove: [] }>()
const line = computed(() => props.modelValue)
const uid = computed(() => `receipt-line-${line.value.key}`)
const name = computed(() => [line.value.name || 'Sin producto', line.value.variantName].filter(Boolean).join(' · '))
const outside = computed(() => props.fromOrder && line.value.orderLineId === null)
const fromOrderLine = computed(() => line.value.orderLineId !== null)
const quantityMessages = computed(() => props.messages[`/lines/${props.index}/quantity`] ?? [])
function setQuantity(value: string) { emit('update:modelValue', withQuantity(props.modelValue, value)) }

// + stops where the branch stops: the pending quantity under BLOCK, the tolerance ceiling under ALLOW_WITH_TOLERANCE.
const max = computed(() => {
  const current = line.value
  if (current.bulk || current.orderLineId === null || current.pendingQuantity === null || !props.settings) return null
  if (props.settings.overReceiptPolicy === 'BLOCK') return current.pendingQuantity
  if (props.settings.overReceiptPolicy === 'ALLOW_WITH_TOLERANCE') {
    const percent = props.settings.overReceiptTolerancePercent ?? 0
    return Math.max(0, Math.floor(((current.orderedQuantity ?? 0) * (100 + percent)) / 100) - (current.receivedQuantity ?? 0))
  }
  return null
})
// Handoff 73 §10.1: a bulk line reads every quantity in kg (base units through the shared helper).
const amount = (value: number | null | undefined) => value === null || value === undefined ? null : lineAmountText(line.value, value)
const ordered = computed(() => amount(line.value.orderedQuantity))
const received = computed(() => amount(line.value.receivedQuantity ?? 0))
const pending = computed(() => amount(line.value.pendingQuantity))
const pendingText = computed(() => {
  const value = line.value.pendingQuantity
  if (value === null) return ''
  return line.value.bulk ? `de ${pending.value} pendientes` : `de ${value} ${value === 1 ? 'pendiente' : 'pendientes'}`
})
const unit = computed(() => line.value.bulk?.unit ?? null)

const money = (amount: string) => formatDecimalMoney(amount, 'MXN')
// §10.1: the cost of a bulk line is per kg / l («$80.00 por kg sin imp.»).
const costText = computed(() => line.value.amount ? `${money(line.value.amount)}${unit.value ? ` por ${unit.value}` : ''}${line.value.taxBasis ? ` ${taxBasisLabels[line.value.taxBasis]}` : ''}` : 'Sin costo')
const change = computed(() => {
  const current = props.costChange.current
  switch (props.costChange.kind) {
    case 'change': return { tone: 'warning', icon: 'i-lucide-arrow-down-up', text: `${money(current!.amount)} → ${money(line.value.amount)} ${percentText(props.costChange.percent)}`.trim() }
    case 'average': return { tone: 'warning', icon: 'i-lucide-arrow-down-up', text: `${money(current!.amount)} → promedio con ${money(line.value.amount)}` }
    case 'keep': return { tone: 'muted', icon: '', text: `Actual ${money(current!.amount)}: se conserva` }
    case 'basis': return { tone: 'muted', icon: '', text: `Actual ${money(current!.amount)} ${taxBasisLabels[current!.taxBasis]}` }
    case 'same': return { tone: 'muted', icon: '', text: 'Costo sin cambio' }
    default: return { tone: 'muted', icon: '', text: '' }
  }
})
const toggleLabel = computed(() => `${props.expanded ? 'Ocultar' : 'Ver'} lote, costo y detalle de ${name.value}`)
</script>

<template>
  <li v-if="mobile" :id="uid" data-testid="receipt-line-card" class="rc-card" :class="{ 'is-flagged': status.tone === 'warning' || status.tone === 'danger' }" :data-expanded="String(expanded)">
    <div data-testid="receipt-line" class="rc-card-top" :data-expanded="String(expanded)">
      <div class="rc-card-name">
        <p class="rc-name">{{ name }}</p>
        <p v-if="fromOrderLine" class="rc-sub">Pedido <b class="hf-figure">{{ ordered }}</b> · antes <b class="hf-figure">{{ received }}</b> · pendientes <b class="hf-figure">{{ pending }}</b></p>
        <p v-else class="rc-sub"><span v-if="outside" data-testid="line-outside" class="order-readonly-chip">Fuera de la orden</span><span v-if="line.lotsMode === 'required'"> · con lote</span></p>
      </div>
      <StatusBadge data-testid="line-result" :label="status.label" :tone="status.tone" aria-prefix="Resultado:" />
    </div>
    <div class="rc-card-control">
      <ReceiptQuantityStepper :model-value="line.quantity" :name="name" :min="fromOrderLine ? 0 : 1" :max="max" :pending="line.pendingQuantity" :pending-label="pending ?? undefined" :unit="unit" :disabled="disabled" :invalid="quantityMessages.length > 0" :describedby="quantityMessages.length ? `${uid}-quantity` : undefined" large @update:model-value="setQuantity" />
      <span v-if="pendingText" data-testid="line-pending" class="rc-sub">{{ pendingText }}</span>
    </div>
    <p v-for="(message, n) in quantityMessages" :id="`${uid}-quantity`" :key="n" class="rc-notice is-danger"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ message }}</p>
    <p data-testid="line-cost-change" class="rc-cost-line" :class="{ 'is-warning': change.tone === 'warning' }">
      <UIcon v-if="change.icon" :name="change.icon" aria-hidden="true" />
      <span>Costo {{ costText }}<template v-if="change.text"> · {{ change.text }}</template></span>
    </p>
    <button type="button" data-testid="line-toggle-detail" class="rc-more" :aria-expanded="expanded" :aria-controls="`${uid}-detail`" :aria-label="toggleLabel" @click="emit('toggle')">
      {{ expanded ? 'Ocultar detalle' : 'Cambiar costo, lote o política' }}<UIcon :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-right'" aria-hidden="true" />
    </button>
    <ReceiptLineDetail v-if="expanded" :model-value="line" :index="index" :context="context" :disabled="disabled" :messages="messages" :settings="settings" :cost-change="costChange" :policy="policy" :receipt-policy-label="receiptPolicyLabel" compact @update:model-value="emit('update:modelValue', $event)" @quantity="setQuantity" @remove="emit('remove')" />
  </li>
  <div v-else :id="uid" class="rc-line" role="rowgroup" :aria-label="`Renglón ${index + 1}: ${name}`">
    <div data-testid="receipt-line" class="rc-row" :class="{ 'is-flagged': status.kind === 'short' || status.kind === 'missing' || status.kind === 'over' }" role="row" :data-expanded="String(expanded)">
      <div role="cell" class="rc-cell rc-product">
        <span class="rc-name">{{ name }}</span>
        <span class="rc-sub">
          <span v-if="outside" data-testid="line-outside" class="order-readonly-chip">Fuera de la orden</span>
          <span v-if="line.variantName" class="rc-tag">Variante {{ line.variantName }}</span>
          <span v-if="line.lotsMode === 'required'" class="rc-tag"><UIcon name="i-lucide-tag" aria-hidden="true" />Con lote</span>
        </span>
      </div>
      <template v-if="fromOrder">
        <div role="cell" class="rc-cell rc-num"><span class="rc-fig hf-figure">{{ ordered ?? '—' }}</span></div>
        <div role="cell" class="rc-cell rc-num"><span class="rc-fig hf-figure">{{ fromOrderLine ? received : '—' }}</span></div>
      </template>
      <div role="cell" class="rc-cell rc-center">
        <ReceiptQuantityStepper :model-value="line.quantity" :name="name" :min="fromOrderLine ? 0 : 1" :max="max" :pending="line.pendingQuantity" :pending-label="pending ?? undefined" :unit="unit" :disabled="disabled" :invalid="quantityMessages.length > 0" :describedby="quantityMessages.length ? `${uid}-quantity` : undefined" @update:model-value="setQuantity" />
        <span v-if="pendingText" data-testid="line-pending" class="rc-sub">{{ pendingText }}</span>
        <span v-for="(message, n) in quantityMessages" :id="`${uid}-quantity`" :key="n" class="rc-notice is-danger">{{ message }}</span>
      </div>
      <div role="cell" class="rc-cell"><StatusBadge data-testid="line-result" :label="status.label" :tone="status.tone" aria-prefix="Resultado:" /></div>
      <div role="cell" class="rc-cell rc-cost">
        <b class="hf-figure">{{ costText }}</b>
        <span data-testid="line-cost-change" class="rc-cost-change" :class="{ 'is-warning': change.tone === 'warning' }">
          <UIcon v-if="change.icon" :name="change.icon" aria-hidden="true" /><span class="hf-figure">{{ change.text }}</span>
        </span>
      </div>
      <div role="cell" class="rc-cell rc-center">
        <button type="button" data-testid="line-toggle-detail" class="rc-expand" :aria-expanded="expanded" :aria-controls="`${uid}-detail`" :aria-label="toggleLabel" @click="emit('toggle')">
          <UIcon name="i-lucide-chevron-down" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div v-if="expanded" class="rc-detail-row" role="row">
      <div role="cell" :aria-colspan="fromOrder ? 7 : 5" class="rc-detail-cell">
        <ReceiptLineDetail :model-value="line" :index="index" :context="context" :disabled="disabled" :messages="messages" :settings="settings" :cost-change="costChange" :policy="policy" :receipt-policy-label="receiptPolicyLabel" @update:model-value="emit('update:modelValue', $event)" @quantity="setQuantity" @remove="emit('remove')" />
      </div>
    </div>
  </div>
</template>
