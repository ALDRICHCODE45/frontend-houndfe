<script setup lang="ts">
import type { ZeroPriceApprovalNote } from '../utils/zeroPrice.utils'

// Handoff 67 S8: who approved a $0.00 line on the confirmed sale and, when written, the reason.
defineProps<{ note: ZeroPriceApprovalNote }>()
</script>

<template>
  <div data-testid="sale-line-zero-price" class="space-y-0.5 text-xs text-muted">
    <p class="flex items-center gap-1">
      <UIcon name="i-lucide-shield-check" class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{{ note.title }}</span>
    </p>
    <p v-if="note.reason" class="pl-[18px] break-words">{{ note.reason }}</p>
  </div>
</template>
