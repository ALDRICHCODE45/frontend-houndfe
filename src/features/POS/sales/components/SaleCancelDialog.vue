<script setup lang="ts">
/**
 * VENTAS-11 / D8: «Cancelar venta» asks WHY (the five staff reasons of handoff 06 §3; the
 * system-only HOLD_EXPIRED is never offered) and says that the paid money becomes a pending
 * refund, settled later in «Reembolsos». No reason is preselected: the cashier must choose one.
 * D8 (handoff 58): an optional free-text note for every reason (≤ 500, trimmed; blank = no note).
 *
 * Handoff 74 §3, §3.2 (S4, T5): a sale with payments previews the refund when the dialog opens
 * (`GET /sales/:id/cancel-preview`): paid, expected deductions and net. With
 * `update:RefundDeduction` the deductions can be edited (a reason per changed, added or removed
 * item); a not-cancellable sale says why and cannot be confirmed; the cashier picks where the money
 * goes (segmented: counter, transfer, store credit). `confirm` then carries a third argument with the
 * refund choices (`{}` = expected deductions, paid at the counter). A sale without payments, or a
 * preview that fails (an older backend answers 404), keeps the dialog of today and its 2-argument
 * `confirm`. After success the parent passes `result` and the dialog shows the refund.
 */
import { computed, ref, watch } from 'vue'
import { SALE_CANCELLATION_REASON } from '../constants/sale.constants'
import type { SaleCancellationReason, SaleCancellationResponse, SaleCancelRefundChoice } from '../interfaces/sale.types'
import { saleCancelReasonLabel } from '../utils/saleCancellation.utils'
import { formatCentsMXN } from '../utils/currency.utils'
import { toCancellationDeductions, type DeductionsEditResult } from '@/core/shared/refunds/deductions'
import { useSaleCancelPreview } from '../composables/useSaleCancelPreview'
import {
  emptyCancelDestination,
  toRefundDestinationInput,
  validateCancelDestination,
  type CancelDestinationDraft,
  type CancelRefundError,
} from '../utils/saleCancelRefund.utils'
import SaleCancelRefundSection from './SaleCancelRefundSection.vue'
import SaleCancelDestinationField from './SaleCancelDestinationField.vue'
import SaleCancelRefundSummary from './SaleCancelRefundSummary.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** What the customer paid; it stays as a pending refund after the cancellation. */
    paidCents?: number
    loading?: boolean
    ui?: Record<string, unknown>
    /** The sale to preview; without it (or without payments) there is no preview. */
    saleId?: string
    /** «Saldo a favor» needs a customer on the sale. */
    hasCustomer?: boolean
    /** Doc 74 «Diferencias (T4)» 6: named in «Se abonaron $X al saldo a favor de <cliente>». */
    customerName?: string | null
    /** `update:RefundDeduction`. */
    canEditDeductions?: boolean
    /** A refund error of the last attempt (§11), shown where it belongs. */
    refundError?: CancelRefundError | null
    /** The cancel response; with a `refund` the dialog shows it instead of the form. */
    result?: SaleCancellationResponse | null
    /**
     * linked-customers T3b (handoff 76 §9.7): each store-credit part goes back to the branch it came
     * from. L15-L4: on only when the sale used another branch's credit and the sources are known.
     */
    storeCreditReturnNote?: boolean
  }>(),
  {
    paidCents: 0,
    loading: false,
    ui: undefined,
    saleId: undefined,
    hasCustomer: false,
    canEditDeductions: false,
    refundError: null,
    result: null,
  },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: [reason: SaleCancellationReason, cancelNote: string | null, refund?: SaleCancelRefundChoice]
}>()

const CANCEL_NOTE_MAX = 500

const REASONS = Object.values(SALE_CANCELLATION_REASON) as SaleCancellationReason[]
const reason = ref<SaleCancellationReason | null>(null)
const note = ref('')
const destination = ref<CancelDestinationDraft>(emptyCancelDestination())
const deductions = ref<DeductionsEditResult | null>(null)
const tried = ref(false)

const previewState = useSaleCancelPreview()
const previewStatus = previewState.status
const preview = previewState.preview

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reason.value = null
    note.value = ''
    destination.value = emptyCancelDestination()
    deductions.value = null
    tried.value = false
    if (props.paidCents > 0 && props.saleId) void previewState.load(props.saleId)
    else previewState.reset()
  },
  { immediate: true },
)

/**
 * The preview answered with something paid: the refund block and the destination replace the note
 * of today. Doc 74 «Diferencias (T2)» #5: a cancelled sale answers `paidCents: 0` and no deductions;
 * nothing paid means nothing extra to show (a block reason still shows).
 */
const previewReady = computed(() => previewStatus.value === 'ready' && preview.value !== null)
const blocked = computed(() => previewReady.value && preview.value?.cancellable === false)
const refundMode = computed(() => previewReady.value && !blocked.value && (preview.value?.paidCents ?? 0) > 0)
const summaryRefund = computed(() => props.result?.refund ?? null)

const refundNote = computed(() =>
  props.paidCents > 0 && (previewStatus.value === 'idle' || previewStatus.value === 'unavailable')
    ? `Lo pagado (${formatCentsMXN(props.paidCents)}) queda como reembolso pendiente en «Reembolsos».`
    : null,
)

