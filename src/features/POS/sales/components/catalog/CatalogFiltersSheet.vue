<script setup lang="ts">
/**
 * T4e S4 (board 06 «Hoja Filtros»): the phone sheet with every category as
 * single-choice toggle chips and «Solo con existencias» as a switch row.
 * Filters apply as they change (same as the DataTable «Filtros» sheet), so
 * «Ver N productos» only closes. Reuses the shared `hf-filters-sheet` layout.
 */
import { computed } from 'vue'
import HfToggleChips from '@/core/shared/components/selection/HfToggleChips.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import '@/core/shared/components/DataTable/mobile-list.css'
import type { CategoryChip } from '../../composables/useProductSearch'
import { productCountLabel } from './catalogFilters'

const props = defineProps<{
  categories: readonly CategoryChip[]
  categoryId: string | null
  inStockOnly: boolean
  resultCount: number
  activeCount: number
  portalClass?: string
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  'update:categoryId': [value: string | null]
  'update:inStockOnly': [value: boolean]
  clear: []
}>()

const chipItems = computed(() =>
  props.categories.map((cat) => ({ value: cat.id, label: `${cat.name} · ${cat.count}` })),
)
const chipModel = computed(() => (props.categoryId ? [props.categoryId] : []))

// HfToggleChips is multi-select; the catalog takes one category, so the newly
// pressed value wins and un-pressing the current one clears it.
function onChips(next: string[]) {
  const fresh = next.find((value) => value !== props.categoryId)
  emit('update:categoryId', fresh ?? null)
}

const sheetClass = computed(() => [props.portalClass, 'hf-filters-sheet'].filter(Boolean).join(' '))
const summary = computed(() =>
  props.activeCount > 0
    ? `${props.activeCount} ${props.activeCount === 1 ? 'filtro activo' : 'filtros activos'}`
    : 'Sin filtros',
)
</script>

<template>
  <USlideover
    v-model:open="open"
    side="bottom"
    :dismissible="true"
    title="Filtros"
    :ui="{ content: sheetClass }"
  >
    <template #content="{ close }">
      <div class="hf-filters-sheet__layout" data-testid="catalog-filters-sheet">
        <span class="hf-filters-sheet__handle" aria-hidden="true" />
        <header class="hf-filters-sheet__head">
          <h2 class="hf-filters-sheet__title">
            Filtros
            <small>{{ summary }}</small>
          </h2>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            class="hf-filters-sheet__close"
            aria-label="Cerrar filtros"
            data-testid="catalog-sheet-close"
            @click="close"
          />
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-4">
          <section class="flex flex-col gap-3 border-b border-(--hf-border) py-4" aria-labelledby="catalog-sheet-cat-title">
            <h3 id="catalog-sheet-cat-title" class="text-sm font-semibold text-(--hf-heading)">Categoría</h3>
            <HfToggleChips
              :items="chipItems"
              :model-value="chipModel"
              labelledby="catalog-sheet-cat-title"
              data-testid="catalog-sheet-categories"
              @update:model-value="onChips"
            />
          </section>
          <section class="flex flex-col gap-1 py-4" aria-labelledby="catalog-sheet-stock-title">
            <h3 id="catalog-sheet-stock-title" class="text-sm font-semibold text-(--hf-heading)">Disponibilidad</h3>
            <HfSwitchRow
              :model-value="inStockOnly"
              label="Solo con existencias"
              description="Oculta los productos agotados"
              test-id="catalog-sheet-stock"
              @update:model-value="emit('update:inStockOnly', $event)"
            />
          </section>
        </div>

        <footer class="hf-filters-sheet__foot">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-x"
            block
            :disabled="activeCount === 0"
            data-testid="catalog-sheet-clear"
            @click="emit('clear')"
          >
            {{ activeCount > 0 ? `Limpiar (${activeCount})` : 'Limpiar' }}
          </UButton>
          <UButton block data-testid="catalog-sheet-apply" @click="close">
            Ver {{ productCountLabel(resultCount) }}
          </UButton>
        </footer>
      </div>
    </template>
  </USlideover>
</template>
