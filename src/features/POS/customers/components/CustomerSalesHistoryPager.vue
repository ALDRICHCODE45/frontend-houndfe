<script setup lang="ts">
/**
 * Range, filter totals and pages of the customer's sales history (customers-module T4). The
 * slideover pins it in its footer (`drawer`); the «Ventas» tab of the customer page puts it under
 * the list (`page`).
 */
import { computed } from 'vue'
import type { CustomerSalesHistoryView } from '../composables/useCustomerSalesHistoryView'

const props = withDefaults(
  defineProps<{ history: CustomerSalesHistoryView; variant?: 'drawer' | 'page' }>(),
  { variant: 'drawer' },
)

// The controller is created once by the parent and never replaced: its refs are read as bindings.
const { page, pageSize, pageSizeOptions, response, isFetching, rangeLabel, filterSummaryLabel } = props.history

// owner-ideas-batch S5: the shared «N por página» choice, same menu as DataTablePagination. Only
// offered when the sales do not all fit in the smallest page.
const showPageSize = computed(() => (response.value?.pagination.total ?? 0) > Math.min(...pageSizeOptions))
const pageSizeItems = computed(() =>
  pageSizeOptions.map((size) => [
    {
      label: `${size} por página`,
      type: 'checkbox' as const,
      checked: pageSize.value === size,
      onSelect: () => {
        pageSize.value = size
      },
    },
  ]),
)

const layoutClass = computed(() =>
  props.variant === 'drawer'
    ? 'min-h-14 px-4 py-3 lg:min-h-0 lg:flex-nowrap lg:gap-4 lg:p-0'
    : 'pt-1',
)
</script>

<template>
  <div
    v-if="response && response.pagination.total > 0"
    class="flex min-w-0 flex-wrap items-center justify-between gap-3"
    :class="layoutClass"
    data-testid="history-pagination"
    :data-disabled="String(isFetching)"
  >
    <div class="grid min-w-0 gap-0.5">
      <span class="text-sm text-[var(--hf-muted)]">
        <b class="hf-figure font-semibold text-[var(--hf-ink)]">{{ rangeLabel }}</b>
        <span class="hidden sm:inline"> · más recientes primero</span>
      </span>
      <span
        v-if="filterSummaryLabel"
        data-testid="history-filter-summary"
        class="hf-figure text-xs text-[var(--hf-muted)]"
      >{{ filterSummaryLabel }}</span>
    </div>
    <div
      v-if="showPageSize || response.pagination.totalPages > 1"
      class="flex min-w-0 flex-wrap items-center justify-end gap-2"
    >
      <UDropdownMenu v-if="showPageSize" :items="pageSizeItems" :content="{ align: 'end' as const }">
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          trailing-icon="i-lucide-chevron-down"
          :aria-label="`${pageSize} por página`"
          data-testid="history-page-size"
        >
          <span class="hf-figure">{{ pageSize }}</span><span class="hidden sm:inline">&nbsp;por página</span>
        </UButton>
      </UDropdownMenu>
      <div v-if="response.pagination.totalPages > 1" data-testid="history-pagination-controls">
        <UPagination
          v-model:page="page"
          :items-per-page="pageSize"
          :total="response.pagination.total"
          :disabled="isFetching"
          show-edges
          :sibling-count="0"
          size="sm"
        >
          <!-- Reka names these buttons in English («First Page», «Page 2»); the button's own
               aria-label wins, as in the shared DataTablePagination. -->
          <template #first>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-chevrons-left" aria-label="Primera página" />
          </template>
          <template #prev>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-chevron-left" aria-label="Página anterior" />
          </template>
          <template #item="{ item, page: current }">
            <UButton
              :color="current === item.value ? 'primary' : 'neutral'"
              :variant="current === item.value ? 'solid' : 'outline'"
              size="sm"
              :label="String(item.value)"
              :aria-label="`Página ${item.value}`"
              :ui="{ label: 'min-w-5 text-center' }"
              square
            />
          </template>
          <template #next>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-chevron-right" aria-label="Página siguiente" />
          </template>
          <template #last>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-chevrons-right" aria-label="Última página" />
          </template>
        </UPagination>
      </div>
    </div>
  </div>
</template>
