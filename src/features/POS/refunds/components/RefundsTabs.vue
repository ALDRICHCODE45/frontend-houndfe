<script setup lang="ts">
/**
 * RefundsTabs — «Pendientes» (`status=OPEN`, with the branch count) / «Pagados» (`SETTLED`),
 * handoff 74 §5.7. The shared `hf-views` tab strip: arrows move between the two tabs.
 */
import type { RefundsTab } from '../composables/useRefundsList'

const props = withDefaults(defineProps<{ openCount: number; settledCount?: number | null; controls: string }>(), {
  settledCount: null,
})

/** «Pendientes» shows the open count; «Pagados» the L3 `counts.settled` when the backend sends it. */
function countOf(value: RefundsTab): number | null {
  const count = value === 'OPEN' ? props.openCount : props.settledCount
  return typeof count === 'number' && count > 0 ? count : null
}
const tab = defineModel<RefundsTab>({ required: true })

const tabs: { value: RefundsTab; label: string }[] = [
  { value: 'OPEN', label: 'Pendientes' },
  { value: 'SETTLED', label: 'Pagados' },
]

function onKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const next = tab.value === 'OPEN' ? 'SETTLED' : 'OPEN'
  tab.value = next
  void Promise.resolve().then(() => document.getElementById(`refunds-tab-${next}`)?.focus())
}
</script>

<template>
  <div class="hf-views">
    <div role="tablist" aria-label="Reembolsos" class="hf-views__tabs" @keydown="onKey">
      <button
        v-for="item in tabs"
        :id="`refunds-tab-${item.value}`"
        :key="item.value"
        type="button"
        role="tab"
        class="hf-views__tab"
        :data-testid="`refunds-tab-${item.value}`"
        :aria-selected="item.value === tab ? 'true' : 'false'"
        :aria-controls="props.controls"
        :tabindex="item.value === tab ? 0 : -1"
        @click="tab = item.value"
      >
        <span class="hf-views__name">{{ item.label }}</span>
        <span v-if="countOf(item.value) !== null" class="hf-views__count">{{ countOf(item.value) }}</span>
      </button>
    </div>
  </div>
</template>
