<script setup lang="ts">
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import { computed } from 'vue'
import { formatSaleDate } from '../utils/saleDate.utils'
import {
  SALE_HOLD_EXPIRED_EXPLANATION,
  isSaleHoldExpiredCancel,
  saleCancelReasonLabel,
  saleCanceledByLabel,
  saleCanceledViaLabel,
} from '../utils/saleCancellation.utils'
import { saleHoldExpiredLine } from '../utils/saleHold.utils'
import type { SaleDetail } from '../interfaces/sale.types'

// T20: the calm summary of a cancelled sale (handoff 06, «Cancelled sale detail»). BE handoff 24
// §4: HOLD_EXPIRED was cancelled by the system, shown as «Sistema» (or the person who made it
// expire); hold-expire-now S3 explains it in a sentence.
const props = defineProps<{ sale: SaleDetail }>()
const canceledBy = computed(() => saleCanceledByLabel(props.sale))
// Handoff 74 §3: the channel; null before T1, so the card reads as it always did.
const canceledVia = computed(() => saleCanceledViaLabel(props.sale.canceledVia))
const holdExpired = computed(() => isSaleHoldExpiredCancel(props.sale))
// hold-expire-now L5: `hold.expiredAt` (= canceledAt) only when the expiry cancelled the sale.
const expiredLine = computed(() => saleHoldExpiredLine(props.sale.hold))
</script>

<template>
  <HfSectionCard title="Cancelación" data-testid="sale-detail-cancellation">
    <dl class="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <div v-if="sale.canceledAt">
        <dt class="sale-detail-fact-label">Fecha</dt>
        <dd class="sale-detail-fact-value hf-figure">{{ formatSaleDate(sale.canceledAt) }}</dd>
      </div>
      <div v-if="sale.cancelReason">
        <dt class="sale-detail-fact-label">Motivo</dt>
        <dd class="sale-detail-fact-value">{{ saleCancelReasonLabel(sale.cancelReason) }}</dd>
      </div>
      <div v-if="canceledVia" data-testid="sale-detail-canceled-via">
        <dt class="sale-detail-fact-label">Canal</dt>
        <dd class="sale-detail-fact-value">{{ canceledVia }}</dd>
      </div>
      <!-- D8 (handoff 58): the note written when cancelling. -->
      <div v-if="sale.cancelNote" class="sm:col-span-2" data-testid="sale-detail-cancel-note">
        <dt class="sale-detail-fact-label">Nota</dt>
        <dd class="sale-detail-fact-value whitespace-pre-line break-words">{{ sale.cancelNote }}</dd>
      </div>
    </dl>
    <p v-if="holdExpired" class="sale-detail-cancel-explanation" data-testid="sale-detail-cancel-explanation">
      {{ SALE_HOLD_EXPIRED_EXPLANATION }}
    </p>
    <p v-if="expiredLine" class="sale-detail-cancel-expired-at hf-figure" data-testid="sale-detail-hold-expired-at">{{ expiredLine }}</p>
    <p v-if="canceledBy" class="sale-detail-cancel-by">Cancelada por {{ canceledBy }}</p>
  </HfSectionCard>
</template>
