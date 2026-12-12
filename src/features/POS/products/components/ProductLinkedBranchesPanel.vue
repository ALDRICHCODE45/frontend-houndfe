<script setup lang="ts">
/**
 * linked-products T3 (S5, artboard 05 «Lista con En N sucursales»; handoff 75 §3.3): the content
 * of the «En N sucursales» popover / phone sheet. This branch first («Aquí»), then each linked
 * branch: with access (READ / EDIT) its stock there, «Archivado allí», what differs (when the
 * screen knows the field names) and «Abrir en <sucursal>»; without access (NONE) only its name and
 * «Sin acceso» (owner rule: no data of a branch you do not belong to).
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import type { LinkedBranchProduct } from '../interfaces/product-links.types'
import { linkedStockText } from '../utils/linkedBranches'

const props = withDefaults(
  defineProps<{
    state: 'loading' | 'error' | 'ready'
    branches: readonly LinkedBranchProduct[]
    currentBranchName: string
    /** This branch's stock in words («18 en stock»); omitted when unknown. */
    hereNote?: string | null
    /** Differing keys in words («Precio de venta y SKU»); without it the panel does not say what differs. */
    fieldLabel?: ((keys: readonly string[]) => string) | null
    /** Tenant id being switched to. */
    switchingTenantId?: string | null
  }>(),
  { hereNote: null, fieldLabel: null, switchingTenantId: null },
)

const emit = defineEmits<{ open: [branch: LinkedBranchProduct]; retry: [] }>()

const initial = (name: string) => name.replace(/^sucursal\s+/i, '').trim().charAt(0).toUpperCase() || 'S'
const canOpen = (branch: LinkedBranchProduct) => branch.access !== 'NONE' && branch.productId !== null
const differs = (branch: LinkedBranchProduct) =>
  props.fieldLabel && branch.differingFields.length > 0 ? props.fieldLabel(branch.differingFields) : ''
const busy = computed(() => props.switchingTenantId !== null)
</script>

<template>
  <div class="product-linked-panel flex flex-col gap-3" data-testid="linked-branches-panel">
    <div v-if="state === 'loading'" class="flex flex-col gap-2" aria-busy="true" aria-live="polite">
      <span class="sr-only">Cargando las otras sucursales…</span>
      <USkeleton v-for="n in 2" :key="n" class="h-12 w-full" />
    </div>

    <EmptyState
      v-else-if="state === 'error'"
      kind="error"
      title="No se pudieron cargar las otras sucursales"
      description="Inténtalo de nuevo en un momento."
      action-label="Reintentar"
      @action="emit('retry')"
    />

    <template v-else>
      <ul class="flex flex-col divide-y divide-[var(--hf-border)]" aria-label="Sucursales con este producto">
        <li class="product-linked-panel__row" data-testid="linked-branch">
          <span class="product-linked-panel__tile" aria-hidden="true">{{ initial(currentBranchName) }}</span>
          <div class="min-w-0">
            <p class="font-semibold text-[var(--hf-heading)]">{{ currentBranchName }}</p>
            <p v-if="hereNote" class="text-[13px] text-[var(--hf-muted)]">{{ hereNote }}</p>
          </div>
          <span class="hf-status-badge" data-tone="neutral">Aquí</span>
        </li>
        <li
          v-for="branch in branches"
          :key="branch.tenantId"
          class="product-linked-panel__row"
          data-testid="linked-branch"
          :data-access="branch.access"
        >
          <span class="product-linked-panel__tile" :data-muted="branch.access === 'NONE' ? 'true' : undefined" aria-hidden="true">
            <UIcon v-if="branch.access === 'NONE'" name="i-lucide-lock" class="size-4" />
            <template v-else>{{ initial(branch.name) }}</template>
          </span>
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-[var(--hf-heading)]">
              {{ branch.name }}
              <span v-if="branch.archived" class="hf-status-badge" data-tone="neutral">Archivado allí</span>
            </p>
            <template v-if="branch.access === 'NONE'">
              <p class="text-[13px] text-[var(--hf-muted)]">
                <span class="font-semibold">Sin acceso</span> · Solo ves el nombre: no perteneces a esta sucursal o no puedes ver sus productos.
              </p>
            </template>
            <template v-else>
              <p class="hf-figure text-[13px] text-[var(--hf-ink)]">{{ linkedStockText(branch.stock) }}</p>
              <p v-if="differs(branch)" class="text-[13px] font-medium text-[var(--hf-warning)]">Varía: {{ differs(branch) }}</p>
            </template>
          </div>
          <UButton
            v-if="canOpen(branch)"
            color="neutral"
            variant="outline"
            size="sm"
            class="min-h-11 shrink-0 justify-center max-sm:col-span-full max-sm:w-full"
            icon="i-lucide-arrow-right-left"
            :label="`Abrir en ${branch.name}`"
            :loading="switchingTenantId === branch.tenantId"
            :disabled="busy && switchingTenantId !== branch.tenantId"
            @click="emit('open', branch)"
          />
        </li>
      </ul>

      <p v-if="branches.length === 0" class="text-[13px] text-[var(--hf-muted)]">Ya no está vinculado con otras sucursales.</p>
      <p v-else-if="branches.some(canOpen)" class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
        <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
        «Abrir en…» cambia tu sucursal de trabajo; desde ahí puedes volver a {{ currentBranchName }}.
      </p>
      <!-- linked-products T4: e.g. the «¿Aplicar también en…?» preference of the detail. -->
      <slot name="footer" />
    </template>
  </div>
</template>

<style scoped>
.product-linked-panel__row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 0;
}

.product-linked-panel__tile {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--hf-radius-control);
  background: var(--hf-active-soft);
  color: var(--hf-active);
  font-size: 13px;
  font-weight: 600;
}

.product-linked-panel__tile[data-muted='true'] {
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
}
</style>
