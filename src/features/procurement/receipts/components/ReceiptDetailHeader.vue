<script setup lang="ts">
import { computed } from 'vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { GoodsReceipt } from '../interfaces/goods-receipt.types'
import { receiptPaymentState } from '../utils/receipt-payment-state'
import { receiptOrigin } from '../utils/receipt-presentation'
// Detail header of a receipt (system «Detail header»): meta line with its badges, the title, one primary, ⋮ and close.
// «Registrar pago…» is the only primary, for an owed receipt; reversing is destructive, so it waits last in the ⋮.
// On the phone the primary moves to the sticky bar (the owner renders it from `primary`).
const props = defineProps<{ receipt: GoodsReceipt | null; canChangePayment: boolean; canReverse: boolean; disabled?: boolean; mobile?: boolean }>()
const emit = defineEmits<{ 'register-payment': []; payment: []; reverse: []; close: [] }>()
const title = computed(() => props.receipt ? `Recepción ${props.receipt.folio}` : 'Recepción')
const state = computed(() => props.receipt ? receiptPaymentState(props.receipt) : null)
const meta = computed(() => props.receipt ? `${receiptOrigin(props.receipt)} · recibida ${formatShortDateTime(props.receipt.receivedAt)}` : '')
const showPrimary = computed(() => props.canChangePayment && state.value?.owes === true)
const actions = computed<RowAction[]>(() => [
  ...(props.canChangePayment ? [{ key: 'payment', label: 'Cambiar pago…', icon: 'i-lucide-wallet', disabled: props.disabled }] : []),
  ...(props.canReverse ? [{ key: 'reverse', label: 'Revertir recepción…', icon: 'i-lucide-undo-2', destructive: true, disabled: props.disabled }] : []),
])
function select(key: string) {
  if (key === 'payment') emit('payment')
  else if (key === 'reverse') emit('reverse')
}
</script>

<template>
  <header data-testid="receipt-header" class="order-header" :class="{ 'is-mobile': mobile }">
    <div class="order-header-row">
      <UButton v-if="mobile" type="button" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="order-header-close" aria-label="Cerrar" :disabled="disabled" @click="emit('close')" />
      <div class="order-header-heading">
        <div v-if="receipt && state" class="order-header-meta">
          <!-- A reversed receipt has one badge that says both things («Revertida · sin adeudo»). -->
          <StatusBadge v-if="!state.reversed" data-testid="receipt-status" label="Activa" tone="success" />
          <StatusBadge data-testid="receipt-payment" :label="state.label" :tone="state.tone" :aria-prefix="state.reversed ? 'Estado:' : 'Pago:'" />
          <span class="order-header-text"><span class="order-header-where">{{ meta }}</span></span>
        </div>
        <!-- tabindex=-1: the opening focus lands here, not on a button (report N10). -->
        <h2 class="order-header-title" tabindex="-1">{{ title }}</h2>
      </div>
      <div class="order-header-actions">
        <button v-if="showPrimary && !mobile" type="button" data-testid="register-payment" class="hf-primary-control" :disabled="disabled" @click="emit('register-payment')"><UIcon name="i-lucide-wallet" aria-hidden="true" />Registrar pago…</button>
        <RowActionsMenu :actions="actions" row-label="la recepción" aria-label="Más acciones de la recepción" portal-class="purchase-orders-portal" @select="select" />
        <UButton v-if="!mobile" type="button" color="neutral" variant="ghost" icon="i-lucide-x" class="order-header-close" aria-label="Cerrar" :disabled="disabled" @click="emit('close')" />
      </div>
    </div>
  </header>
</template>
