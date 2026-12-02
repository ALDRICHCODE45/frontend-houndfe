<script setup lang="ts">
/**
 * One row per provider that could not quote (handoff 35 §3
 * `unavailableProviders`): shown as unavailable, never as a failure of the
 * whole quote (owner D1/S2). NEIGHBORHOOD_NOT_RECOGNIZED offers the Sepomex
 * colonias the provider knows; choosing one corrects the colonia of the
 * customer's address and quotes again (only with `update:Customer`).
 */
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import { unavailableProviderText } from '@/features/shipping/pos-order/utils/posOrderErrors'
import type { UnavailableProvider } from '@/features/shipping/pos-order/interfaces/pos-order.types'

defineProps<{
  providers: readonly UnavailableProvider[]
  canCorrect: boolean
  busy?: boolean
}>()

const emit = defineEmits<{ suggest: [neighborhood: string] }>()
</script>

<template>
  <div
    v-for="(entry, index) in providers"
    :key="`${entry.provider}-${entry.reason}-${index}`"
    class="sales-pos-order-unavailable"
    data-testid="order-unavailable"
  >
    <p>
      <span class="sales-pos-order__strong">{{ providerName(entry.provider) }} no disponible.</span>
      {{ unavailableProviderText(entry) }}
    </p>
    <template v-if="entry.reason === 'NEIGHBORHOOD_NOT_RECOGNIZED' && entry.suggestions?.length">
      <template v-if="canCorrect">
        <p>Elige la colonia que reconoce y volvemos a cotizar:</p>
        <div class="sales-pos-order-chips">
          <UButton
            v-for="suggestion in entry.suggestions"
            :key="suggestion"
            data-testid="order-suggestion"
            color="neutral"
            variant="outline"
            size="sm"
            :label="suggestion"
            :disabled="busy"
            @click="emit('suggest', suggestion)"
          />
        </div>
        <p class="text-xs">Se corrige la colonia en la dirección del cliente.</p>
      </template>
      <p v-else>
        Colonias que reconoce: {{ entry.suggestions.join(', ') }}. Pide a alguien con permiso de editar clientes que
        corrija la dirección.
      </p>
    </template>
  </div>
</template>
