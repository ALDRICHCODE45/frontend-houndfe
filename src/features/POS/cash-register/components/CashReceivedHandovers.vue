<script setup lang="ts">
/**
 * «Recibidas» in Recepciones de caja (handoff 53, CAJA-14): the handovers the
 * logged-in user already received (`GET /cash-handovers/received`), newest
 * first, paginated, filtered by kind and local dates (sent as an ISO range with
 * an explicit offset, `to` exclusive). Recipient-scoped by the JWT: no
 * receiver filter exists. Without `read:CashHandover` nothing renders and
 * nothing is read. Names only — a missing name is «Sin nombre», never an id.
 */
import { computed, ref, useId, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { CashHandoverKind, CashReceivedHandoverListParams } from '../interfaces/cash.types'
import { cashErrorInfo } from '../composables/cashErrorCopy'
import { useCashReceivedHandovers } from '../composables/useCashReceivedHandovers'
import {
  closingDateRange,
  closingDifferenceLabel,
  fromCalendarDate,
  toCalendarDate,
} from '../closing/closingView'

const props = withDefaults(defineProps<{ pageSize?: number }>(), { pageSize: 10 })

const uid = useId()
const ids = { kind: `cr-kind-${uid}`, from: `cr-from-${uid}`, to: `cr-to-${uid}` }

const KIND_LABELS: Record<CashHandoverKind, string> = {
  WITHDRAWAL: 'Retiro a resguardo',
  FLOAT: 'Fondo para el siguiente turno',
}

const page = ref(1)
const kind = ref<CashHandoverKind | ''>('')
const fromDate = ref('')
const toDate = ref('')

/** Reka selects cannot hold an empty value: «all» is a sentinel, never sent. */
const ALL = 'all'
const kindItems = [
  { label: 'Todas', value: ALL },
  { label: KIND_LABELS.WITHDRAWAL, value: 'WITHDRAWAL' },
  { label: KIND_LABELS.FLOAT, value: 'FLOAT' },
]
const kindModel = computed({
  get: () => kind.value || ALL,
  set: (value: string) => {
    kind.value = value === 'WITHDRAWAL' || value === 'FLOAT' ? value : ''
  },
})

const hasFilters = computed(() => Boolean(kind.value || fromDate.value || toDate.value))

// Any filter change goes back to the first page.
watch([kind, fromDate, toDate], () => {
  page.value = 1
})

const params = computed<CashReceivedHandoverListParams>(() => {
  const query: CashReceivedHandoverListParams = { page: page.value, limit: props.pageSize }
  if (kind.value) query.kind = kind.value
  return { ...query, ...closingDateRange(fromDate.value, toDate.value) }
})

const received = useCashReceivedHandovers(params)

const totalPages = computed(() => Math.max(1, Math.ceil(received.total.value / props.pageSize)))
const errorMessage = computed(() =>
  received.isError.value
    ? cashErrorInfo(received.error.value, 'No pudimos cargar las recepciones.').message
    : '',
)

const rows = computed(() =>
  received.items.value.map((item) => ({
    id: item.id,
    kind: KIND_LABELS[item.kind] ?? item.kind,
    sender: item.senderDisplayName?.trim() || 'Sin nombre',
    register: item.sourceRegisterName?.trim() || '—',
    declared: formatCentsMXN(item.declaredCents),
    received: formatCentsMXN(item.receivedCents),
    difference: item.differenceCents,
    differenceText: closingDifferenceLabel(item.differenceCents),
    receivedAt: item.receivedAt,
    receivedLabel: formatShortDateTime(item.receivedAt),
    notes: item.notes?.trim() || '',
    receiptNotes: item.receiptNotes?.trim() || '',
  })),
)

function goTo(next: number) {
  page.value = Math.min(Math.max(1, next), totalPages.value)
}
</script>

<template>
  <section
    v-if="received.allowed.value"
    class="cr"
    data-testid="cash-received"
    aria-labelledby="cash-received-title"
  >
    <h2 id="cash-received-title" class="cash-list-title">Recibidas</h2>

    <div class="cr-filters" role="group" aria-label="Filtrar recepciones">
      <div class="cr-field">
        <label :id="`${ids.kind}-label`" :for="ids.kind" class="cr-label">Tipo</label>
        <USelect
          :id="ids.kind"
          v-model="kindModel"
          :items="kindItems"
          :aria-labelledby="`${ids.kind}-label`"
          class="w-full"
          :ui="{ base: 'min-h-11' }"
          data-testid="cash-received-kind"
        />
      </div>
      <div class="cr-field">
        <label :id="`${ids.from}-label`" :for="ids.from" class="cr-label">Desde</label>
        <UInputDate
          :id="ids.from"
          :model-value="toCalendarDate(fromDate)"
          :max-value="toCalendarDate(toDate)"
          :aria-labelledby="`${ids.from}-label`"
          class="w-full"
          :ui="{ base: 'min-h-11' }"
          data-testid="cash-received-from"
          @update:model-value="fromDate = fromCalendarDate($event)"
        />
      </div>
      <div class="cr-field">
        <label :id="`${ids.to}-label`" :for="ids.to" class="cr-label">Hasta</label>
        <UInputDate
          :id="ids.to"
          :model-value="toCalendarDate(toDate)"
          :min-value="toCalendarDate(fromDate)"
          :aria-labelledby="`${ids.to}-label`"
          class="w-full"
          :ui="{ base: 'min-h-11' }"
          data-testid="cash-received-to"
          @update:model-value="toDate = fromCalendarDate($event)"
        />
      </div>
    </div>

    <div
      v-if="received.isLoading.value && !rows.length"
      class="cr-skeleton"
      aria-busy="true"
      aria-label="Cargando recepciones"
      data-testid="cash-received-loading"
    >
      <span v-for="n in 3" :key="n" class="cr-skel" />
    </div>

    <EmptyState
      v-else-if="received.isError.value"
      kind="error"
      title="No se pudieron cargar las recepciones"
      :description="errorMessage"
      action-label="Volver a cargar"
      @action="received.refetch()"
    />

    <EmptyState
      v-else-if="!rows.length && hasFilters"
      kind="no-match"
      title="Ninguna recepción coincide"
      description="Cambia el tipo o las fechas."
    />

    <EmptyState
      v-else-if="!rows.length"
      title="Todavía no has recibido efectivo"
      description="Cada entrega que recibas aparecerá aquí, de la más reciente a la más antigua."
    />

    <template v-else>
      <ul class="cr-list" aria-label="Recepciones, de la más reciente a la más antigua">
        <li v-for="row in rows" :key="row.id" class="cr-item" data-testid="cash-received-row">
          <div class="cr-item__head">
            <span class="hf-row-primary">{{ row.kind }}</span>
            <time class="cr-meta" :datetime="row.receivedAt">{{ row.receivedLabel }}</time>
          </div>
          <p class="cr-meta">De {{ row.sender }} · {{ row.register }}</p>
          <dl class="cr-figures">
            <div>
              <dt>Declarado</dt>
              <dd class="hf-figure">{{ row.declared }}</dd>
            </div>
            <div>
              <dt>Recibido</dt>
              <dd class="hf-figure">{{ row.received }}</dd>
            </div>
            <div>
              <dt>Diferencia</dt>
              <dd class="hf-figure" :class="{ 'cr-diff--off': row.difference }">
                {{ row.differenceText }}
              </dd>
            </div>
          </dl>
          <p v-if="row.notes" class="cr-note"><span class="cr-meta">Nota de quien entregó:</span> {{ row.notes }}</p>
          <p v-if="row.receiptNotes" class="cr-note">
            <span class="cr-meta">Tu nota:</span> {{ row.receiptNotes }}
          </p>
        </li>
      </ul>

      <nav class="cr-pager" aria-label="Páginas de recepciones">
        <UButton
          color="neutral"
          variant="outline"
          class="min-h-11"
          icon="i-lucide-chevron-left"
          :disabled="page <= 1"
          data-testid="cash-received-prev"
          @click="goTo(page - 1)"
        >
          Anterior
        </UButton>
        <span class="cr-meta" aria-live="polite" data-testid="cash-received-page">
          Página {{ page }} de {{ totalPages }} · {{ received.total.value }}
          {{ received.total.value === 1 ? 'recepción' : 'recepciones' }}
        </span>
        <UButton
          color="neutral"
          variant="outline"
          class="min-h-11"
          trailing-icon="i-lucide-chevron-right"
          :disabled="page >= totalPages"
          data-testid="cash-received-next"
          @click="goTo(page + 1)"
        >
          Siguiente
        </UButton>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.cr {
  container-type: inline-size;
  display: grid;
  gap: 16px;
  color: var(--hf-ink);
  font-size: 14px;
}
.cr-meta {
  color: var(--hf-muted);
  font-size: 13px;
}
.cr-filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.cr-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.cr-label {
  font-size: 13px;
  font-weight: 500;
}
.cr-list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cr-item {
  display: grid;
  gap: 6px;
  padding: 12px 16px;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface);
}
.cr-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.cr-figures {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
}
.cr-figures dt {
  color: var(--hf-muted);
  font-size: 13px;
}
.cr-figures dd {
  margin: 0;
  font-weight: 500;
}
.cr-diff--off {
  color: var(--hf-warning);
  font-weight: 600;
}
.cr-note {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.cr-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cr-skeleton {
  display: grid;
  gap: 8px;
}
.cr-skel {
  display: block;
  height: 72px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--hf-ink) 16%, var(--hf-surface));
}
@container (max-width: 560px) {
  .cr-filters,
  .cr-figures {
    grid-template-columns: 1fr;
  }
  .cr-pager > :not(span) {
    flex: 1 1 40%;
    justify-content: center;
  }
  .cr-pager > span {
    order: -1;
    flex: 1 1 100%;
    text-align: center;
  }
}
</style>
