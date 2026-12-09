<script setup lang="ts">
import { computed } from 'vue'
import { formatCentsMXN, formatDecimalMoneyExact } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { taxBasisLabels } from '@/features/procurement/purchase-orders/utils/order-lines'
import { quantityText } from '@/features/POS/products/utils/bulk'
import type { GoodsReceipt } from '../interfaces/goods-receipt.types'
import { receiptPaymentState } from '../utils/receipt-payment-state'
import { costPolicyLabels, formatDay, receiptOrigin, receiptSupplierName } from '../utils/receipt-presentation'
// Read-only record of one receipt (its status and payment badges live in ReceiptDetailHeader): what came in, at what cost, how the product cost moved, and its payment.
// Every amount is the server's (§9.11): line subtotal and tax come from the exact cost × quantity rounded once, so
// they are never recomputed from unitCostNetCents here.
const props = defineProps<{ receipt: GoodsReceipt }>()
const cents = (value: number | null | undefined) => typeof value === 'number' ? formatCentsMXN(value) : '—'
// Handoff 73 §10.1: a bulk line reads its server text with the unit («1.250 kg») and its cost per kg.
const amountOf = (line: GoodsReceipt['lines'][number], value: number, display?: string) => quantityText({ value, display, scale: line.quantityScale, unit: line.displayUnit })
const perUnit = (line: GoodsReceipt['lines'][number]) => line.displayUnit ? ` por ${line.displayUnit}` : ''
const lines = computed(() => props.receipt.lines.map(line => ({
  key: line.id,
  name: line.productName,
  variant: line.variantName,
  // A direct purchase has no order to be outside of (report N1).
  outside: line.outsideOrder && Boolean(props.receipt.orderId),
  stockApplied: line.stockApplied,
  // The unit cost as captured, with its tax basis.
  quantity: `${amountOf(line, line.receivedQuantity, line.receivedQuantityDisplay)} × ${formatDecimalMoneyExact(line.unitCost.amount)}${perUnit(line)} ${taxBasisLabels[line.unitCost.taxBasis]}`,
  subtotal: cents(line.subtotalCents),
  tax: `Impuestos ${cents(line.taxCents)}`,
  // §3.2: the product cost before and after this receipt; a reversal keeps it, so it can be corrected by hand.
  cost: `Costo antes ${cents(line.previousCostNetCents)} / después ${cents(line.newCostNetCents)}${line.previousCostNetCents === line.newCostNetCents ? ' (sin cambio)' : ''} · ${costPolicyLabels[line.costPolicyApplied]}`,
  note: line.overReceiptNote,
  lots: line.lots.map(lot => `Lote ${lot.lotNumber} · ${amountOf(line, lot.quantity, lot.quantityDisplay)} · caduca ${formatDay(lot.expirationDate)}`),
})))
// Report 7.1: owed, voided by a reversal or due back as a refund; a plain paid receipt needs no row (its badge says it).
const payment = computed(() => {
  const state = receiptPaymentState(props.receipt)
  return state.kind === 'paid' ? '' : state.detail
})
</script>

<template>
  <div data-testid="receipt-detail" class="order-readonly">
    <p v-if="receipt.status === 'REVERSED'" data-testid="receipt-reversed-note" role="status" class="order-warning">
      Recepción revertida{{ receipt.reversedAt ? ` el ${formatShortDateTime(receipt.reversedAt)}` : '' }}{{ receipt.reversedBy ? ` por ${receipt.reversedBy.displayName}` : '' }}{{ receipt.reverseReason ? `: ${receipt.reverseReason}` : '' }}. Se restó del inventario lo recibido; el costo de los productos quedó como lo dejó esta recepción.
    </p>
    <dl class="order-readonly-details">
      <div class="order-detail"><dt>Proveedor</dt><dd>{{ receiptSupplierName(receipt) }}</dd></div>
      <div class="order-detail"><dt>Origen</dt><dd data-testid="receipt-origin">{{ receiptOrigin(receipt) }}</dd></div>
      <div class="order-detail"><dt>Recibida</dt><dd>{{ formatShortDateTime(receipt.receivedAt) }}{{ receipt.createdBy ? ` · ${receipt.createdBy.displayName}` : '' }}</dd></div>
      <div v-if="receipt.supplierInvoiceNumber" class="order-detail"><dt>Factura</dt><dd>{{ receipt.supplierInvoiceNumber }}</dd></div>
      <div v-if="payment" class="order-detail"><dt>Pago</dt><dd data-testid="receipt-owed">{{ payment }}</dd></div>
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
      <!-- Report 7.14 / 7.8: right-aligned rows like a sale, each labelled with its tax basis. -->
      <dl data-testid="receipt-totals" class="receipt-totals">
        <div><dt>Subtotal <small>sin imp.</small></dt><dd class="order-money">{{ cents(receipt.totals.subtotalCents) }}</dd></div>
        <div><dt>Impuestos</dt><dd class="order-money">{{ cents(receipt.totals.taxCents) }}</dd></div>
        <div class="is-total"><dt>Total <small>con imp.</small></dt><dd data-testid="receipt-total" class="order-money">{{ cents(receipt.totals.totalCents) }}</dd></div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.receipt-detail-lines { display: grid; gap: 8px; }
.receipt-detail-line { display: grid; gap: 2px; padding: 12px; border: 1px solid var(--hf-border); border-radius: 10px; }
.receipt-detail-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
.receipt-detail-subtotal { margin-left: auto; font-weight: 600; }
.receipt-totals { display: grid; justify-items: end; gap: 4px; margin: 0; font-size: 14px; }
.receipt-totals > div { display: grid; grid-template-columns: auto 8rem; gap: 16px; align-items: baseline; }
.receipt-totals dt { color: var(--hf-muted); text-align: right; }
.receipt-totals dt small { font-size: 12px; }
.receipt-totals dd { margin: 0; }
.receipt-totals .is-total { padding-top: 6px; border-top: 1px solid var(--hf-border); }
.receipt-totals .is-total dt, .receipt-totals .is-total dd { color: var(--hf-heading); font-weight: 600; }
</style>
