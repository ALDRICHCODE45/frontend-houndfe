<script setup lang="ts">
/**
 * S7 (board 07 state 3; system.md «Branch-switch banner»): «Ahora estás en Sucursal Norte · Te
 * movieron desde Sucursal Centro. Aquí puedes: Cajero y Vendedor.» Same look as the other
 * branch-switch banners, without «Volver a …» (they no longer belong there). Rendered through the
 * overlay layer UApp already mounts, pinned under the top bar, until the person closes it.
 */
import { useSingleInstance } from './useSingleInstance'

defineProps<{ title: string; text: string; open?: boolean }>()
const shown = useSingleInstance('moved-arrival')
const emit = defineEmits<{ close: []; 'after:leave': [] }>()

function dismiss() {
  emit('close')
  emit('after:leave')
}
</script>

<template>
  <div
    v-if="shown && open !== false"
    class="hf-theme hf-ui fixed inset-x-3 top-[72px] z-[60] mx-auto flex max-w-2xl items-start gap-3 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-active-soft)] px-4 py-3 text-sm shadow-sm"
    role="status"
    data-testid="moved-arrival-banner"
  >
    <UIcon name="i-lucide-arrow-right-left" class="mt-0.5 size-4 shrink-0 text-[var(--hf-active)]" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="font-semibold text-[var(--hf-heading)]">{{ title }}</p>
      <p class="text-[13px] text-[var(--hf-ink)]">{{ text }}</p>
    </div>
    <UButton
      color="neutral"
      variant="ghost"
      class="min-h-11 min-w-11 justify-center"
      icon="i-lucide-x"
      aria-label="Cerrar aviso"
      @click="dismiss"
    />
  </div>
</template>
