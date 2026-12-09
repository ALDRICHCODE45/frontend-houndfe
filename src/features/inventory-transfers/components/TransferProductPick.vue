<script setup lang="ts">
import { computed } from 'vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { usePurchaseOrderVariants, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import type { TransferProduct } from '../api/transfer-products.api'
import type { PickedProduct } from '../utils/transfer-receive'
import TransferProductSearch from './TransferProductSearch.vue'

// §10.2 PICK: another product of THIS branch (the session is the destination), and its variant when it has variants.
// Same search as the draft (live L3): only the product actually chosen is saved.
const props = defineProps<{ modelValue: PickedProduct | null; context: OrderProductReadContext; name: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: PickedProduct | null] }>()
function pick(product: TransferProduct) {
  // Handoff 73 §10.2: the scale travels with the choice, so a product with another scale is flagged before receiving.
  emit('update:modelValue', { productId: product.id, variantId: null, name: product.name, variantName: null, hasVariants: product.hasVariants, quantityScale: product.bulk?.scale ?? 1 })
}
const variants = usePurchaseOrderVariants(() => props.modelValue?.hasVariants ? props.modelValue.productId : null, () => props.context)
const variantItems = computed(() => variants.items.value.map(item => ({ label: item.name, value: item.id })))
function pickVariant(value: string | string[] | null) {
  if (typeof value !== 'string' || !props.modelValue) return
  emit('update:modelValue', { ...props.modelValue, variantId: value, variantName: variants.items.value.find(item => item.id === value)?.name ?? null })
}
</script>

<template>
  <div class="tr-picker">
    <p v-if="modelValue" class="tr-policy">Se guarda en <b>{{ modelValue.name }}</b>
      <button type="button" class="rc-link" :disabled="disabled" @click="emit('update:modelValue', null)">Cambiar</button>
    </p>
    <TransferProductSearch v-else :context="context" :label="`Producto de esta sucursal donde se guarda ${name}`" placeholder="Busca por nombre, SKU o código de barras" :disabled="disabled" @pick="pick" />
    <div v-if="modelValue?.hasVariants" class="order-field">
      <span>Variante</span>
      <HfCombobox data-testid="pick-variant" :label="`Variante de ${modelValue.name}`" placeholder="Elige la variante" :items="variantItems" :model-value="modelValue.variantId" :invalid="!modelValue.variantId" :disabled="disabled" @update:model-value="pickVariant" />
    </div>
  </div>
</template>
