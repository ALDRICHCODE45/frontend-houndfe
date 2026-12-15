<script setup lang="ts">
/**
 * linked-customers T4 (board 03 panel footer, board 05 preference; system.md «Linked-branches
 * badge»): the footer of the «En N sucursales» panel, like products — «Al guardar cambios: <modo>»
 * with «Cambiar» (the preference, read only while the panel is open), then the ghost actions «Ver
 * historial», «Copiar a otra sucursal…» and «Desvincular…» last in danger.
 */
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerLinksApi } from '../../api/customer-links.api'
import { CUSTOMER_APPLY_MODE_LABELS } from '../../utils/customerLinkedApply'

// move-user-customer T4: `canCopy` false on the read-only origin of a move.
const props = withDefaults(defineProps<{ canUpdate?: boolean; canCopy?: boolean }>(), { canUpdate: false, canCopy: true })
const emit = defineEmits<{ preference: []; history: []; copy: []; unlink: [] }>()

const authStore = useAuthStore()
const preference = useQuery({
  queryKey: computed(() => customerQueryKeys.linkedPreference(authStore.user?.id ?? '')),
  queryFn: () => customerLinksApi.getPreference(),
  staleTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  enabled: computed(() => props.canUpdate),
})
const modeLabel = computed(() => (preference.data.value ? CUSTOMER_APPLY_MODE_LABELS[preference.data.value.applyMode] : null))
</script>

<template>
  <div class="customer-linked-footer" data-testid="customer-linked-panel-footer">
    <p v-if="canUpdate" class="customer-linked-footer__mode" data-testid="customer-linked-preference-line">
      <span>Al guardar cambios: <b>{{ modeLabel ?? '…' }}</b></span>
      <button type="button" class="customer-linked-footer__change" @click="emit('preference')">Cambiar</button>
    </p>
    <UButton color="neutral" variant="ghost" icon="i-lucide-history" class="min-h-11 justify-start" label="Ver historial" @click="emit('history')" />
    <UButton v-if="canCopy" color="neutral" variant="ghost" icon="i-lucide-copy" class="min-h-11 justify-start" label="Copiar a otra sucursal…" @click="emit('copy')" />
    <UButton
      v-if="canUpdate"
      color="error"
      variant="ghost"
      icon="i-lucide-unlink"
      class="min-h-11 justify-start"
      label="Desvincular…"
      @click="emit('unlink')"
    />
  </div>
</template>

<style scoped>
.customer-linked-footer__mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  padding: 8px 0;
  font-size: 13px;
  color: var(--hf-muted);
}

.customer-linked-footer__mode b {
  font-weight: 600;
  color: var(--hf-ink);
}

.customer-linked-footer__change {
  position: relative;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

/* 44px hit area without growing the line (system.md «Link buttons in a table cell»). */
.customer-linked-footer__change::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 44px);
  height: 44px;
  transform: translate(-50%, -50%);
}

.customer-linked-footer__change:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: var(--hf-radius-control);
}
</style>
