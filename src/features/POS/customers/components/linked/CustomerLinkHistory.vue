<script setup lang="ts">
/**
 * linked-customers T4 (S5; handoff 76 §7.1; system.md «History timeline», same as products):
 * «Historial de sucursales» of a customer — every copy, applied edit, link, unlink and «¿es el
 * mismo?» decision that touched it, newest first. One line per event with one verb, short details,
 * then who and when («por Ana López · 3 nov, 20:43», the full date as title). Read only; it never
 * shows values (the server stores key names only, never money).
 *
 * A side slideover (a full-height sheet on phones). Pages of 50 with «Cargar más»; a failed page
 * keeps what was loaded and turns the button into «Reintentar».
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { linkHistoryFullDate } from '@/features/POS/products/utils/linkHistory'
import { useCustomerLinkHistory } from '../../composables/useCustomerLinkHistory'
import { customerHistoryEventView, visibleHistoryEvents } from '../../utils/customerLinkHistory'

const props = defineProps<{ customerId: string; customerName: string }>()
const open = defineModel<boolean>('open', { required: true })

const authStore = useAuthStore()
// Enabled only while open: opening refetches when stale (an apply marks it); fresh data asks nothing.
const history = useCustomerLinkHistory(() => props.customerId, open)

const rows = computed(() => {
  const context = { customerId: props.customerId, tenantId: authStore.currentTenantId ?? '' }
  return visibleHistoryEvents(history.events.value, context).map((event) => ({
    id: event.id,
    at: event.at,
    short: formatShortDateTime(event.at),
    full: linkHistoryFullDate(event.at),
    ...customerHistoryEventView(event, context),
  }))
})
const loadingMore = computed(() => history.isFetchingNextPage.value)
const moreFailed = computed(() => history.isFetchNextPageError.value)
</script>

<template>
  <USlideover
    v-model:open="open"
    side="right"
    inset
    title="Historial de sucursales"
    :description="`Copias, cambios aplicados, vínculos y decisiones de ${customerName} con otras sucursales.`"
    :close="{ 'aria-label': 'Cerrar historial de sucursales', class: 'min-h-11 min-w-11 justify-center' }"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay w-full sm:max-w-lg', body: 'bg-[var(--hf-surface)]' }"
  >
    <template #body>
      <div class="customer-link-history" data-testid="customer-link-history">
        <div
          v-if="history.state.value === 'loading'"
          class="flex flex-col gap-4"
          aria-busy="true"
          aria-live="polite"
          data-testid="customer-link-history-loading"
        >
          <span class="sr-only">Cargando el historial…</span>
          <div v-for="n in 4" :key="n" class="flex items-start gap-3">
            <USkeleton class="size-8 shrink-0 rounded-full" />
            <div class="flex flex-1 flex-col gap-2 pt-1">
              <USkeleton class="h-4 w-4/5" />
              <USkeleton class="h-3 w-2/5" />
            </div>
          </div>
        </div>

        <EmptyState
          v-else-if="history.state.value === 'error'"
          kind="error"
          title="No se pudo cargar el historial"
          description="Inténtalo de nuevo en un momento."
          action-label="Reintentar"
          action-test-id="customer-link-history-retry"
          :action-loading="history.isFetching.value"
          @action="history.refetch()"
        />

        <EmptyState
          v-else-if="history.state.value === 'empty'"
          icon="i-lucide-history"
          title="Sin movimientos"
          description="Todavía no hay movimientos entre sucursales para este cliente."
        />

        <template v-else>
          <ol class="customer-link-history__list" aria-label="Movimientos entre sucursales, del más reciente al más antiguo">
            <li
              v-for="row in rows"
              :key="row.id"
              class="customer-link-history__item"
              data-testid="customer-link-history-event"
              :data-tone="row.tone"
            >
              <span class="customer-link-history__tile" :data-tone="row.tone" aria-hidden="true">
                <UIcon :name="row.icon" class="size-4" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="customer-link-history__title">{{ row.title }}</p>
                <p v-for="(detail, index) in row.details" :key="index" class="customer-link-history__detail">{{ detail }}</p>
                <p class="customer-link-history__meta">
                  {{ row.who }} ·
                  <time :datetime="row.at" :title="row.full" class="hf-figure">{{ row.short }}</time>
                </p>
              </div>
            </li>
          </ol>

          <p v-if="moreFailed" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            No se pudieron cargar más movimientos.
          </p>
          <UButton
            v-if="history.hasMore.value"
            color="neutral"
            variant="outline"
            class="min-h-11 w-full justify-center"
            :label="moreFailed ? 'Reintentar' : 'Cargar más'"
            :loading="loadingMore"
            data-testid="customer-link-history-more"
            @click="history.fetchNextPage()"
          />
        </template>
      </div>
    </template>
  </USlideover>
</template>

<style scoped>
.customer-link-history {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.customer-link-history__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.customer-link-history__item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 16px;
}

/* The hairline that joins one event to the next (SaleDetailTimeline, ProductLinkHistory). */
.customer-link-history__item:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 36px;
  bottom: 4px;
  left: 15.5px;
  width: 1px;
  background: var(--hf-border);
}

.customer-link-history__tile {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  background: var(--hf-active-soft);
  color: var(--hf-active);
}

.customer-link-history__tile[data-tone='warning'] {
  background: var(--hf-warning-soft);
  color: var(--hf-warning);
}

.customer-link-history__tile[data-tone='danger'] {
  background: var(--hf-danger-soft);
  color: var(--hf-danger);
}

.customer-link-history__title {
  margin: 0;
  padding-top: 5px;
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.customer-link-history__item[data-tone='warning'] .customer-link-history__title {
  color: var(--hf-warning);
}

.customer-link-history__item[data-tone='danger'] .customer-link-history__title {
  color: var(--hf-danger);
}

.customer-link-history__detail {
  margin: 2px 0 0;
  color: var(--hf-ink);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.customer-link-history__meta {
  margin: 2px 0 0;
  color: var(--hf-muted);
  font-size: 13px;
}
</style>
