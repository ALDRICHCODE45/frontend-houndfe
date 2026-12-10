<script setup lang="ts">
/**
 * SaleCancelRefundSection — the refund block of the POS cancel dialog (handoff 74 §3.2, S4; T5):
 * while the preview loads, a status line; when the sale can no longer be cancelled, why (Spanish);
 * otherwise the paid amount, the deductions the branch policy expects and the net, in the shared
 * deductions editor (editable only with `update:RefundDeduction`, a reason per changed, added or
 * removed item). Emits every edit; the dialog decides what to send.
 */
import { computed } from 'vue'
import DeductionsEditor from '@/core/shared/components/refunds/DeductionsEditor.vue'
import { percentText, type DeductionsEditResult } from '@/core/shared/refunds/deductions'
import type { SaleCancelPreview } from '../interfaces/sale.types'
import type { SaleCancelPreviewStatus } from '../composables/useSaleCancelPreview'
import { cancelBlockReasonText } from '../utils/saleCancelRefund.utils'

const props = withDefaults(
  defineProps<{
    status: SaleCancelPreviewStatus
    preview: SaleCancelPreview | null
    canEditDeductions: boolean
    showErrors?: boolean
    disabled?: boolean
    /** A server rejection of the deductions (403/400/422), shown under the editor. */
    serverError?: string
  }>(),
  { showErrors: false, disabled: false, serverError: undefined },
)
const emit = defineEmits<{ change: [result: DeductionsEditResult] }>()

const blocked = computed(() => props.status === 'ready' && props.preview?.cancellable === false)
const blockText = computed(() => cancelBlockReasonText(props.preview?.cancelBlockReason))

/** §3.2 suggested copy: what the branch policy deducts on a cancellation. */
const policyLine = computed(() => {
  const policy = props.preview?.policy
  if (!policy) return null
  if (policy.type === 'SHIPPING') return 'Deducción sugerida por la sucursal: el envío pagado.'
  if (policy.type === 'PERCENT' && policy.percent !== null) {
    return `Deducción sugerida por la sucursal: ${percentText(policy.percent)} de lo pagado.`
  }
  return 'La sucursal no sugiere deducciones al cancelar.'
})
</script>

<template>
  <section class="space-y-3" aria-labelledby="sale-cancel-refund-title" data-testid="sale-cancel-refund">
    <h3 id="sale-cancel-refund-title" class="text-sm font-semibold text-highlighted">Reembolso</h3>

    <p v-if="status === 'loading'" class="text-sm text-muted" role="status" data-testid="sale-cancel-preview-loading">
      Calculando el reembolso…
    </p>

    <p
      v-else-if="blocked"
      class="flex items-start gap-2 rounded-lg border border-(--hf-warning) bg-(--hf-warning-soft) px-3 py-2 text-sm text-highlighted"
      role="alert"
      data-testid="sale-cancel-blocked"
    >{{ blockText }}</p>

    <template v-else-if="status === 'ready' && preview">
      <p v-if="policyLine" class="text-sm text-muted" data-testid="sale-cancel-policy">{{ policyLine }}</p>
      <p v-if="!canEditDeductions" class="text-sm text-muted" data-testid="sale-cancel-deductions-readonly">
        Se aplican las deducciones sugeridas. Para cambiarlas necesitas el permiso «Cambiar las deducciones de un reembolso».
      </p>
      <DeductionsEditor
        :gross="preview.paidCents"
        :deductions="preview.expectedDeductions"
        :editable="canEditDeductions"
        :show-errors="showErrors"
        :disabled="disabled"
        :server-error="serverError"
        @change="emit('change', $event)"
      />
    </template>
  </section>
</template>
