<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { PaymentInputStatus } from '../interfaces/goods-receipt.types'
import { formatDay, paymentLabels } from '../utils/receipt-presentation'
import AppResponsiveDrawer from '@/core/shared/components/AppResponsiveDrawer.vue'
import ReceiptDateField from './ReceiptDateField.vue'
import ReceiptPaymentFields from './ReceiptPaymentFields.vue'
// «Pago y factura»: one compact section on desktop; on a phone one row that opens a bottom sheet (design 04).
const props = defineProps<{ mobile: boolean; disabled?: boolean; messages: Record<string, string[]> }>()
const status = defineModel<PaymentInputStatus | ''>('status', { required: true })
const dueDate = defineModel<string>('dueDate', { required: true })
const invoice = defineModel<string>('invoice', { required: true })
const receivedAt = defineModel<string>('receivedAt', { required: true })
const note = defineModel<string>('note', { required: true })
const open = defineModel<boolean>('open', { default: false })
const noteOpen = shallowRef(Boolean(note.value))
const showNote = computed(() => noteOpen.value || Boolean(note.value) || Boolean(props.messages['/note']))
const hasError = computed(() => ['/payment/status', '/receivedAt', '/note'].some(path => props.messages[path]?.length))
const rowSummary = computed(() => {
  const payment = !status.value ? 'Sin indicar si está pagada' : status.value === 'OWED' && dueDate.value ? `${paymentLabels.OWED} · vence ${formatDay(dueDate.value)}` : paymentLabels[status.value]
  return [payment, invoice.value.trim() ? `factura ${invoice.value.trim()}` : 'sin factura'].join(' · ')
})
</script>

<template>
  <template v-if="mobile">
    <button type="button" data-testid="receipt-payment-row" class="rc-sheet-row" :class="{ 'is-invalid': hasError }" aria-haspopup="dialog" :disabled="disabled" @click="open = true">
      <span class="rc-sheet-row-text"><strong>Pago y factura</strong><span>{{ rowSummary }}</span></span>
      <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
    </button>
    <AppResponsiveDrawer v-model:open="open" title="Pago y factura" description="Pago, factura, fecha y nota de la recepción" portal-class="hf-theme hf-ui purchase-orders-portal">
      <template #body>
        <div class="rc-payment-sheet" data-testid="receipt-payment-sheet">
          <ReceiptPaymentFields v-model:status="status" v-model:due-date="dueDate" id-prefix="receipt" :disabled="disabled" :status-message="messages['/payment/status']?.[0]" />
          <label class="order-field">Factura del proveedor (opcional)<input v-model="invoice" data-testid="receipt-invoice" type="text" placeholder="Ej. FAC-1234" :disabled="disabled" /></label>
          <div class="order-field">
            <span>Fecha de recepción (opcional)</span>
            <ReceiptDateField v-model="receivedAt" data-testid="receipt-received-at" label="Fecha de recepción" with-time :disabled="disabled" :invalid="Boolean(messages['/receivedAt'])" />
            <span v-for="(message, n) in messages['/receivedAt']" :key="n" class="order-warning">{{ message }}</span>
            <span v-if="!messages['/receivedAt'] && !receivedAt" class="order-hint">Si la dejas vacía, se usa la hora en que se registre.</span>
          </div>
          <label class="order-field">Nota (opcional)<textarea v-model="note" data-testid="receipt-note" rows="2" placeholder="Ej. La caja llegó golpeada" :disabled="disabled" />
            <span v-for="(message, n) in messages['/note']" :key="n" class="order-warning">{{ message }}</span>
          </label>
        </div>
      </template>
      <template #footer>
        <div class="rc-payment-sheet-foot"><UButton type="button" class="hf-primary-control w-full justify-center" data-testid="receipt-payment-done" @click="open = false">Listo</UButton></div>
      </template>
    </AppResponsiveDrawer>
  </template>
  <section v-else id="receipt-payment" class="rc-datos" aria-labelledby="receipt-payment-title">
    <h2 id="receipt-payment-title">Pago y factura</h2>
    <div class="rc-datos-grid">
      <ReceiptPaymentFields v-model:status="status" v-model:due-date="dueDate" id-prefix="receipt" :disabled="disabled" :status-message="messages['/payment/status']?.[0]" />
      <label class="order-field">Factura del proveedor (opcional)<input v-model="invoice" data-testid="receipt-invoice" type="text" placeholder="Ej. FAC-1234" :disabled="disabled" /></label>
      <div class="order-field">
        <span>Fecha de recepción (opcional)</span>
        <ReceiptDateField v-model="receivedAt" data-testid="receipt-received-at" label="Fecha de recepción" with-time :disabled="disabled" :invalid="Boolean(messages['/receivedAt'])" />
        <span v-for="(message, n) in messages['/receivedAt']" :key="n" class="order-warning">{{ message }}</span>
        <span v-if="!messages['/receivedAt'] && !receivedAt" class="order-hint">Vacía: se usa la hora en que se registre.</span>
      </div>
      <div v-if="!showNote" class="order-field rc-datos-note-button">
        <span aria-hidden="true">&nbsp;</span>
        <UButton type="button" color="neutral" variant="ghost" icon="i-lucide-plus" data-testid="receipt-add-note" :disabled="disabled" @click="noteOpen = true">Nota</UButton>
      </div>
    </div>
    <label v-if="showNote" class="order-field">Nota (opcional)<textarea v-model="note" data-testid="receipt-note" rows="2" placeholder="Ej. La caja llegó golpeada" :disabled="disabled" />
      <span v-for="(message, n) in messages['/note']" :key="n" class="order-warning">{{ message }}</span>
    </label>
  </section>
</template>