const confirmDisabled = computed(() => reason.value === null || previewStatus.value === 'loading' || blocked.value)
const deductionsServerError = computed(() =>
  props.refundError?.field === 'deductions' ? props.refundError.message : undefined,
)

function confirm() {
  if (reason.value === null || props.loading || confirmDisabled.value) return
  const trimmed = note.value.trim().slice(0, CANCEL_NOTE_MAX)
  const cancelNote = trimmed.length > 0 ? trimmed : null
  if (!refundMode.value) {
    emit('confirm', reason.value, cancelNote)
    return
  }
  tried.value = true
  const edited = props.canEditDeductions && deductions.value?.changed ? deductions.value : null
  if (edited && !edited.valid) return
  if (Object.keys(validateCancelDestination(destination.value, props.hasCustomer)).length > 0) return
  const choice: SaleCancelRefundChoice = edited ? { ...toCancellationDeductions(edited) } : {}
  const refundDestination = toRefundDestinationInput(destination.value)
  if (refundDestination) choice.refundDestination = refundDestination
  emit('confirm', reason.value, cancelNote, choice)
}
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    :title="summaryRefund ? 'Venta cancelada' : 'Cancelar venta'"
    :dismissible="!loading"
    :close="loading ? false : { class: 'size-11 justify-center' }"
    :ui="ui"
    @update:open="emit('update:open', $event)"
  >
    <template #description>
      <span class="sr-only">{{ summaryRefund ? 'El reembolso de la venta cancelada.' : 'Elige el motivo de la cancelación.' }}</span>
    </template>

    <template #body>
      <SaleCancelRefundSummary
        v-if="summaryRefund"
        :refund="summaryRefund"
        :customer-name="customerName"
        :store-credit-sources="storeCreditReturnNote"
      />

      <div v-else class="space-y-4" data-testid="sale-cancel-dialog">
        <div class="space-y-1 text-sm text-muted">
          <p>
            Se cancela la venta completa: el stock de los productos y el cupo de las promociones se
            restauran. No se puede deshacer.
          </p>
          <p v-if="refundNote" data-testid="sale-cancel-refund-note" class="font-medium text-highlighted">
            {{ refundNote }}
          </p>
          <p v-if="storeCreditReturnNote" data-testid="sale-cancel-store-credit-sources">
            Lo pagado con saldo a favor vuelve a su sucursal; si el cliente ya no existe allá, queda en el saldo a favor de este cliente aquí.
          </p>
          <p v-if="previewStatus === 'unavailable'" class="text-xs" data-testid="sale-cancel-preview-unavailable">
            No pudimos calcular las deducciones; el reembolso queda por lo pagado como siempre.
          </p>
        </div>

        <SaleCancelRefundSection
          v-if="previewStatus === 'loading' || refundMode || blocked"
          :status="previewStatus"
          :preview="preview"
          :can-edit-deductions="canEditDeductions"
          :show-errors="tried"
          :disabled="loading"
          :server-error="deductionsServerError"
          @change="deductions = $event"
        />

        <SaleCancelDestinationField
          v-if="refundMode"
          v-model="destination"
          :has-customer="hasCustomer"
          :show-errors="tried"
          :disabled="loading"
          :server-error="refundError"
        />

        <fieldset class="space-y-2">
          <legend class="mb-1 text-sm font-semibold text-highlighted">Motivo</legend>
          <label
            v-for="option in REASONS"
            :key="option"
            data-testid="sale-cancel-reason"
            class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-default px-3 py-2 text-sm has-[:checked]:border-(--hf-action)"
          >
            <input
              v-model="reason"
              type="radio"
              name="sale-cancel-reason"
              :value="option"
              :disabled="loading"
              class="size-4 accent-(--hf-action)"
            />
            <span>{{ saleCancelReasonLabel(option) }}</span>
          </label>
        </fieldset>

        <div class="space-y-1">
          <label for="sale-cancel-note" class="block text-sm font-semibold text-highlighted">Nota (opcional)</label>
          <textarea
            id="sale-cancel-note"
            v-model="note"
            data-testid="sale-cancel-note"
            rows="3"
            :maxlength="CANCEL_NOTE_MAX"
            :disabled="loading"
            placeholder="Por ejemplo: el cliente se llevó otro modelo"
            class="w-full rounded-lg border border-default bg-default px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--hf-action)"
          />
          <p class="text-right text-xs text-muted hf-figure">{{ note.length }}/{{ CANCEL_NOTE_MAX }}</p>
        </div>
      </div>
    </template>

    <template #footer>
      <div v-if="summaryRefund" class="flex w-full justify-end">
        <UButton
          data-testid="sale-cancel-summary-close"
          label="Cerrar"
          color="neutral"
          variant="outline"
          class="min-h-11 w-full justify-center sm:w-auto"
          @click="emit('update:open', false)"
        />
      </div>
      <div v-else class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          label="Volver"
          color="neutral"
          variant="outline"
          :disabled="loading"
          class="min-h-11 w-full justify-center sm:w-auto"
          @click="emit('update:open', false)"
        />
        <UButton
          data-testid="sale-cancel-confirm"
          label="Cancelar venta"
          color="error"
          :loading="loading"
          :disabled="confirmDisabled"
          class="min-h-11 w-full justify-center sm:w-auto"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>
