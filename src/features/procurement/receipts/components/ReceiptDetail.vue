<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { GoodsReceipt } from '../interfaces/goods-receipt.types'
import { costPolicyLabels, formatDay, paymentText, paymentTones, receiptOrigin, receiptStatusLabels, receiptStatusTones, receiptSupplierName } from '../utils/receipt-presentation'
// Read-only record of one receipt: what came in, at what cost, how the product cost moved, and its payment.
const props = defineProps<{ receipt: GoodsReceipt }>()
const cents = (value: number | null | undefined) => typeof value === 'number' ? formatCentsMXN(value) : '—'
const lines = computed(() => props.receipt.lines.map((line, index) => ({
  key: line.lineId ?? `${index}`,
  name: line.productName || 'Producto',
  variant: line.variantName || null,
  outside: line.outsideOrder === true,
  quantity: String(line.receivedQuantity),
  unitCost: cents(line.unitCostNetCents),
  policy: line.costPolicyApplied ? costPolicyLabels[line.costPolicyApplied] : '—',
  // §4: the product cost before and after this receipt, so a reversal (which keeps the cost) can be corrected by hand.
  costChange: line.previousCostNetCents === line.newCostNetCents ? `Sin cambio (${cents(line.newCostNetCents)})` : `${cents(line.previousCostNetCents)} → ${cents(line.newCostNetCents)}`,
  note: line.overReceiptNote || null,
  lots: line.lots.map(lot => `Lote ${lot.lotNumber} · ${lot.quantity} · caduca ${formatDay(lot.expirationDate)}`),
})))
</script>

<template>
  <div data-testid="receipt-detail" class="order-readonly">
    <div class="order-header-meta">
      <StatusBadge data-testid="receipt-status" :label="receiptStatusLabels[receipt.status]" :tone="receiptStatusTones[receipt.status]" />
      <StatusBadge data-testid="receipt-payment" :label="paymentText(receipt.payment)" :tone="paymentTones[receipt.payment.status]" aria-prefix="Pago:" />
    </div>
    <p v-if="receipt.status === 'REVERSED'" data-testid="receipt-reversed-note" role="status" class="order-warning">
      Recepción revertida{{ receipt.reversedAt ? ` el ${formatShortDateTime(receipt.reversedAt)}` : '' }}{{ receipt.reversalReason ? `: ${receipt.reversalReason}` : '' }}. Se restó del inventario lo recibido; el costo de los productos quedó como lo dejó esta recepción.
    </p>
    <dl class="order-readonly-details">
      <div class="order-detail"><dt>Proveedor</dt><dd>{{ receiptSupplierName(receipt) }}</dd></div>
      <div class="order-detail"><dt>Origen</dt><dd data-testid="receipt-origin">{{ receiptOrigin(receipt) }}</dd></div>
      <div class="order-detail"><dt>Recibida</dt><dd>{{ formatShortDateTime(receipt.receivedAt) }}</dd></div>
      <div v-if="receipt.supplierInvoiceNumber" class="order-detail"><dt>Factura</dt><dd>{{ receipt.supplierInvoiceNumber }}</dd></div>
      <div class="order-detail"><dt>Nota</dt><dd class="order-readonly-note">{{ receipt.note || 'Sin nota' }}</dd></div>
    </dl>
    <section class="order-section" aria-label="Productos recibidos">
      <h2>Productos · {{ lines.length }}</h2>
      <ul class="receipt-detail-lines">
        <li v-for="line in lines" :key="line.key" class="receipt-detail-line">
          <div class="receipt-detail-head">
            <span class="order-line-name">{{ line.name }}<template v-if="line.variant"> · {{ line.variant }}</template></span>
            <span v-if="line.outside" class="order-readonly-chip">Fuera de la orden</span>
            <span class="order-money">{{ line.quantity }} × {{ line.unitCost }} <small class="order-line-tax">sin imp.</small></span>
          </div>
          <span class="order-hint">Costo: {{ line.policy }} · {{ line.costChange }}</span>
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
.receipt-detail-head .order-money { margin-left: auto; }
</style>
