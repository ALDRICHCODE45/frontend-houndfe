<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN, formatDecimalMoneyExact } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { taxBasisLabels } from '@/features/procurement/purchase-orders/utils/order-lines'
import type { GoodsReceipt } from '../interfaces/goods-receipt.types'
import { costPolicyLabels, formatDay, paymentText, paymentTones, receiptOrigin, receiptStatusLabels, receiptStatusTones, receiptSupplierName } from '../utils/receipt-presentation'
// Read-only record of one receipt: what came in, at what cost, how the product cost moved, and its payment.
// Every amount is the server's (§9.11): line subtotal and tax come from the exact cost × quantity rounded once, so
// they are never recomputed from unitCostNetCents here.
const props = defineProps<{ receipt: GoodsReceipt }>()
const cents = (value: number | null | undefined) => typeof value === 'number' ? formatCentsMXN(value) : '—'
const lines = computed(() => props.receipt.lines.map(line => ({
  key: line.id,
  name: line.productName,
  variant: line.variantName,
  outside: line.outsideOrder,
  stockApplied: line.stockApplied,
  // The unit cost as captured, with its tax basis.
  quantity: `${line.receivedQuantity} × ${formatDecimalMoneyExact(line.unitCost.amount)} ${taxBasisLabels[line.unitCost.taxBasis]}`,
  subtotal: cents(line.subtotalCents),
  tax: `Impuestos ${cents(line.taxCents)}`,
  // §3.2: the product cost before and after this receipt; a reversal keeps it, so it can be corrected by hand.
  cost: `Costo antes ${cents(line.previousCostNetCents)} / después ${cents(line.newCostNetCents)}${line.previousCostNetCents === line.newCostNetCents ? ' (sin cambio)' : ''} · ${costPolicyLabels[line.costPolicyApplied]}`,
  note: line.overReceiptNote,
  lots: line.lots.map(lot => `Lote ${lot.lotNumber} · ${lot.quantity} · caduca ${formatDay(lot.expirationDate)}`),
})))
const owed = computed(() => {
  const payment = props.receipt.payment
  if (payment.status !== 'OWED') return ''
  return `Adeudo ${cents(payment.amountCents)}${payment.dueDate ? ` · vence ${formatDay(payment.dueDate)}` : ''}`
})
</script>

<template>
  <div data-testid="receipt-detail" class="order-readonly">
    <div class="order-header-meta">
      <StatusBadge data-testid="receipt-status" :label="receiptStatusLabels[receipt.status]" :tone="receiptStatusTones[receipt.status]" />
      <StatusBadge data-testid="receipt-payment" :label="paymentText(receipt.payment)" :tone="paymentTones[receipt.payment.status]" aria-prefix="Pago:" />
    </div>
    <p v-if="receipt.status === 'REVERSED'" data-testid="receipt-reversed-note" role="status" class="order-warning">
      Recepción revertida{{ receipt.reversedAt ? ` el ${formatShortDateTime(receipt.reversedAt)}` : '' }}{{ receipt.reversedBy ? ` por ${receipt.reversedBy.displayName}` : '' }}{{ receipt.reverseReason ? `: ${receipt.reverseReason}` : '' }}. Se restó del inventario lo recibido; el costo de los productos quedó como lo dejó esta recepción.
    </p>
    <dl class="order-readonly-details">
      <div class="order-detail"><dt>Proveedor</dt><dd>{{ receiptSupplierName(receipt) }}</dd></div>
      <div class="order-detail"><dt>Origen</dt><dd data-testid="receipt-origin">{{ receiptOrigin(receipt) }}</dd></div>
      <div class="order-detail"><dt>Recibida</dt><dd>{{ formatShortDateTime(receipt.receivedAt) }}{{ receipt.createdBy ? ` · ${receipt.createdBy.displayName}` : '' }}</dd></div>
      <div v-if="receipt.supplierInvoiceNumber" class="order-detail"><dt>Factura</dt><dd>{{ receipt.supplierInvoiceNumber }}</dd></div>
      <div v-if="owed" class="order-detail"><dt>Pago</dt><dd data-testid="receipt-owed">{{ owed }}</dd></div>
      <div class="order-detail"><dt>Nota</dt><dd class="order-readonly-note">{{ receipt.note || 'Sin nota' }}</dd></div>
    </dl>
    <section class="order-section" aria-label="Productos recibidos">
      <h2>Productos · {{ lines.length }}</h2>
      <ul class="receipt-detail-lines">
        <li v-for="line in lines" :key="line.key" data-testid="receipt-line" class="receipt-detail-line">
          <div class="receipt-detail-head">
            <span class="order-line-name">{{ line.name }}<template v-if="line.variant"> · {{ line.variant }}</template></span>
            <span v-if="line.outside" class="order-readonly-chip">Fuera de la orden</span>
            <span v-if="!line.stockApplied" class="order-readonly-chip">No mueve existencias</span>
            <span data-testid="receipt-line-subtotal" class="order-money receipt-detail-subtotal">{{ line.subtotal }}</span>
          </div>
          <span class="order-hint order-money">{{ line.quantity }} · <span data-testid="receipt-line-tax">{{ line.tax }}</span></span>
          <span data-testid="receipt-line-cost" class="order-hint">{{ line.cost }}</span>
          <span v-for="lot in line.lots" :key="lot" class="order-hint">{{ lot }}</span>
          <span v-if="line.note" class="order-hint">Nota: {{ line.note }}</span>
        </li>
      </ul>
      <dl class="order-readonly-details receipt-totals">
        <div class="order-detail"><dt>Subtotal</dt><dd class="order-money">{{ cents(receipt.totals.subtotalCents) }}</dd></div>
        <div class="order-detail"><dt>Impuestos</dt><dd class="order-money">{{ cents(receipt.totals.taxCents) }}</dd></div>
        <div class="order-detail"><dt>Total</dt><dd data-testid="receipt-total" class="order-money"><strong>{{ cents(receipt.totals.totalCents) }}</strong></dd></div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.receipt-detail-lines { display: grid; gap: 8px; }
.receipt-detail-line { display: grid; gap: 2px; padding: 12px; border: 1px solid var(--hf-border); border-radius: 10px; }
.receipt-detail-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
.receipt-detail-subtotal { margin-left: auto; font-weight: 600; }
</style>
