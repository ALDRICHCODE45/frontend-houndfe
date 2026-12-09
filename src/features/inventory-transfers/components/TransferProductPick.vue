<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { usePurchaseOrderProducts, usePurchaseOrderVariants, type OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import OrderReferencePicker, { type OrderReferenceOption } from '@/features/procurement/purchase-orders/components/OrderReferencePicker.vue'
import type { PickedProduct } from '../utils/transfer-receive'

// §10.2 PICK: another product of THIS branch (the session is the destination), and its variant when it has variants.
const props = defineProps<{ modelValue: PickedProduct | null; context: OrderProductReadContext; name: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: PickedProduct | null] }>()
const products = usePurchaseOrderProducts(() => props.context)
const { search, items, error, isFetching, hasNext, hasPrevious } = products
// Only products with stock can receive units (archived ones never come back from the search).
const stocked = computed(() => items.value.filter(item => item.useStock && item.type === 'PRODUCT'))
const options = computed(() => stocked.value.map(item => ({ id: item.id, label: item.name })))
const selected = shallowRef<OrderReferenceOption | null>(props.modelValue ? { id: props.modelValue.productId, label: props.modelValue.name } : null)
function pick(option: OrderReferenceOption | null) {
  selected.value = option
  const product = stocked.value.find(item => item.id === option?.id)
  emit('update:modelValue', product ? { productId: product.id, variantId: null, name: product.name, variantName: null, hasVariants: product.hasVariants } : null)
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
    <div class="order-field">
      <span>Busca en esta sucursal</span>
      <OrderReferencePicker v-model:search-term="search" :model-value="selected" :label="`Producto donde se guarda ${name}`" :items="options" placeholder="Elige el producto" search-placeholder="Nombre, SKU o código de barras..."
        :loading="isFetching" :disabled="disabled" :error="!!error" :has-next="hasNext" :has-previous="hasPrevious" @update:model-value="pick" @previous="products.back" @next="products.next" @retry="products.refresh" />
    </div>
    <div v-if="modelValue?.hasVariants" class="order-field">
      <span>Variante</span>
      <HfCombobox data-testid="pick-variant" :label="`Variante de ${modelValue.name}`" placeholder="Elige la variante" :items="variantItems" :model-value="modelValue.variantId" :invalid="!modelValue.variantId" :disabled="disabled" @update:model-value="pickVariant" />
    </div>
  </div>
</template>
