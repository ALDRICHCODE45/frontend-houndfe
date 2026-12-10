<script setup lang="ts">
/**
 * RefundActivity — the payments of a refund (oldest first, §5.1) and its history (newest first,
 * §5.3). The history never carries the full CLABE; its snapshots are summarized, never dumped.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type {
  PendingRefundMethod,
  RefundHistoryEntry,
  RefundSettlementEntry,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import { refundMethodLabel } from '../utils/refundLabels'
import { historyActionLabel } from '../utils/refundView'

const props = defineProps<{
  settlements: readonly RefundSettlementEntry[]
  history: readonly RefundHistoryEntry[]
  /** The backend sent a history (detail endpoint, T3); otherwise the section says it is not there yet. */
  hasHistory: boolean
}>()

const payments = computed(() =>
  props.settlements.map((item) => ({
    id: item.id,
    amount: formatCentsMXN(item.amountCents),
    method: refundMethodLabel(item.method),
    reference: item.reference,
    who: item.byUser?.name ?? 'Automático',
    when: formatShortDateTime(item.at),
  })),
)

function money(value: unknown): string | null {
  return typeof value === 'number' ? formatCentsMXN(value) : null
}

/** One short line from the entry's snapshots (`after` amounts, the net change). */
function summary(entry: RefundHistoryEntry): string | null {
  const after = entry.after ?? {}
  const before = entry.before ?? {}
  if (entry.action === 'SETTLEMENT' || entry.action === 'STORE_CREDITED') {
    const amount = money(after.amountCents)
    const method = typeof after.method === 'string' ? after.method : null
    return [amount, method ? (refundMethodLabel(method as PendingRefundMethod) ?? method) : null, after.reference]
      .filter((part): part is string => typeof part === 'string' && part.length > 0)
      .join(' · ') || null
  }
  if (entry.action === 'DEDUCTIONS_CHANGED') {
    const from = money(before.netCents)
    const to = money(after.netCents)
    return from && to ? `Neto ${from} → ${to}` : null
  }
  if (entry.action === 'CREATED') {
    const net = money(after.netCents)
    return net ? `Neto ${net}` : null
  }
  return null
}

const entries = computed(() =>
  props.history.map((entry, index) => ({
    key: `${entry.at}-${index}`,
    title: historyActionLabel(entry.action),
    who: entry.byUser?.name ?? 'Sistema',
    when: formatShortDateTime(entry.at),
    reason: entry.reason,
    summary: summary(entry),
  })),
)
</script>

<template>
  <section class="refund-detail__block" data-testid="refund-settlements" aria-labelledby="refund-payments-title">
    <h3 id="refund-payments-title" class="refund-settle__section">Pagos</h3>
    <p v-if="payments.length === 0" class="refund-detail__muted">Aún no se registra ningún pago.</p>
    <ul v-else class="refund-detail__list">
      <li v-for="item in payments" :key="item.id" class="refund-detail__item">
        <span class="refund-detail__item-main">
          <strong class="hf-figure">{{ item.amount }}</strong>
          <span>{{ item.method }}</span>
        </span>
        <span class="refund-detail__muted">
          <template v-if="item.reference">{{ item.reference }} · </template>{{ item.who }} · {{ item.when }}
        </span>
      </li>
    </ul>
  </section>

  <section class="refund-detail__block" data-testid="refund-history" aria-labelledby="refund-history-title">
    <h3 id="refund-history-title" class="refund-settle__section">Historial</h3>
    <p v-if="!hasHistory" class="refund-detail__muted">El historial estará disponible cuando el sistema lo registre.</p>
    <p v-else-if="entries.length === 0" class="refund-detail__muted">Sin movimientos.</p>
    <ol v-else class="refund-detail__list">
      <li v-for="entry in entries" :key="entry.key" class="refund-detail__item">
        <span class="refund-detail__item-main">
          <strong>{{ entry.title }}</strong>
          <span v-if="entry.summary" class="hf-figure">{{ entry.summary }}</span>
        </span>
        <span v-if="entry.reason">{{ entry.reason }}</span>
        <span class="refund-detail__muted">{{ entry.who }} · {{ entry.when }}</span>
      </li>
    </ol>
  </section>
</template>
