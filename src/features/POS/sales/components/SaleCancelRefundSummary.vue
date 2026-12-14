<script setup lang="ts">
/**
 * SaleCancelRefundSummary — what the cancel created (handoff 74 §3 `refund`; T5): the net to return,
 * the deductions applied, where the money goes, and a link to the refund in «Reembolsos». Each
 * deduction says where it came from (doc 74 «Diferencias (T2)» #4): the branch policy (`byUser: null`)
 * reads as automatic; a changed one, who, why and when. A T1 refund has none (`deductions: []`).
 */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { appliedDeductionLine, appliedDeductionReason, deductionLabel, minusMoney } from '@/core/shared/refunds/deductions'
import type { SaleCancellationRefund } from '../interfaces/sale.types'
import { cancelRefundDestinationText, refundDetailLink } from '../utils/saleCancelRefund.utils'
import { storeCreditCreditedText } from '@/core/shared/payments/storeCredit'

const props = defineProps<{
  refund: SaleCancellationRefund
  customerName?: string | null
  /**
   * linked-customers T3b (handoff 76 §9.7): say that each store-credit part went back to its branch.
   * L15-L4: only when another branch's credit was used and the sources are known.
   */
  storeCreditSources?: boolean
}>()

const deducted = computed(() => props.refund.deductions.reduce((sum, item) => sum + item.amountCents, 0))
const lines = computed(() =>
  props.refund.deductions.map((item, index) => ({
    key: `${item.kind}-${index}`,
    label: deductionLabel(item),
    amount: minusMoney(item.amountCents),
    reason: appliedDeductionReason(item),
    origin: appliedDeductionLine(item, formatShortDateTime),
  })),
)
const destination = computed(() => cancelRefundDestinationText(props.refund.destination))
const settledNow = computed(() => props.refund.destination?.type === 'STORE_CREDIT')
// Doc 74 «Diferencias (T4)» 6: STORE_CREDIT is credited at once; say how much and to whom.
const creditedText = computed(() =>
  settledNow.value && props.refund.netCents > 0 ? storeCreditCreditedText(props.refund.netCents, props.customerName) : null,
)
// Doc 74 «Diferencias (T4)» 6 / handoff 76 §9.7: what was paid with store credit went back at once
// (`remainingCents` below `netCents` without a STORE_CREDIT destination); only the rest is pending.
const returnedNowCents = computed(() =>
  settledNow.value ? 0 : Math.max(0, props.refund.netCents - Math.max(0, props.refund.remainingCents)),
)
const returnedText = computed(() => {
  if (returnedNowCents.value <= 0) return null
  // L15-L4: «a su sucursal» only when the parent knows another branch's credit was used (sources known);
  // a source customer deleted since keeps that part here, in this customer's balance (§9.7).
  const who = props.customerName ? props.customerName : 'este cliente'
  const where = props.storeCreditSources
    ? `, cada parte a su sucursal; si el cliente ya no existe allá, al saldo a favor de ${who} aquí`
    : ''
  return `Volvieron ${formatCentsMXN(returnedNowCents.value)} al saldo a favor${where}.`
})
const pendingCents = computed(() => (returnedNowCents.value > 0 ? Math.max(0, props.refund.remainingCents) : props.refund.netCents))
const showDestination = computed(() => settledNow.value || returnedNowCents.value === 0 || pendingCents.value > 0)
</script>

<template>
  <section class="space-y-3" data-testid="sale-cancel-summary" aria-label="Reembolso de la venta cancelada">
    <p class="text-sm text-muted">La venta se canceló. Este es el reembolso:</p>
    <p
      v-if="creditedText"
      role="status"
      class="flex items-center gap-2 text-sm font-semibold text-(--hf-success)"
      data-testid="sale-cancel-summary-credited"
    >
      <UIcon name="i-lucide-circle-check" class="size-4 shrink-0" aria-hidden="true" /><span>{{ creditedText }}</span>
    </p>
    <p
      v-if="returnedText"
      role="status"
      class="flex items-center gap-2 text-sm font-semibold text-(--hf-success)"
      data-testid="sale-cancel-summary-store-credit-returned"
    >
      <UIcon name="i-lucide-circle-check" class="size-4 shrink-0" aria-hidden="true" /><span>{{ returnedText }}</span>
    </p>
    <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
      <dt class="text-muted">Pagado</dt>
      <dd class="text-right hf-figure">{{ formatCentsMXN(refund.grossCents) }}</dd>
      <div v-for="line in lines" :key="line.key" class="contents" data-testid="sale-cancel-summary-deduction">
        <dt class="text-muted">
          {{ line.label }}
          <span class="block text-xs">{{ line.reason ? `${line.reason} · ${line.origin}` : line.origin }}</span>
        </dt>
        <dd class="text-right hf-figure">{{ line.amount }}</dd>
      </div>
      <template v-if="lines.length > 1">
        <dt class="text-muted">Deducciones</dt>
        <dd class="text-right hf-figure">{{ minusMoney(deducted) }}</dd>
      </template>
      <dt class="font-semibold text-highlighted">{{ settledNow ? 'Reembolso' : 'Por devolver' }}</dt>
      <dd class="text-right font-semibold text-highlighted hf-figure" data-testid="sale-cancel-summary-net">
        {{ formatCentsMXN(settledNow ? refund.netCents : pendingCents) }}
      </dd>
      <template v-if="showDestination">
        <dt class="text-muted">Destino</dt>
        <dd class="text-right" data-testid="sale-cancel-summary-destination">{{ destination }}</dd>
      </template>
    </dl>
    <RouterLink
      :to="refundDetailLink(refund.refundId)"
      class="inline-flex min-h-11 items-center text-sm font-semibold text-(--hf-action) underline-offset-2 hover:underline"
      data-testid="sale-cancel-refund-link"
    >
      Ver el reembolso en «Reembolsos»
    </RouterLink>
  </section>
</template>
