<script setup lang="ts">
import { computed } from 'vue'
import type { ConfirmedSaleRow } from '@/features/POS/sales/interfaces/sale.types'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import {
  formatDashboardDueDate,
  isDashboardDueDateOverdue,
  MEXICO_CITY_TIME_ZONE,
} from '../utils/dashboardOperational.utils'

const props = defineProps<{
  sale: ConfirmedSaleRow
  kind: 'recent' | 'debt'
}>()

const customerName = computed(() => props.sale.customer?.name ?? 'Público en General')
const folio = computed(() => (props.sale.folio ? `Folio ${props.sale.folio}` : 'Sin folio'))
const confirmedAt = computed(() =>
  props.sale.confirmedAt
    ? formatShortDateTime(props.sale.confirmedAt, { timeZone: MEXICO_CITY_TIME_ZONE })
    : 'Fecha no disponible',
)
const isOverdue = computed(() => !!props.sale.dueDate && isDashboardDueDateOverdue(props.sale.dueDate))
const dueDate = computed(() => {
  if (!props.sale.dueDate) return 'Sin fecha de vencimiento'
  const label = formatDashboardDueDate(props.sale.dueDate)
  return isOverdue.value ? `Venció ${label}` : `Vence ${label}`
})
const isDebt = computed(() => props.kind === 'debt')
const badge = computed(() => {
  if (!isDebt.value) return { label: 'Venta confirmada', tone: 'success' as const }
  return isOverdue.value
    ? { label: 'Deuda vencida', tone: 'danger' as const }
    : { label: 'Deuda pendiente', tone: 'warning' as const }
})
const amount = computed(() =>
  formatCentsMXN(isDebt.value ? props.sale.debtCents : props.sale.totalCents),
)
</script>

<template>
  <li class="dashboard-operation-row" data-testid="dashboard-sale-row">
    <div class="dashboard-row-main">
      <div class="dashboard-row-description">
        <!-- AUTH-RRHH-24: the row opens its sale (the panel needs read:Sale, like the detail). -->
        <RouterLink
          :to="{ name: 'pos-sale-detail', params: { id: sale.id } }"
          class="dashboard-row-link"
          data-testid="dashboard-sale-row-link"
        >
          <strong>{{ customerName }}</strong>
        </RouterLink>
        <span>{{ folio }}</span>
        <p v-if="isDebt" class="dashboard-row-date">{{ dueDate }}</p>
        <p v-else class="dashboard-row-date">
          <time v-if="sale.confirmedAt" :datetime="sale.confirmedAt">{{ confirmedAt }}</time>
          <span v-else>{{ confirmedAt }}</span>
        </p>
      </div>

      <div data-testid="dashboard-sale-row-amount" class="dashboard-row-amount">
        <StatusBadge :label="badge.label" :tone="badge.tone" />
        <strong>{{ amount }}</strong>
      </div>
    </div>
  </li>
</template>
