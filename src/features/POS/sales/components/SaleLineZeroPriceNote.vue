<script setup lang="ts">
import type { ZeroPriceApprovalNote } from '../utils/zeroPrice.utils'

// Handoff 67 S8: who approved a $0.00 line on the confirmed sale and, when written, the reason.
defineProps<{ note: ZeroPriceApprovalNote }>()
</script>

<template>
  <!-- Recheck N14 (system «Attribution line»): a gift wears the gift icon, never the shield. -->
  <div data-testid="sale-line-zero-price" :data-kind="note.kind" class="space-y-0.5 text-xs text-muted">
    <p class="flex items-start gap-1">
      <UIcon
        :name="note.kind === 'gift' ? 'i-lucide-gift' : 'i-lucide-shield-check'"
        :data-icon="note.kind === 'gift' ? 'i-lucide-gift' : 'i-lucide-shield-check'"
        data-testid="sale-line-zero-price-icon"
        class="mt-px size-3.5 shrink-0"
        aria-hidden="true"
      />
      <span class="min-w-0 flex-1">{{ note.title }}</span>
    </p>
    <p v-if="note.reason" class="pl-[18px] break-words">{{ note.reason }}</p>
  </div>
</template>
