<script setup lang="ts">
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import type { PaymentStatus } from '../interfaces/goods-receipt.types'
import { paymentItems } from '../utils/receipt-presentation'
// Handoff 69 §3.1/§3.3: paid or owed, no partial payments; the due date only applies to an owed receipt.
defineProps<{ disabled?: boolean; statusMessage?: string; idPrefix: string }>()
const status = defineModel<PaymentStatus | ''>('status', { required: true })
const dueDate = defineModel<string>('dueDate', { required: true })
function pick(value: string | string[] | null) { if (value === 'PAID' || value === 'OWED') status.value = value }
</script>

<template>
  <div class="order-grid receipt-payment">
    <label class="order-field">Pago
      <HfCombobox :data-testid="`${idPrefix}-payment-status`" label="Pago" placeholder="Elige si está pagada o por pagar" :items="paymentItems" :model-value="status || null" :disabled="disabled" :invalid="Boolean(statusMessage)" @update:model-value="pick" />
      <span v-if="statusMessage" class="order-warning">{{ statusMessage }}</span>
    </label>
    <label v-if="status === 'OWED'" class="order-field">Vence el (opcional)
      <input v-model="dueDate" :data-testid="`${idPrefix}-due-date`" type="date" :disabled="disabled" />
      <span class="order-hint">El adeudo es el total de la recepción.</span>
    </label>
  </div>
</template>
