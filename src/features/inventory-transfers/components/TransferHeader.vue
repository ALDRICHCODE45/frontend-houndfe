<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { shortDate, statusLabels, statusTones, transferSteps } from '../utils/transfer-presentation'
import { plural, productsText } from '../utils/plural'

// design/system.md detail header: meta line (badge, route, who and when), title, actions on the right, step strip.
const props = defineProps<{ transfer: BranchTransfer | null; isNew?: boolean; title: string; mobile: boolean; now: Date }>()
defineSlots<{ actions?: () => unknown }>()
const steps = computed(() => props.transfer ? transferSteps(props.transfer) : props.isNew ? transferSteps({ status: 'DRAFT', lines: [], sentAt: null }) : [])
const when = computed(() => {
  const current = props.transfer
  if (!current) return props.isNew ? 'Aún no sale stock' : ''
  const who = (actor: { displayName: string } | null) => actor?.displayName ? ` por ${actor.displayName}` : ''
  switch (current.status) {
    case 'DRAFT': return `guardado ${shortDate(current.updatedAt, props.now)} · aún no sale stock`
    case 'SENT': return `enviado ${shortDate(current.sentAt, props.now)}${who(current.sentBy)}`
    case 'CANCELLED': return `cancelado ${shortDate(current.cancelledAt, props.now)}${who(current.cancelledBy)}`
    default: return `recibido ${shortDate(current.receivedAt, props.now)}${who(current.receivedBy)}`
  }
})
const products = computed(() => props.transfer ? productsText(props.transfer.lines.length) : '')
</script>

<template>
  <header class="order-header" :class="{ 'is-mobile': mobile }">
    <div class="order-header-row">
      <div class="order-header-heading">
        <div class="order-header-meta">
          <StatusBadge v-if="transfer" :label="statusLabels[transfer.status]" :tone="statusTones[transfer.status]" />
          <StatusBadge v-else-if="isNew" label="Borrador" tone="neutral" />
          <span v-if="transfer" class="tr-route">{{ transfer.source.name }} <UIcon name="i-lucide-arrow-right" aria-hidden="true" /><span class="sr-only">a</span> {{ transfer.destination.name }}</span>
          <span v-if="when" class="order-header-where">· {{ when }}<template v-if="products && !mobile"> · {{ products }}</template></span>
        </div>
        <h2 data-testid="transfer-title" class="order-header-title">{{ title }}</h2>
        <p v-if="transfer?.notes && !mobile" class="tr-title-note">{{ transfer.notes }}</p>
      </div>
      <div class="order-header-actions"><slot name="actions" /></div>
    </div>
    <ol v-if="steps.length" class="order-steps" :class="{ 'is-compact': mobile }" aria-label="Avance del traspaso">
      <li v-for="(step, index) in steps" :key="step.key" :data-step="step.key" :data-state="step.state" :aria-current="step.state === 'current' ? 'step' : undefined">
        <span class="order-step-mark" aria-hidden="true"><UIcon v-if="step.state === 'done'" name="i-lucide-check" />{{ step.state === 'done' ? '' : index + 1 }}</span>
        <span class="order-step-label">{{ step.label }}<span v-if="step.count > 0" class="order-step-count"> · {{ step.count }} {{ plural(step.count, 'faltante', 'faltantes') }}</span></span>
      </li>
    </ol>
  </header>
</template>
