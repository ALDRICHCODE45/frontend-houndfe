<script setup lang="ts">
/**
 * ODD move-sale T3 (S4, S7; doc 79 §7; board 06): the «Movida a / Movida desde» banner of a sale
 * detail. The origin (MOVED) reads as a neutral, read-only notice with where it went, who, when and
 * why; the new sale says where it came from. «Ver en …» only when that sale is readable there and
 * the person is a member of that branch (an explicit branch switch, never a link that fails).
 */
import type { MoveBannerCopy } from '../../utils/saleMoveTrail.utils'

defineProps<{
  copy: MoveBannerCopy
  /** Extra lines (the result of a move this tab just did; warnings in the warning ink). */
  extra?: Array<{ text: string; warning: boolean }>
  /** «Ver en …» is offered (the person can open the other branch). */
  canOpen: boolean
  busy?: boolean
}>()

const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <section class="sale-move-trail" role="status" data-testid="sale-move-trail" :aria-label="copy.title">
    <UIcon name="i-lucide-arrow-left-right" class="sale-move-trail-icon" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="sale-move-trail-title">{{ copy.title }}</p>
      <p v-for="line in copy.lines" :key="line" class="sale-move-trail-line">{{ line }}</p>
      <p v-for="line in extra ?? []" :key="line.text" class="sale-move-trail-line" :data-tone="line.warning ? 'warning' : undefined">
        <UIcon v-if="line.warning" name="i-lucide-triangle-alert" class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ line.text }}</span>
      </p>
    </div>
    <UButton
      v-if="copy.open && canOpen"
      color="neutral"
      variant="outline"
      icon="i-lucide-arrow-up-right"
      class="min-h-11 justify-center max-sm:w-full"
      :loading="busy"
      data-testid="sale-move-trail-open"
      @click="emit('open')"
    >
      {{ copy.open.label }}
    </UButton>
  </section>
</template>

<style scoped>
.sale-move-trail {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 24px;
  padding: 12px 16px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface-muted);
  color: var(--hf-ink);
  font-size: 13px;
  line-height: 1.5;
}
.sale-move-trail-icon {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--hf-muted);
}
.sale-move-trail-title {
  margin: 0 0 2px;
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 600;
}
.sale-move-trail-line {
  margin: 0;
  overflow-wrap: anywhere;
}
.sale-move-trail-line[data-tone='warning'] {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 4px;
  color: var(--hf-warning);
  font-weight: 600;
}
.sale-move-trail-line[data-tone='warning'] .iconify {
  margin-top: 2px;
}
</style>
