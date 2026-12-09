<script setup lang="ts">
/**
 * SaleDetailStockCard — the stock of a sale (handoff 70 §3, §8.3, §8.5, reserved-stock T1/T2).
 *
 * - «Descuenta al entregar» when the charge reserved the stock (`stockMode: AT_DELIVERY`).
 * - «Falta stock» when another sale took units with a manager PIN; «Volver a apartar» (`update:Sale`,
 *   the parent decides) re-reserves them from the available stock. The parent owns the request.
 */
import { computed } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { SaleDetail } from '../interfaces/sale.types'
import { stockModeNote } from '../utils/saleStock.utils'

const props = defineProps<{
  sale: Pick<SaleDetail, 'stockMode' | 'hasStockShortage' | 'deliveryStatus' | 'status'>
  canReReserve: boolean
  pending: boolean
  errorMessage: string | null
}>()
const emit = defineEmits<{ 're-reserve': [] }>()

const modeNote = computed(() => stockModeNote(props.sale.stockMode))
const shortage = computed(() => props.sale.hasStockShortage === true)
const visible = computed(() => modeNote.value !== null || shortage.value)
const pendingDelivery = computed(() => props.sale.deliveryStatus === 'PENDING')
const showAction = computed(() => shortage.value && props.canReReserve && props.sale.status === 'CONFIRMED')
</script>

<template>
  <HfSectionCard v-if="visible" title="Inventario" data-testid="sale-stock-card">
    <div class="space-y-3 text-sm">
      <div v-if="modeNote" class="space-y-0.5" data-testid="sale-stock-mode">
        <p class="font-semibold text-(--hf-heading)">{{ modeNote }}</p>
        <p class="text-[13px] text-(--hf-muted)">
          {{
            pendingDelivery
              ? 'El cobro apartó el stock; sale del inventario cuando se entregue. Si se cancela, vuelve a estar disponible.'
              : 'El cobro apartó el stock y salió del inventario al entregar o cancelar.'
          }}
        </p>
      </div>

      <div v-if="shortage" class="space-y-2" data-testid="sale-stock-shortage">
        <StatusBadge label="Falta stock" tone="warning" icon="i-lucide-package-x" aria-prefix="Inventario:" />
        <p class="text-[13px] text-(--hf-ink)">
          Se vendieron unidades apartadas de esta venta con autorización de un gerente. No se puede entregar hasta
          volver a apartarlas.
        </p>
        <!-- Live audit M4/M6: while the shortage lasts this is the page's primary action (44px). -->
        <UButton
          v-if="showAction"
          icon="i-lucide-package-check"
          class="hf-primary-control min-h-11"
          data-testid="sale-stock-re-reserve"
          :loading="pending"
          :disabled="pending"
          @click="emit('re-reserve')"
        >
          Volver a apartar
        </UButton>
        <!-- Live audit M7: the inline error of the action is a live region under its button. -->
        <div v-if="errorMessage" role="alert" data-testid="sale-stock-re-reserve-error">
          <UAlert color="warning" variant="soft" :description="errorMessage" />
        </div>
      </div>
    </div>
  </HfSectionCard>
</template>
