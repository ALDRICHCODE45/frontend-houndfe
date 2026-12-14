<script setup lang="ts">
/**
 * linked-customers T2 (board 03 «Panel En 3 sucursales», board 08 phone sheet; S3, S5; handoff 76
 * §3.3): the content of the «En N sucursales» popover / phone sheet, like the products one. This
 * branch first («Aquí»), then each linked branch: with access the customer there, «Archivado
 * allí», «Varía: …» and «Abrir en <sucursal>» (plus «Traer sus datos»); without access only the
 * customer's name and the branch (owner rule S5). Never sales, balances or credit of another branch.
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import type { LinkedCustomerBranch } from '../../interfaces/customer-links.types'
import { differingSummary } from '../../utils/linkedCustomers'

const props = withDefaults(
  defineProps<{
    state: 'loading' | 'error' | 'ready'
    branches: readonly LinkedCustomerBranch[]
    currentBranchName: string
    /** Tenant id being switched to. */
    switchingTenantId?: string | null
    /** «Traer sus datos» (update:Customer here). */
    canBring?: boolean
  }>(),
  { switchingTenantId: null, canBring: false },
)

const emit = defineEmits<{ open: [branch: LinkedCustomerBranch]; bring: [branch: LinkedCustomerBranch]; retry: [] }>()

const initial = (name: string) => name.replace(/^sucursal\s+/i, '').trim().charAt(0).toUpperCase() || 'S'
const canOpen = (branch: LinkedCustomerBranch) => branch.access !== 'NONE' && branch.customerId !== null
const busy = computed(() => props.switchingTenantId !== null)
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="customer-linked-panel">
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
      <ul class="flex flex-col divide-y divide-[var(--hf-border)]" aria-label="Sucursales con este cliente">
        <li class="customer-linked-panel__row" data-testid="customer-linked-branch">
          <span class="customer-linked-panel__tile" aria-hidden="true">{{ initial(currentBranchName) }}</span>
          <div class="min-w-0">
            <p class="font-semibold text-[var(--hf-heading)]">{{ currentBranchName }}</p>
          </div>
          <span class="hf-status-badge" data-tone="neutral">Aquí</span>
        </li>
        <li
          v-for="branch in branches"
          :key="branch.tenantId"
          class="customer-linked-panel__row"
          data-testid="customer-linked-branch"
          :data-access="branch.access"
        >
          <span class="customer-linked-panel__tile" :data-muted="branch.access === 'NONE' ? 'true' : undefined" aria-hidden="true">
            <UIcon v-if="branch.access === 'NONE'" name="i-lucide-lock" class="size-4" />
            <template v-else>{{ initial(branch.name) }}</template>
          </span>
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-[var(--hf-heading)]">
              {{ branch.name }}
              <span v-if="branch.archived" class="hf-status-badge" data-tone="neutral">Archivado allí</span>
            </p>
            <p class="text-[13px] text-[var(--hf-ink)]">{{ branch.customerName }}</p>
            <p v-if="branch.access === 'NONE'" class="text-[13px] text-[var(--hf-muted)]">
              <span class="font-semibold">Sin acceso</span> · Solo ves el nombre: no puedes ver los clientes de esta sucursal.
            </p>
            <p v-else-if="branch.differingFields.length" class="text-[13px] font-medium text-[var(--hf-warning)]">
              Varía: {{ differingSummary(branch.differingFields) }}
            </p>
          </div>
          <div v-if="canOpen(branch)" class="customer-linked-panel__actions">
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              class="min-h-11 justify-center"
              icon="i-lucide-arrow-right-left"
              :label="`Abrir en ${branch.name}`"
              :aria-label="`Abrir a ${branch.customerName} en ${branch.name} (cambia tu sucursal de trabajo)`"
              :loading="switchingTenantId === branch.tenantId"
              :disabled="busy && switchingTenantId !== branch.tenantId"
              @click="emit('open', branch)"
            />
            <UButton
              v-if="canBring"
              color="neutral"
              variant="ghost"
              size="sm"
              class="min-h-11 justify-center"
              icon="i-lucide-download"
              label="Traer sus datos"
              :aria-label="`Traer datos de ${branch.customerName} de ${branch.name}`"
              :disabled="busy"
              @click="emit('bring', branch)"
            />
          </div>
        </li>
      </ul>

      <p v-if="branches.length === 0" class="text-[13px] text-[var(--hf-muted)]">Ya no está vinculado con otras sucursales.</p>
      <p v-else class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
        <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Ventas, saldos y crédito son de cada sucursal.<template v-if="branches.some(canOpen)">
            «Abrir en…» cambia tu sucursal de trabajo; desde ahí puedes volver a {{ currentBranchName }}.</template>
        </span>
      </p>
      <slot name="footer" />
    </template>
  </div>
</template>

<style scoped>
.customer-linked-panel__row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 0;
}

.customer-linked-panel__tile {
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

.customer-linked-panel__tile[data-muted='true'] {
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
}

.customer-linked-panel__actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}

/* Phones (board 08): the actions take the row's full width. */
@media (max-width: 639px) {
  .customer-linked-panel__actions {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
