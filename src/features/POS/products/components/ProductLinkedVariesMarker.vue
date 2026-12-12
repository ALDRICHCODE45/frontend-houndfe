<script setup lang="ts">
/**
 * linked-products T3 (S5, artboard 05 «Varía por sucursal»; handoff 75 §3.3 `differingFields`):
 * a small marker next to a field whose value is different in some linked branch. It opens a
 * popover naming those branches. T4: with `differingValues` it also says the value there
 * («Norte: $720.00»). Renders nothing without branches.
 */
import { computed } from 'vue'
import { joinBranchNames } from '../utils/linkedCreate'

const props = defineProps<{
  /** The field in words («Precio de venta»). */
  label: string
  /** §5.1 key(s) this marker stands for (only for tests and debugging). */
  field: string
  branchNames: readonly string[]
  /** T4: «Norte: $720.00», one per branch (from `differingValues`); without them only the names. */
  values?: readonly string[]
}>()

const names = computed(() => joinBranchNames(props.branchNames))
</script>

<template>
  <UPopover
    v-if="branchNames.length > 0"
    :content="{ side: 'bottom', align: 'start' }"
    :ui="{ content: 'hf-theme hf-ui w-[min(20rem,calc(100vw-2rem))] p-3' }"
  >
    <button
      type="button"
      class="product-linked-varies"
      data-active="true"
      data-testid="linked-varies"
      :data-field="field"
      :aria-label="`${label}: varía por sucursal (${names})`"
    >
      <UIcon name="i-lucide-git-compare-arrows" class="size-3.5 shrink-0" aria-hidden="true" />
      <span aria-hidden="true">Varía por sucursal</span>
    </button>
    <template #content>
      <div class="flex flex-col gap-1 text-[13px]">
        <p class="font-semibold text-[var(--hf-heading)]">{{ label }}</p>
        <p class="text-[var(--hf-ink)]">
          Tiene su propio valor en {{ names }}. Aquí solo cambias el de esta sucursal.
        </p>
        <ul v-if="values && values.length > 0" class="flex flex-col gap-0.5" data-testid="linked-varies-values">
          <li v-for="line in values" :key="line" class="hf-figure font-medium text-[var(--hf-heading)]">{{ line }}</li>
        </ul>
        <p v-else class="text-[var(--hf-muted)]">Para ver su valor, abre el producto allí desde el indicador de sucursales de arriba.</p>
        <p v-if="values && values.length > 0" class="text-[var(--hf-muted)]">Al guardar puedes elegir si tu cambio se aplica también allí.</p>
      </div>
    </template>
  </UPopover>
</template>

<style scoped>
.product-linked-varies {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  padding: 0 6px;
  border-radius: var(--hf-radius-control);
  background: var(--hf-warning-soft);
  color: var(--hf-warning);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  position: relative;
}

/* 44px touch target without growing the label row. */
.product-linked-varies::after {
  content: '';
  position: absolute;
  inset: -10px -4px;
}

.product-linked-varies:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
</style>
