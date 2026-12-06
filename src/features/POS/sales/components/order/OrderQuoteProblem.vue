<script setup lang="ts">
/**
 * Why there is no quote (handoff 35 §7, quote route): packaging data missing
 * (lists the products and fields), no box fits, incomplete address, origin not
 * configured, no items, or every provider down (503, with each reason). Always
 * offers «Reintentar».
 */
import { computed } from 'vue'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import {
  packagingFieldsText,
  packagingMissingItems,
  unavailableFromError,
  unavailableProviderMessage,
  unavailableProviderText,
  type OrderApiError,
} from '@/features/shipping/pos-order/utils/posOrderErrors'

const props = defineProps<{
  error: OrderApiError
  message: string
  canOverridePackage: boolean
}>()

const emit = defineEmits<{ retry: []; 'change-package': [] }>()

const title = computed(() => {
  switch (props.error.code) {
    case 'PACKAGING_DATA_MISSING':
      return 'Faltan medidas o peso en productos'
    case 'NO_SHIPPING_BOX_FITS':
      return 'Ninguna caja alcanza'
    case 'SHIPPING_ADDRESS_INCOMPLETE':
      return 'Dirección incompleta'
    case 'SHIPPING_QUOTE_UNAVAILABLE':
      return 'Ningún proveedor respondió'
    default:
      return 'No se pudo cotizar'
  }
})

const items = computed(() => packagingMissingItems(props.error))
const providers = computed(() => unavailableFromError(props.error))
const suggestOverride = computed(
  () => props.canOverridePackage && (props.error.code === 'NO_SHIPPING_BOX_FITS' || props.error.code === 'PACKAGING_DATA_MISSING'),
)
</script>

<template>
  <div class="sales-pos-order__notice" data-tone="danger" role="alert" data-testid="order-quote-problem">
    <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="sales-pos-order__notice-title">{{ title }}</p>
      <ul v-if="items.length" class="sales-pos-order__list">
        <li v-for="item in items" :key="`${item.productId}-${item.variantId ?? ''}`">
          {{ item.name }}: {{ packagingFieldsText(item.missing) }}
        </li>
      </ul>
      <ul v-else-if="providers.length" class="sales-pos-order__list">
        <li v-for="(entry, index) in providers" :key="index">
          {{ providerName(entry.provider) }}: {{ unavailableProviderText(entry) }}
          <span v-if="unavailableProviderMessage(entry)" class="block text-xs">{{ unavailableProviderMessage(entry) }}</span>
        </li>
      </ul>
      <p v-else>{{ message }}</p>
      <p v-if="items.length">Captúralos en Productos y vuelve a cotizar.</p>
      <p v-if="suggestOverride">También puedes capturar el paquete a mano con «Cambiar paquete».</p>
    </div>
    <!-- ENVIOS-02: the manager captures the package right here instead of only «Reintentar». -->
    <UButton
      v-if="suggestOverride"
      data-testid="order-quote-change-package"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-lucide-package"
      label="Cambiar paquete"
      @click="emit('change-package')"
    />
    <UButton
      data-testid="order-quote-retry"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-lucide-refresh-cw"
      label="Reintentar"
      @click="emit('retry')"
    />
  </div>
</template>
