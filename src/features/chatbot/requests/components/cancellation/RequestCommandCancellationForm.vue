<script setup lang="ts">
/**
 * RequestCommandCancellationForm — resolve a CANCELLATION approval (handoff 74 §4.2, L2).
 *
 * «Aprobar cancelación» shows the refund with the expected deductions preloaded (editable only with
 * `update:RefundDeduction`, a reason per changed, added or removed item) and an optional internal note.
 * «Rechazar» asks for the internal reason and the message the bot sends to the customer. A sale that
 * can no longer be cancelled only offers to reject. Without `approve:SaleCancellation` nothing can be
 * sent. Validation runs here; the host builds the body.
 */
import { computed, reactive, ref } from 'vue'
import type { CancellationDecision } from '../../interfaces/chatbot-request.types'
import {
  CANCELLATION_CUSTOMER_REASON_MAX,
  CANCELLATION_NOTE_MAX,
  cancelBlockedText,
  emptyCancellationDraft,
  expectedDeductionsOf,
  refundDestinationLabel,
  refundGrossOf,
  validateCancellation,
  type CancellationDraft,
} from '../../utils/cancellation'
import RequestCommandField from '../RequestCommandField.vue'
import RequestCommandFooter from '../RequestCommandFooter.vue'
import RequestCommandRadioGroup, { type RadioItem } from '../RequestCommandRadioGroup.vue'
import DeductionsEditor from '@/core/shared/components/refunds/DeductionsEditor.vue'
import type { DeductionsEditResult } from '@/core/shared/refunds/deductions'

const props = defineProps<{
  decision: CancellationDecision | null
  /** The request is `NEW`: resolving also takes it. */
  claimsOnResolve?: boolean
  /** `approve:SaleCancellation` + `update:ChatbotRequest`. */
  canResolve: boolean
  /** `update:RefundDeduction`. */
  canEditDeductions: boolean
  pending?: boolean
  serverErrors?: Record<string, string>
}>()
const emit = defineEmits<{ submit: [draft: CancellationDraft]; back: [] }>()

const cancellable = computed(() => props.decision?.cancellable !== false)
const draft = reactive<CancellationDraft>(emptyCancellationDraft(cancellable.value ? 'APPROVE' : 'REJECT'))
const submitted = ref(false)
const context = computed(() => ({ canEditDeductions: props.canEditDeductions }))

const errors = computed(() => ({
  ...props.serverErrors,
  ...(submitted.value ? validateCancellation(draft, context.value) : {}),
}))
/** A server rejection of the list (400/422) under the editor; the local «Revisa…» is shown per field. */
const deductionsServerError = computed(() => props.serverErrors?.deductions)

const choices = computed<RadioItem[]>(() => [
  ...(cancellable.value
    ? [
        {
          value: 'APPROVE',
          label: 'Aprobar cancelación',
          hint: 'Se cancela la venta y el bot le avisa al cliente con su reembolso.',
        },
      ]
    : []),
  { value: 'REJECT', label: 'Rechazar', hint: 'El pedido sigue activo; el bot le manda tu mensaje al cliente.' },
])

const gross = computed(() => refundGrossOf(props.decision))
const expected = computed(() => expectedDeductionsOf(props.decision))
const destination = computed(() => refundDestinationLabel(props.decision?.refundPreview?.destination))
/**
 * Doc 74 «Diferencias (T3)» #16: approving without a destination the customer gave, with money left
 * to return (the editor's live net), creates a refund with no destination.
 */
const noDestinationNote = computed(() => {
  if (props.decision?.refundPreview?.destination) return false
  const net = draft.deductions?.netCents ?? props.decision?.refundPreview?.expectedNetCents ?? gross.value
  return net > 0
})
const submitLabel = computed(() => (draft.option === 'REJECT' ? 'Rechazar cancelación' : 'Aprobar cancelación'))

function onDeductions(result: DeductionsEditResult): void {
  draft.deductions = result
}

function submit(): void {
  submitted.value = true
  if (!props.canResolve) return
  if (Object.keys(validateCancellation(draft, context.value)).length > 0) return
  emit('submit', { ...draft })
}
</script>

<template>
  <form class="rc-form" data-testid="cancellation-form" novalidate @submit.prevent="submit">
    <p v-if="!canResolve" class="rc-hint rc-hint--warn" role="note" data-testid="cancellation-forbidden">
      <UIcon name="i-lucide-lock" aria-hidden="true" />
      <span class="rc-hint__text">
        No tienes permiso para aprobar o rechazar cancelaciones. Pide a un administrador el permiso «Aprobar cancelaciones por WhatsApp».
      </span>
    </p>

    <template v-else>
      <p v-if="claimsOnResolve" class="rc-lead" data-testid="resolve-claims">Al resolver también la tomas.</p>

      <p v-if="!cancellable" class="rc-hint rc-hint--warn" role="note" data-testid="cancellation-blocked">
        <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
        <span class="rc-hint__text">{{ cancelBlockedText(decision?.cancelBlockReason) }}</span>
      </p>

      <p class="rc-label" data-testid="resolve-question">¿Qué decides?</p>
      <RequestCommandRadioGroup
        :model-value="draft.option"
        :items="choices"
        label="Decisión"
        :disabled="pending"
        @update:model-value="draft.option = $event as CancellationDraft['option']"
      />

      <template v-if="draft.option === 'APPROVE'">
        <p class="rc-lead" data-testid="cancellation-destination-line">Destino del reembolso: {{ destination }}</p>
        <p v-if="noDestinationNote" class="rc-help" role="note" data-testid="cancellation-no-destination">
          El cliente no dio destino; el reembolso quedará para pagar en mostrador o cambiarle el destino después.
        </p>
        <p v-if="!canEditDeductions" class="rc-help" data-testid="deductions-readonly-hint">
          Se aplican las deducciones esperadas. Para cambiarlas necesitas el permiso «Cambiar las deducciones de un reembolso».
        </p>
        <DeductionsEditor
          :gross="gross"
          :deductions="expected"
          :editable="canEditDeductions"
          :show-errors="submitted"
          :disabled="pending"
          :server-error="deductionsServerError"
          @change="onDeductions"
        />
        <RequestCommandField
          v-model="draft.note"
          label="Nota interna"
          multiline
          optional
          :maxlength="CANCELLATION_NOTE_MAX"
          help="Solo la ve el personal."
          :error="errors.reason"
          :disabled="pending"
          test-id="cancellation-note"
        />
      </template>

      <template v-else>
        <RequestCommandField
          v-model="draft.reason"
          label="Motivo interno"
          multiline
          :maxlength="CANCELLATION_NOTE_MAX"
          help="Solo lo ve el personal."
          :error="errors.reason"
          :disabled="pending"
          test-id="cancellation-reason"
        />
        <RequestCommandField
          v-model="draft.customerReason"
          label="Mensaje para el cliente"
          multiline
          :maxlength="CANCELLATION_CUSTOMER_REASON_MAX"
          help="Obligatorio: el bot se lo envía tal cual."
          :error="errors.customerReason"
          :disabled="pending"
          test-id="cancellation-customer-reason"
        />
      </template>
    </template>

    <RequestCommandFooter
      :label="submitLabel"
      :danger="canResolve && draft.option === 'REJECT'"
      :pending="pending"
      :disabled="!canResolve"
      @back="emit('back')"
    />
  </form>
</template>
