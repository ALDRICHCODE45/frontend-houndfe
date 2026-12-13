<script setup lang="ts">
/**
 * linked-customers T2 (board 03 «Varía por sucursal»; handoff 76 §3.3 `differingFields` /
 * `differingValues`; system.md «Varía por sucursal marker»): a chip beside a field whose value is
 * different in a linked branch. It opens a popover naming each branch and its value there. Only
 * branches with read access carry differences (S5). Renders nothing without them.
 */
defineProps<{
  /** The field in words («Correo electrónico»). */
  label: string
  /** §6.1 key(s) this marker stands for (tests and debugging). */
  field: string
  /** «Sucursal Norte: rperez.gomez@hotmail.com», one per branch. */
  values: readonly string[]
}>()
</script>

<template>
  <UPopover
    v-if="values.length > 0"
    :content="{ side: 'bottom', align: 'start' }"
    :ui="{ content: 'hf-theme hf-ui w-[min(20rem,calc(100vw-2rem))] p-3' }"
  >
    <button
      type="button"
      class="customer-linked-varies"
      data-testid="customer-linked-varies"
      :data-field="field"
      :aria-label="`${label}: varía por sucursal. Ver valores`"
    >
      <UIcon name="i-lucide-git-compare-arrows" class="size-3.5 shrink-0" aria-hidden="true" />
      <span aria-hidden="true">Varía por sucursal</span>
    </button>
    <template #content>
      <div class="flex flex-col gap-1 text-[13px]">
        <p class="font-semibold text-[var(--hf-heading)]">{{ label }} en otras sucursales</p>
        <ul class="flex flex-col gap-0.5" data-testid="customer-linked-varies-values">
          <li v-for="line in values" :key="line" class="font-medium text-[var(--hf-heading)] [overflow-wrap:anywhere]">{{ line }}</li>
        </ul>
        <p class="text-[var(--hf-muted)]">Aquí solo cambias el de esta sucursal.</p>
      </div>
    </template>
  </UPopover>
</template>

<style scoped>
.customer-linked-varies {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  margin-left: 8px;
  padding: 0 6px;
  border-radius: var(--hf-radius-control);
  background: var(--hf-warning-soft);
  color: var(--hf-warning);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  vertical-align: middle;
  cursor: pointer;
}

/* 44px touch target without growing the label row. */
.customer-linked-varies::after {
  content: '';
  position: absolute;
  inset: -10px -4px;
}

.customer-linked-varies:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
</style>
