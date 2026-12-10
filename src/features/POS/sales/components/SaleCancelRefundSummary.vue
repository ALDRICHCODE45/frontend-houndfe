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

const props = defineProps<{ refund: SaleCancellationRefund }>()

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
</script>

<template>
  <section class="space-y-3" data-testid="sale-cancel-summary" aria-label="Reembolso de la venta cancelada">
    <p class="text-sm text-muted">La venta se canceló. Este es el reembolso:</p>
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
        {{ formatCentsMXN(refund.netCents) }}
      </dd>
      <dt class="text-muted">Destino</dt>
      <dd class="text-right" data-testid="sale-cancel-summary-destination">{{ destination }}</dd>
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
