<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { BranchTransfer } from '../interfaces/transfer.types'
import { closedAt, shortDate, statusLabels, statusTones, stepSummary, transferSteps } from '../utils/transfer-presentation'
import { plural, productsText } from '../utils/plural'

// design/system.md detail header: meta line (badge, route, who and when), title, actions on the right, step strip.
// On a phone (audit A7) it is a bar: ✕, the meta on one line and the title, then ⋮ (which holds the actions), and the
// step strip becomes one line («Paso 3 de 4 · Recibir»).
const props = defineProps<{ transfer: BranchTransfer | null; isNew?: boolean; title: string; mobile: boolean; now: Date }>()
defineSlots<{ actions?: () => unknown; menu?: () => unknown; close?: () => unknown }>()
const steps = computed(() => props.transfer ? transferSteps(props.transfer) : props.isNew ? transferSteps({ status: 'DRAFT', lines: [], sentAt: null }) : [])
const summary = computed(() => props.transfer ? stepSummary(props.transfer) : props.isNew ? 'Paso 1 de 4 · Armar' : '')
const when = computed(() => {
  const current = props.transfer
  if (!current) return props.isNew ? 'Aún no sale stock' : ''
  const who = (actor: { displayName: string } | null) => actor?.displayName ? ` por ${actor.displayName}` : ''
  switch (current.status) {
    case 'DRAFT': return `guardado ${shortDate(current.updatedAt, props.now)} · aún no sale stock`
    case 'SENT': return `enviado ${shortDate(current.sentAt, props.now)}${who(current.sentBy)}`
    case 'CANCELLED': return `cancelado ${shortDate(current.cancelledAt, props.now)}${who(current.cancelledBy)}`
    case 'RECEIVED': {
      // Audit B10: a closed transfer says when it closed (its last shortage resolution).
      const closed = closedAt(current)
      return closed && closed !== current.receivedAt
        ? `recibido ${shortDate(current.receivedAt, props.now)} · cerrado ${shortDate(closed, props.now)}`
        : `recibido y cerrado ${shortDate(current.receivedAt, props.now)}${who(current.receivedBy)}`
    }
    default: return `recibido ${shortDate(current.receivedAt, props.now)}${who(current.receivedBy)}`
  }
})
const products = computed(() => props.transfer ? productsText(props.transfer.lines.length) : '')
</script>

<template>
  <header class="order-header tr-header" :class="{ 'is-mobile': mobile }">
    <div class="order-header-row">
      <div v-if="mobile" class="tr-header-close"><slot name="close" /></div>
      <div class="order-header-heading">
        <div class="order-header-meta">
          <StatusBadge v-if="transfer" :label="statusLabels[transfer.status]" :tone="statusTones[transfer.status]" />
          <StatusBadge v-else-if="isNew" label="Borrador" tone="neutral" />
          <span v-if="transfer" class="tr-route">{{ transfer.source.name }} <UIcon name="i-lucide-arrow-right" aria-hidden="true" /><span class="sr-only">a</span> {{ transfer.destination.name }}</span>
          <span v-if="when" class="order-header-where">· {{ when }}<template v-if="products && !mobile"> · {{ products }}</template></span>
        </div>
        <h2 data-testid="transfer-title" class="order-header-title" tabindex="-1">{{ title }}</h2>
        <p v-if="transfer?.notes && !mobile" class="tr-title-note">{{ transfer.notes }}</p>
      </div>
      <div class="order-header-actions">
        <slot v-if="!mobile" name="actions" />
        <slot name="menu" />
        <slot v-if="!mobile" name="close" />
      </div>
    </div>
    <p v-if="mobile && summary" data-testid="step-summary" class="tr-step-summary">{{ summary }}</p>
    <ol v-else-if="steps.length" class="order-steps" aria-label="Avance del traspaso">
      <li v-for="(step, index) in steps" :key="step.key" :data-step="step.key" :data-state="step.state" :aria-current="step.state === 'current' ? 'step' : undefined">
        <span class="order-step-mark" aria-hidden="true">
          <UIcon v-if="step.state === 'done'" name="i-lucide-check" /><UIcon v-else-if="step.state === 'cancelled'" name="i-lucide-x" /><template v-else>{{ index + 1 }}</template>
        </span>
        <span class="order-step-label">{{ step.label }}<span v-if="step.count > 0" class="order-step-count"> · {{ step.count }} {{ plural(step.count, 'faltante', 'faltantes') }}</span></span>
      </li>
    </ol>
  </header>
</template>
