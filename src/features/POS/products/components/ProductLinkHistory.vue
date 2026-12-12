<script setup lang="ts">
/**
 * linked-products T7 (S5, S6; handoff 75 §8.1): «Historial de sucursales» of a product — every
 * copy, applied edit, link, unlink, variant pairing and «No son el mismo» that touched it, newest
 * first. One line per event with one verb, then short details, then who and when («por Ana López ·
 * 3 nov, 20:43», the full date as title). Same reading as the sale history (SaleDetailTimeline):
 * a round icon tile per event joined by a hairline. Read only; it never shows values, only names
 * of fields (the server never stores values, §8).
 *
 * A side slideover (a full-height sheet on phones, system «Phone form sheets»). It reads the same
 * infinite query as the detail, so opening it after the detail checked for history asks nothing new
 * except a refresh.
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useLinkHistory } from '../composables/useLinkHistory'
import type { LinkedFieldContext } from '../utils/linkedBranches'
import { linkHistoryEventView, linkHistoryFullDate } from '../utils/linkHistory'

const props = withDefaults(
  defineProps<{
    productId: string
    productName: string
    /** Names of price lists and variants here, for the field labels. */
    fieldContext?: LinkedFieldContext
  }>(),
  { fieldContext: () => ({}) },
)
const open = defineModel<boolean>('open', { required: true })

const authStore = useAuthStore()
const history = useLinkHistory(() => props.productId, open)

// The query is enabled only while open: opening refetches when the history is stale (an apply from
// this screen marks it, and so does time, 30 s); fresh data (the detail just read it) asks nothing.

const rows = computed(() => {
  const context = { ...props.fieldContext, productId: props.productId, tenantId: authStore.currentTenantId ?? '' }
  return history.events.value.map((event) => ({
    id: event.id,
    at: event.at,
    short: formatShortDateTime(event.at),
    full: linkHistoryFullDate(event.at),
    ...linkHistoryEventView(event, context),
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
    :description="`Copias, cambios aplicados y vínculos de ${productName} con otras sucursales.`"
    :close="{ 'aria-label': 'Cerrar historial de sucursales', class: 'min-h-11 min-w-11 justify-center' }"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay w-full sm:max-w-lg', body: 'bg-[var(--hf-surface)]' }"
  >
    <template #body>
      <div class="link-history" data-testid="link-history">
        <div v-if="history.state.value === 'loading'" class="flex flex-col gap-4" aria-busy="true" aria-live="polite" data-testid="link-history-loading">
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
          action-test-id="link-history-retry"
          :action-loading="history.isFetching.value"
          @action="history.refetch()"
        />

        <EmptyState
          v-else-if="history.state.value === 'empty'"
          icon="i-lucide-history"
          title="Sin movimientos"
          description="Todavía no hay movimientos entre sucursales para este producto."
        />

        <template v-else>
          <ol class="link-history__list" aria-label="Movimientos entre sucursales, del más reciente al más antiguo">
            <li v-for="row in rows" :key="row.id" class="link-history__item" data-testid="link-history-event" :data-tone="row.tone">
              <span class="link-history__tile" :data-tone="row.tone" aria-hidden="true">
                <UIcon :name="row.icon" class="size-4" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="link-history__title" data-testid="link-history-title">{{ row.title }}</p>
                <p v-for="(detail, index) in row.details" :key="index" class="link-history__detail">{{ detail }}</p>
                <p class="link-history__meta" data-testid="link-history-meta">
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
            data-testid="link-history-more"
            @click="history.fetchNextPage()"
          />
        </template>
      </div>
    </template>
  </USlideover>
</template>

<style scoped>
.link-history {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.link-history__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.link-history__item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 16px;
}

/* The hairline that joins one event to the next (SaleDetailTimeline). */
.link-history__item:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 36px;
  bottom: 4px;
  left: 15.5px;
  width: 1px;
  background: var(--hf-border);
}

.link-history__tile {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  background: var(--hf-active-soft);
  color: var(--hf-active);
}

.link-history__tile[data-tone='warning'] {
  background: var(--hf-warning-soft);
  color: var(--hf-warning);
}

.link-history__tile[data-tone='danger'] {
  background: var(--hf-danger-soft);
  color: var(--hf-danger);
}

.link-history__title {
  margin: 0;
  padding-top: 5px;
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.link-history__item[data-tone='warning'] .link-history__title {
  color: var(--hf-warning);
}

.link-history__item[data-tone='danger'] .link-history__title {
  color: var(--hf-danger);
}

.link-history__detail {
  margin: 2px 0 0;
  color: var(--hf-ink);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.link-history__meta {
  margin: 2px 0 0;
  color: var(--hf-muted);
  font-size: 13px;
}
</style>
