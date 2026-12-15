<script setup lang="ts">
/**
 * ODD move-sale T3 (board 06 «Ahora estás en Sucursal Norte»; system.md «Branch-switch banner»):
 * after «Ver venta en …» the page says in words that the working branch changed, and offers the way
 * back. Same look as the linked products and customers banners.
 */
defineProps<{
  hereName: string
  fromName: string
  busy?: boolean
}>()

const emit = defineEmits<{ back: []; dismiss: [] }>()
</script>

<template>
  <div
    class="flex flex-wrap items-start gap-3 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-active-soft)] px-4 py-3 text-sm"
    role="status"
    data-testid="sale-branch-jump-notice"
  >
    <UIcon name="i-lucide-arrow-right-left" class="mt-0.5 size-4 shrink-0 text-[var(--hf-active)]" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="font-semibold text-[var(--hf-heading)]">Ahora estás en {{ hereName }}</p>
      <p class="text-[13px] text-[var(--hf-ink)]">
        Abriste esta venta desde {{ fromName }}. Ventas, cajas y cambios ya son de {{ hereName }}.
      </p>
    </div>
    <div class="flex items-center gap-1 max-sm:w-full">
      <UButton
        color="neutral"
        variant="outline"
        class="min-h-11 justify-center max-sm:flex-1"
        icon="i-lucide-undo-2"
        :label="`Volver a ${fromName}`"
        :loading="busy"
        @click="emit('back')"
      />
      <UButton
        color="neutral"
        variant="ghost"
        class="min-h-11 min-w-11 justify-center"
        icon="i-lucide-x"
        aria-label="Cerrar aviso"
        @click="emit('dismiss')"
      />
    </div>
  </div>
</template>
