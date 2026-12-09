<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { usePurchaseOrderVariants, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import ReceiptQuantityStepper from '@/features/procurement/receipts/components/ReceiptQuantityStepper.vue'
import { quantityText } from '@/features/POS/products/utils/bulk'
import { exceedsAvailable, rowAmountText, rowQuantity, type DraftRow } from '../utils/transfer-draft'
import { plural } from '../utils/plural'

// One product of the draft (design 01): Producto (variant and SKU on its second line) · Disponible · Envías ·
// Resultado · Quitar; a card on a phone.
// `available` / `availableText`: what TRANSFER_INSUFFICIENT_STOCK said is available (base units and how it reads).
const props = defineProps<{ row: DraftRow; context: OrderProductReadContext; mobile: boolean; disabled?: boolean; messages: string[]; available: number | null; availableText?: string | null; sourceName: string; showAvailable: boolean }>()
const emit = defineEmits<{ 'update:row': [row: DraftRow]; remove: [] }>()
const name = computed(() => [props.row.name || 'Sin nombre', props.row.variantName].filter(Boolean).join(' · '))
const choosingVariant = computed(() => props.row.hasVariants === true && props.row.lineId === null)
const variants = usePurchaseOrderVariants(() => choosingVariant.value ? props.row.productId : null, () => props.context)
const variantItems = computed(() => variants.items.value.map(item => ({ label: item.name, value: item.id })))
function pickVariant(value: string | string[] | null) {
  if (typeof value !== 'string') return
  emit('update:row', { ...props.row, variantId: value, variantName: variants.items.value.find(item => item.id === value)?.name ?? null })
}
function setQuantity(value: string) { emit('update:row', { ...props.row, quantity: value }) }
// Read gap §4.2/§11: availableAtSource (or the search's estimate for a new line), and a warning before sending.
// Handoff 73 §10.2: a bulk line reads it in kg (server text plus unit).
const unit = computed(() => props.row.bulk?.unit ?? null)
const availableText = computed(() => {
  const available = props.row.available
  if (!available) return '—'
  return unit.value ? quantityText({ value: available.quantity, display: available.quantityDisplay, scale: available.quantityScale, unit: unit.value }) : available.quantityDisplay
})
const shortText = computed(() => exceedsAvailable(props.row)
  ? `Envías ${rowAmountText(props.row, rowQuantity(props.row) ?? 0)} y hay ${availableText.value} ${plural(unit.value ? 2 : props.row.available!.quantity, 'disponible', 'disponibles')}: no alcanzará al enviar.` : '')
const lotsText = computed(() => props.row.lots ? `Lotes elegidos: ${props.row.lots.map(lot => rowAmountText(props.row, lot.quantity)).join(' + ')} (salen esos lotes, no por caducidad)` : '')
const secondary = computed(() => [props.row.lineId && props.row.variantName ? `Variante ${props.row.variantName}` : null, props.row.sku].filter(Boolean).join(' · '))
const result = computed(() => {
  if (props.available !== null) return { label: `Disponible: ${props.availableText ?? props.available}`, tone: 'warning' as const }
  if (props.messages.length) return { label: 'Revisa este producto', tone: 'danger' as const }
  if (exceedsAvailable(props.row)) return { label: 'No alcanza', tone: 'warning' as const }
  return { label: 'Listo', tone: 'success' as const }
})
const flagged = computed(() => props.available !== null || props.messages.length > 0 || Boolean(shortText.value))
const testId = computed(() => `draft-line-${props.row.lineId ?? props.row.key}`)
const availableTitle = computed(() => `Disponible en ${props.sourceName}`)
</script>

<template>
  <li v-if="mobile" :data-testid="testId" :class="{ 'is-flagged': flagged }">
    <div class="tr-card-top">
      <div class="min-w-0">
        <p class="rc-name">{{ name }}</p>
        <p v-if="secondary" class="rc-sub">{{ secondary }}</p>
        <p v-if="showAvailable" class="rc-sub">{{ availableTitle }}: <b data-testid="line-available" class="hf-figure">{{ availableText }}</b></p>
        <p v-if="lotsText" class="rc-sub">{{ lotsText }}</p>
      </div>
      <button type="button" class="tr-remove" :aria-label="`Quitar ${name}`" :disabled="disabled" @click="emit('remove')"><UIcon name="i-lucide-x" aria-hidden="true" /></button>
    </div>
    <HfCombobox v-if="choosingVariant" data-testid="draft-variant" label="Variante" placeholder="Elige la variante" :items="variantItems" :model-value="row.variantId" :disabled="disabled" @update:model-value="pickVariant" />
    <div class="rc-card-control">
      <ReceiptQuantityStepper :model-value="row.quantity" :name="name" :min="1" :pending="null" :unit="unit" quantity-label="Envías" :disabled="disabled" :invalid="messages.length > 0" large @update:model-value="setQuantity" />
      <StatusBadge :label="result.label" :tone="result.tone" aria-prefix="Resultado:" />
    </div>
    <p v-if="shortText" class="tr-notice is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ shortText }}</p>
    <p v-for="(message, n) in messages" :key="n" class="tr-field-error"><UIcon name="i-lucide-circle-alert" aria-hidden="true" />{{ message }}</p>
  </li>
  <div v-else :data-testid="testId" class="tr-line" role="row">
    <div class="tr-row is-draft" :class="{ 'is-flagged': flagged, 'has-available': showAvailable }">
      <div role="cell" class="rc-cell">
        <span class="rc-name">{{ row.name || 'Sin nombre' }}</span>
        <span v-if="secondary" class="rc-sub">{{ secondary }}</span>
        <HfCombobox v-if="choosingVariant" data-testid="draft-variant" :label="`Variante de ${row.name}`" placeholder="Elige la variante" :items="variantItems" :model-value="row.variantId" :disabled="disabled" @update:model-value="pickVariant" />
        <span v-if="lotsText" class="rc-sub">{{ lotsText }}</span>
      </div>
      <div v-if="showAvailable" role="cell" class="rc-cell rc-num"><span data-testid="line-available" class="rc-fig hf-figure" :title="availableTitle">{{ availableText }}</span></div>
      <div role="cell" class="rc-cell rc-center">
        <ReceiptQuantityStepper :model-value="row.quantity" :name="name" :min="1" :pending="null" :unit="unit" quantity-label="Envías" :disabled="disabled" :invalid="messages.length > 0" @update:model-value="setQuantity" />
      </div>
      <div role="cell" class="rc-cell">
        <StatusBadge :label="result.label" :tone="result.tone" aria-prefix="Resultado:" />
        <span v-if="shortText" class="tr-notice is-warning">{{ shortText }}</span>
        <span v-for="(message, n) in messages" :key="n" class="tr-field-error">{{ message }}</span>
      </div>
      <div role="cell" class="rc-cell rc-center">
        <button type="button" class="tr-remove" :aria-label="`Quitar ${name}`" :disabled="disabled" @click="emit('remove')"><UIcon name="i-lucide-x" aria-hidden="true" /></button>
      </div>
    </div>
  </div>
</template>
