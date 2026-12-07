<script setup lang="ts">
/**
 * DriverCashCustodyPanel — who holds route cash and how much (handoff 63 §3.6, owner L3:
 * «el gerente lo ve»; ODD owner-decisions-permissions T4).
 *
 * Rendered only with read:DriverCashCustody — gated by the permission, never by the role.
 * Largest amount first (server order). A flagged collection (its sale was cancelled or refunded)
 * is counted so the manager reviews it; the custody never drops on its own.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { DELIVERY_ROUTE_COPY } from '../copy'
import { useDriverCashCustody } from '../composables/useDriverCash'

const copy = DELIVERY_ROUTE_COPY.driverCash.custody
const custody = useDriverCashCustody()

function flaggedLabel(count: number): string {
  return count === 1 ? copy.flaggedOne : copy.flagged.replace('{count}', String(count))
}
</script>

<template>
  <section
    v-if="custody.allowed.value"
    class="driver-cash-custody"
    data-testid="driver-cash-custody"
    aria-labelledby="driver-cash-custody-title"
  >
    <header class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="driver-cash-custody-title" class="driver-cash-custody-title">{{ copy.title }}</h2>
      <span
        v-if="custody.data.value"
        class="hf-figure text-sm text-muted"
        data-testid="driver-cash-custody-total"
      >{{ copy.total.replace('{amount}', formatCentsMXN(custody.data.value.totalPendingCents)) }}</span>
    </header>

    <div v-if="custody.isError.value" class="flex flex-wrap items-center gap-2" role="alert">
      <p class="text-sm text-(--hf-danger)">{{ copy.loadError }}</p>
      <UButton
        color="neutral"
        variant="outline"
        size="sm"
        :label="copy.retry"
        data-testid="driver-cash-custody-retry"
        @click="custody.refetch()"
      />
    </div>
    <p v-else-if="custody.isLoading.value" class="text-sm text-muted" aria-busy="true">Cargando…</p>
    <template v-else-if="custody.data.value">
      <p
        v-if="custody.data.value.items.length === 0"
        class="text-sm text-muted"
        data-testid="driver-cash-custody-empty"
      >{{ copy.empty }}</p>
      <ul v-else class="flex flex-col divide-y divide-(--hf-border)">
        <li
          v-for="item in custody.data.value.items"
          :key="item.driver.id"
          class="flex flex-wrap items-start justify-between gap-2 py-2"
          data-testid="driver-cash-custody-row"
        >
          <div class="flex min-w-0 flex-col">
            <span class="font-semibold text-highlighted" data-testid="driver-cash-custody-name">{{ item.driver.name }}</span>
            <span v-if="item.since" class="text-xs text-muted">Desde {{ formatShortDateTime(item.since) }}</span>
            <span v-if="item.inPendingHandoverCents > 0" class="text-xs text-muted">
              {{ copy.waitingCashier.replace('{amount}', formatCentsMXN(item.inPendingHandoverCents)) }}
            </span>
            <span v-if="item.flaggedEntries > 0" class="text-xs text-(--hf-warning)">{{ flaggedLabel(item.flaggedEntries) }}</span>
          </div>
          <span class="hf-figure font-semibold text-highlighted">{{ formatCentsMXN(item.pendingCents) }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.driver-cash-custody { display: flex; flex-direction: column; gap: 8px; padding: 16px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); }
.driver-cash-custody-title { color: var(--hf-heading); font-size: 16px; font-weight: 600; }
</style>
