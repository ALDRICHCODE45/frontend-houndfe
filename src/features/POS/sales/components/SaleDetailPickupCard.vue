<script lang="ts">
import type { SaleDetail } from '../interfaces/sale.types'

/**
 * Handoff 70 §8.6: a bot order to pick up at the store (`channel: ONLINE`, `fulfillmentMode: PICKUP`)
 * that is still waiting. POS «recoger en tienda» orders carry an `order` block with their own
 * «Entregar pedido»; bot sales do not (`order: null`), so this card offers it.
 */
export function isBotPickupAwaitingHandover(
  sale: Pick<SaleDetail, 'channel' | 'fulfillmentMode' | 'status' | 'deliveryStatus'> & { order?: unknown },
): boolean {
  return (
    sale.channel === 'ONLINE'
    && sale.fulfillmentMode === 'PICKUP'
    && sale.status === 'CONFIRMED'
    && sale.deliveryStatus === 'PENDING'
    && sale.order == null
  )
}
</script>

<script setup lang="ts">
/**
 * SaleDetailPickupCard — «Recoger en tienda» of a bot order (handoff 70 §8.6): «Entregar pedido» uses
 * the same handover dialog as the POS orders (optional balance in the same request, ORDER_BALANCE_DUE,
 * SALE_STOCK_SHORTAGE explained inline). `update:Sale` gates it (the parent decides).
 */
import { computed, shallowRef } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import OrderHandoverDialog from '@/features/shipping/orders/components/OrderHandoverDialog.vue'

const props = defineProps<{ sale: SaleDetail; canHandover: boolean; portalClass?: string }>()

const open = shallowRef(false)
// Live audit M4: a shortage blocks the handover (409 SALE_STOCK_SHORTAGE), so it is not the primary.
const shortage = computed(() => props.sale.hasStockShortage === true)
const title = computed(() => {
  const who = props.sale.customer?.name
  return `Venta ${props.sale.folio}${who ? ` · ${who}` : ''}`
})
</script>

<template>
  <HfSectionCard title="Recoger en tienda" data-testid="sale-pickup-card">
    <p class="text-sm text-(--hf-ink)">Pedido del chatbot para recoger en la sucursal.</p>
    <div v-if="canHandover" class="mt-3 space-y-2">
      <p v-if="shortage" class="text-[13px] font-semibold text-(--hf-warning)" data-testid="sale-pickup-shortage">
        Falta stock: vuelve a apartarlo antes de entregar.
      </p>
      <UButton
        :color="shortage ? 'neutral' : 'primary'"
        :variant="shortage ? 'outline' : 'solid'"
        icon="i-lucide-package-check"
        class="min-h-11"
        data-testid="sale-pickup-handover"
        @click="open = true"
      >
        Entregar pedido
      </UButton>
    </div>
    <OrderHandoverDialog
      v-if="canHandover"
      v-model:open="open"
      :sale-id="sale.id"
      :open-debt-cents="sale.debtCents"
      :title="title"
      :items="sale.items"
      :portal-class="portalClass"
    />
  </HfSectionCard>
</template>
