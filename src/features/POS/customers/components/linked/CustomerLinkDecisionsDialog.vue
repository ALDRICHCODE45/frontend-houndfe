<script setup lang="ts">
/**
 * linked-customers T2 (board 01 «Qué pasa al crear», system.md «Per-branch result list»): what
 * happened with each answer after saving the customer. Shown when one failed (with «Reintentar»)
 * or when a link can bring the other customer's data («Traer sus datos», read access there only).
 * The customer is already saved; nothing here undoes it.
 */
import type { LinkDecisionOutcome } from '../../composables/useCustomerLinkDecisions'

defineProps<{
  customerName: string
  branchName: string
  outcomes: readonly LinkDecisionOutcome[]
  summary: string
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ retry: [key: string]; bring: [outcome: LinkDecisionOutcome] }>()

const BADGE = {
  done: { SAME: 'Vinculado', DISTINCT: 'Otro cliente', LATER: 'Para después' },
} as const
const icon = (outcome: LinkDecisionOutcome) =>
  outcome.state === 'failed' ? 'i-lucide-circle-x' : outcome.state === 'sending' ? 'i-lucide-loader-circle' : 'i-lucide-circle-check'
const tone = (outcome: LinkDecisionOutcome) => (outcome.state === 'failed' ? 'danger' : outcome.state === 'sending' ? 'neutral' : 'success')
const badge = (outcome: LinkDecisionOutcome) =>
  outcome.state === 'failed' ? 'Falló' : outcome.state === 'sending' ? 'Guardando…' : BADGE.done[outcome.draft.answer]
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
} as const
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    title="Otras sucursales"
    :description="`${customerName} quedó guardado en ${branchName}.`"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-4" data-testid="customer-link-decisions">
        <p class="text-sm text-[var(--hf-ink)]" role="status">{{ summary }}</p>
        <ul class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]">
          <li
            v-for="outcome in outcomes"
            :key="outcome.key"
            class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3"
            data-testid="customer-link-decision"
            :data-state="outcome.state"
          >
            <UIcon
              :name="icon(outcome)"
              class="mt-0.5 size-5"
              :class="[TONE_CLASS[tone(outcome)], { 'animate-spin motion-reduce:animate-none': outcome.state === 'sending' }]"
              aria-hidden="true"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                {{ outcome.draft.match.branchName }}
                <span class="hf-status-badge" :data-tone="tone(outcome)">{{ badge(outcome) }}</span>
              </p>
              <p class="text-[13px] text-[var(--hf-ink)]">{{ outcome.text }}</p>
              <div v-if="(outcome.state === 'failed' && outcome.retryable) || outcome.canBring" class="mt-1 flex flex-wrap gap-2">
                <UButton
                  v-if="outcome.state === 'failed' && outcome.retryable"
                  variant="outline"
                  color="neutral"
                  class="min-h-11 justify-center max-sm:w-full"
                  icon="i-lucide-refresh-cw"
                  label="Reintentar"
                  :aria-label="`Reintentar con ${outcome.draft.match.customerName} de ${outcome.draft.match.branchName}`"
                  @click="emit('retry', outcome.key)"
                />
                <UButton
                  v-if="outcome.canBring"
                  variant="outline"
                  color="neutral"
                  class="min-h-11 justify-center max-sm:w-full"
                  icon="i-lucide-download"
                  label="Traer sus datos"
                  :aria-label="`Traer datos de ${outcome.draft.match.customerName} de ${outcome.draft.match.branchName}`"
                  @click="emit('bring', outcome)"
                />
              </div>
            </div>
          </li>
        </ul>
        <p class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
          <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Ventas, saldos y crédito siguen separados en cada sucursal.
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton label="Listo" color="primary" class="hf-primary-control justify-center" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>
