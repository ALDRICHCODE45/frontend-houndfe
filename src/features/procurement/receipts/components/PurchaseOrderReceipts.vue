<script setup lang="ts">
import { getCurrentInstance } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useGoodsReceipts, type ReceiptReadContext } from '../composables/useGoodsReceipts'
import { receiptPaymentState } from '../utils/receipt-payment-state'
// Handoff 69 §1: an order may have several receipts; its record lists them and links each one.
const props = defineProps<{ orderId: string; context: ReceiptReadContext }>()
const receipts = useGoodsReceipts(() => props.context, () => props.orderId)
const { items, total, isLoading, error } = receipts
const href = (id: string) => `/procurement/receipts?recepcion=${encodeURIComponent(id)}`
const router = getCurrentInstance()?.appContext.config.globalProperties.$router
function go(event: MouseEvent, id: string) {
  if (!router || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  void router.push(href(id))
}
</script>

<template>
  <section data-testid="order-receipts" class="order-section" aria-label="Recepciones de la orden">
    <h2>Recepciones · {{ total }}</h2>
    <p v-if="isLoading" role="status">Consultando recepciones…</p>
    <p v-else-if="error" role="alert" class="order-warning">No se pudieron cargar las recepciones. <UButton type="button" color="neutral" variant="outline" @click="receipts.refresh">Reintentar</UButton></p>
    <p v-else-if="!items.length" class="order-empty">Todavía no se ha recibido mercancía de esta orden.</p>
    <ul v-else class="order-receipts">
      <li v-for="receipt in items" :key="receipt.id" class="order-receipt">
        <a data-testid="order-receipt-link" class="order-link" :href="href(receipt.id)" @click="go($event, receipt.id)">{{ receipt.folio }}</a>
        <span class="order-hint">{{ formatShortDateTime(receipt.receivedAt) }}</span>
        <!-- Report 7.1: one badge; a reversed receipt reads «Revertida · sin adeudo», never «Por pagar». -->
        <StatusBadge data-testid="order-receipt-payment" :label="receiptPaymentState(receipt).label" :tone="receiptPaymentState(receipt).tone" :aria-prefix="receipt.status === 'REVERSED' ? 'Estado:' : 'Pago:'" />
        <span class="order-money order-receipt-total">{{ formatCentsMXN(receipt.totals.totalCents) }}</span>
      </li>
    </ul>
    <p v-if="total > items.length" class="order-hint">Se muestran las {{ items.length }} más recientes.</p>
  </section>
</template>

<style scoped>
.order-receipts { display: grid; gap: 8px; }
.order-receipt { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 8px 0; border-bottom: 1px solid var(--hf-border); }
.order-receipt-total { margin-left: auto; }
/* Integration smoke L8: a short folio («C4») still gets a 44px-wide target (the link is already 44px tall). */
.order-receipt .order-link { min-width: 44px; }
</style>
