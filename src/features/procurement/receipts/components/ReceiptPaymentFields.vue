<script setup lang="ts">
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { PaymentInputStatus } from '../interfaces/goods-receipt.types'
import { paymentItems } from '../utils/receipt-presentation'
import ReceiptDateField from './ReceiptDateField.vue'
// Handoff 69 §3.1/§3.3: paid or owed, no partial payments; the due date only applies to an owed receipt.
// Two short options: a segmented control (design system «Selección sin checkboxes»).
// `amountCents`: the stored receipt's total, so the owed hint names the amount (report N13); unknown while registering.
const props = defineProps<{ disabled?: boolean; statusMessage?: string; idPrefix: string; amountCents?: number }>()
const status = defineModel<PaymentInputStatus | ''>('status', { required: true })
const dueDate = defineModel<string>('dueDate', { required: true })
function pick(value: string) { if (value === 'PAID' || value === 'OWED') status.value = value }
const labelId = `${props.idPrefix}-payment-label`
</script>

<template>
  <div class="order-grid receipt-payment">
    <div class="order-field">
      <span :id="labelId">Pago</span>
      <HfSegmented :data-testid="`${idPrefix}-payment-status`" label="Pago" :labelledby="labelId" :items="paymentItems" :model-value="status || null" :disabled="disabled" :aria-invalid="statusMessage ? 'true' : undefined" @update:model-value="pick" />
      <span v-if="statusMessage" class="order-warning">{{ statusMessage }}</span>
    </div>
    <div v-if="status === 'OWED'" class="order-field">
      <span>Vence el (opcional)</span>
      <ReceiptDateField v-model="dueDate" :data-testid="`${idPrefix}-due-date`" label="Vence el" :disabled="disabled" />
      <span :data-testid="`${idPrefix}-owed-hint`" class="order-hint">El adeudo es el total de la recepción{{ amountCents === undefined ? '.' : `: ${formatCentsMXN(amountCents)} con imp.` }}</span>
    </div>
  </div>
</template>
