<script setup lang="ts">
/**
 * VENTAS-11 / D8: «Cancelar venta» asks WHY (the five staff reasons of handoff 06 §3; the
 * system-only HOLD_EXPIRED is never offered) and says that the paid money becomes a pending
 * refund, settled later in «Reembolsos». No reason is preselected: the cashier must choose one.
 */
import { computed, ref, watch } from 'vue'
import { SALE_CANCELLATION_REASON } from '../constants/sale.constants'
import type { SaleCancellationReason } from '../interfaces/sale.types'
import { saleCancelReasonLabel } from '../utils/saleCancellation.utils'
import { formatCentsMXN } from '../utils/currency.utils'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** What the customer paid; it stays as a pending refund after the cancellation. */
    paidCents?: number
    loading?: boolean
    ui?: Record<string, unknown>
  }>(),
  { paidCents: 0, loading: false, ui: undefined },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: [reason: SaleCancellationReason]
}>()

const REASONS = Object.values(SALE_CANCELLATION_REASON) as SaleCancellationReason[]
const reason = ref<SaleCancellationReason | null>(null)

watch(
  () => props.open,
  (open) => {
    if (open) reason.value = null
  },
)

const refundNote = computed(() =>
  props.paidCents > 0
    ? `Lo pagado (${formatCentsMXN(props.paidCents)}) queda como reembolso pendiente en «Reembolsos».`
    : null,
)

function confirm() {
  if (reason.value === null || props.loading) return
  emit('confirm', reason.value)
}
</script>

<template>
  <UModal
    :open="open"
    title="Cancelar venta"
    :dismissible="!loading"
    :close="loading ? false : { class: 'size-11 justify-center' }"
    :ui="ui"
    @update:open="emit('update:open', $event)"
  >
    <template #description>
      <span class="sr-only">Elige el motivo de la cancelación.</span>
    </template>

    <template #body>
      <div class="space-y-4" data-testid="sale-cancel-dialog">
        <div class="space-y-1 text-sm text-muted">
          <p>
            Se cancela la venta completa: el stock de los productos y el cupo de las promociones se
            restauran. No se puede deshacer.
          </p>
          <p v-if="refundNote" data-testid="sale-cancel-refund-note" class="font-medium text-highlighted">
            {{ refundNote }}
          </p>
        </div>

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
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          label="Volver"
          color="neutral"
          variant="outline"
          :disabled="loading"
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          @click="emit('update:open', false)"
        />
        <UButton
          data-testid="sale-cancel-confirm"
          label="Cancelar venta"
          color="error"
          :loading="loading"
          :disabled="reason === null"
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>
