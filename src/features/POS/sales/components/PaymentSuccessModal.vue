<script setup lang="ts">
import { computed } from 'vue'
import type { SalePaymentStatus } from '../interfaces/sale.types'
import { SALE_PAYMENT_STATUS } from '../constants/sale.constants' // sdd/magic-string-constants slice 3
import { formatCentsMXN } from '../utils/currency.utils'
import { formatSaleDate } from '../utils/saleDate.utils'

const props = withDefaults(defineProps<{
  open: boolean
  /** VENTAS-20: the charged sale, for «Ver venta» and «Recibo ticket». */
  saleId?: string
  folio: string
  totalCents: number
  paidCents: number
  changeDueCents?: number
  debtCents?: number
  paymentStatus?: SalePaymentStatus
  confirmedAt: string
  /** Teleport boundary marker forwarded to the Modal's `ui.content` (Venta passes the sales entry portal). */
  portalClass?: string
  /**
   * linked-customers T3b (handoff 76 §9.7): when store credit of another branch paid part of the sale,
   * each part in words («Saldo a favor · Sucursal Centro $130.00»). Empty: the receipt is as before.
   */
  storeCreditParts?: readonly string[]
}>(), {
  debtCents: 0,
  paymentStatus: SALE_PAYMENT_STATUS.PAID,
})

const emit = defineEmits<{
  'update:open': [open: boolean]
  'print-ticket': [saleId: string]
}>()

// VENTAS-24: the same date format as the sale detail and history («Hoy a las 08:58»).
function formatDate(value: string): string {
  return formatSaleDate(value)
}

const debtStatus = computed(() => {
  if (props.paymentStatus === SALE_PAYMENT_STATUS.PARTIAL) {
    return { label: 'Parcial', color: 'warning' as const }
  }

  if (props.paymentStatus === SALE_PAYMENT_STATUS.CREDIT) {
    return { label: 'Crédito', color: 'error' as const }
  }

  return { label: 'Pagado', color: 'success' as const }
})

// The content root carries the caller's portal marker (Venta passes the sales
// entry portal) plus the owned checkout composition marker.
const modalUi = computed(() => ({
  content: ['sm:max-w-md', props.portalClass, 'sales-pos-checkout'].filter(Boolean).join(' '),
}))
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    title="Cobro confirmado"
    description="La venta fue registrada correctamente."
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4 sales-pos-checkout-success">
        <div class="flex items-center gap-3">
          <span class="flex h-11 w-11 items-center justify-center rounded-full bg-success text-(--hf-on-action)">
            <UIcon name="i-lucide-check" class="h-6 w-6" />
          </span>
          <div>
            <p class="text-sm text-muted">Folio</p>
            <p class="text-lg font-semibold text-highlighted">{{ folio }}</p>
          </div>
        </div>

        <dl class="space-y-2 text-sm">
          <div class="flex justify-between gap-4">
            <dt class="text-muted">Total</dt>
            <dd class="font-semibold tabular-nums text-highlighted">{{ formatCentsMXN(totalCents) }}</dd>
          </div>
          <div class="flex justify-between gap-4">
            <dt class="text-muted">Pagado</dt>
            <dd class="font-semibold tabular-nums text-highlighted">{{ formatCentsMXN(paidCents) }}</dd>
          </div>
          <div v-if="(changeDueCents ?? 0) > 0" class="flex justify-between gap-4">
            <dt class="text-muted">Cambio</dt>
            <dd class="font-semibold tabular-nums text-(--hf-heading)">{{ formatCentsMXN(changeDueCents ?? 0) }}</dd>
          </div>
          <div v-if="debtCents > 0" class="flex items-center justify-between gap-4">
            <dt class="text-muted">Deuda generada: {{ formatCentsMXN(debtCents) }}</dt>
            <dd>
              <UBadge :color="debtStatus.color" variant="soft">{{ debtStatus.label }}</UBadge>
            </dd>
          </div>
        </dl>

        <ul
          v-if="storeCreditParts && storeCreditParts.length > 0"
          data-testid="success-store-credit-parts"
          class="space-y-1 text-sm tabular-nums text-(--hf-ink)"
          aria-label="Saldo a favor usado por sucursal"
        >
          <li v-for="part in storeCreditParts" :key="part">{{ part }}</li>
        </ul>

        <p class="text-xs text-muted">Confirmado: {{ formatDate(confirmedAt) }}</p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
        <template v-if="saleId">
          <UButton
            data-testid="success-print-ticket"
            color="neutral"
            variant="outline"
            icon="i-lucide-printer"
            class="justify-center"
            @click="emit('print-ticket', saleId)"
          >
            Recibo ticket
          </UButton>
          <UButton
            data-testid="success-open-sale"
            color="neutral"
            variant="outline"
            icon="i-lucide-receipt"
            class="justify-center"
            :to="`/pos/ventas/${saleId}`"
          >
            Ver venta
          </UButton>
        </template>
        <UButton color="primary" class="sales-entry-primary-action justify-center rounded-xl font-semibold shadow-sm" @click="emit('update:open', false)">Cerrar</UButton>
      </div>
    </template>
  </UModal>
</template>
