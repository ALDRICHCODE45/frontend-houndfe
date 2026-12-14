<script setup lang="ts">
/**
 * linked-customers T2 (S3 «en los dos casos debería de ser visible si es distinto o el mismo
 * cliente»; board 03 header lines; handoff 76 §3.3 `decisions`): under the customer's contact, one
 * line per fact — «Mismo cliente que en Sucursal Centro», «Distinto de Roberto Pérez Ruiz (Sucursal
 * Sur) · mismo correo · Deshacer», and a pending pair. Nothing when there is nothing to say.
 */
import { computed } from 'vue'
import type { CustomerPairDecision, LinkedCustomerBranch } from '../../interfaces/customer-links.types'
import { decisionLine, sameCustomerLine } from '../../utils/linkedCustomers'

const props = withDefaults(
  defineProps<{
    branches: readonly LinkedCustomerBranch[]
    decisions: readonly CustomerPairDecision[]
    /** «Deshacer» needs update:Customer here (§5.4). */
    canUndo?: boolean
    undoingId?: string | null
  }>(),
  { canUndo: false, undoingId: null },
)

const emit = defineEmits<{ undo: [decision: CustomerPairDecision] }>()

const same = computed(() => sameCustomerLine(props.branches.map((branch) => branch.name)))
const lines = computed(() => props.decisions.map((decision) => ({ decision, text: decisionLine(decision) })))
</script>

<template>
  <ul v-if="same || lines.length" class="customer-linked-lines" data-testid="customer-linked-lines">
    <li v-if="same" class="customer-linked-lines__item" data-testid="customer-linked-same">
      <UIcon name="i-lucide-link" class="customer-linked-lines__icon text-[var(--hf-active)]" aria-hidden="true" />
      <span class="min-w-0 flex-1 font-semibold text-[var(--hf-heading)]">{{ same }}</span>
    </li>
    <li
      v-for="line in lines"
      :key="line.decision.id"
      class="customer-linked-lines__item"
      data-testid="customer-linked-decision"
      :data-status="line.decision.status"
    >
      <UIcon
        :name="line.decision.status === 'DISTINCT' ? 'i-lucide-user-x' : 'i-lucide-clock'"
        class="customer-linked-lines__icon"
        aria-hidden="true"
      />
      <span class="min-w-0 flex-1">
        {{ line.text }}
        <button
          v-if="canUndo && line.decision.status === 'DISTINCT'"
          type="button"
          class="customer-linked-lines__undo"
          :disabled="undoingId === line.decision.id"
          :aria-label="`Deshacer: ${line.decision.other.customerName} de ${line.decision.other.name} ya no queda como otro cliente`"
          data-testid="customer-linked-undo"
          @click="emit('undo', line.decision)"
        >
          <UIcon
            :name="undoingId === line.decision.id ? 'i-lucide-loader-circle' : 'i-lucide-undo-2'"
            class="size-3.5"
            :class="{ 'animate-spin motion-reduce:animate-none': undoingId === line.decision.id }"
            aria-hidden="true"
          />
          Deshacer
        </button>
      </span>
    </li>
  </ul>
</template>

<style scoped>
.customer-linked-lines {
  display: grid;
  gap: 2px;
  margin-top: 4px;
  font-size: 13px;
  color: var(--hf-ink);
}

.customer-linked-lines__item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  line-height: 1.45;
}

.customer-linked-lines__icon {
  margin-top: 2px;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--hf-muted);
}

.customer-linked-lines__undo {
  position: relative;
  display: inline-flex;
  margin-left: 6px;
  white-space: nowrap;
  align-items: center;
  gap: 4px;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.customer-linked-lines__undo:disabled {
  color: var(--hf-muted);
  cursor: progress;
}

/* 44px target without growing the line (system.md «Link buttons in a table cell»). */
.customer-linked-lines__undo::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 44px);
  height: 44px;
  transform: translate(-50%, -50%);
}

.customer-linked-lines__undo:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
</style>
