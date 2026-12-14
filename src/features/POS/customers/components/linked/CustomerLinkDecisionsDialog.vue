<script setup lang="ts">
/**
 * linked-customers T2 (board 01 «Qué pasa al crear», system.md «Per-branch result list»): what
 * happened with each answer after saving the customer. Shown when one failed (with «Reintentar»)
 * or when a link can bring the other customer's data («Traer sus datos», read access there only).
 * The customer is already saved; nothing here undoes it.
 *
 * T4 (L8 L4, L5): a missing or expired match token offers «Revisar de nuevo» (the check runs again
 * for this customer); when it still matches the three answers come back on that row («Es el mismo»
 * disabled with the reason when it cannot be linked); when it no longer matches it says so.
 */
import type { LinkDecisionOutcome } from '../../composables/useCustomerLinkDecisions'
import type { DecisionAnswer } from '../../interfaces/customer-links.types'

defineProps<{
  customerName: string
  branchName: string
  outcomes: readonly LinkDecisionOutcome[]
  summary: string
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  retry: [key: string]
  bring: [outcome: LinkDecisionOutcome]
  recheck: [key: string]
  answer: [key: string, answer: DecisionAnswer]
}>()

const BADGE = {
  done: { SAME: 'Vinculado', DISTINCT: 'Otro cliente', LATER: 'Para después' },
} as const
const ICON: Record<LinkDecisionOutcome['state'], string> = {
  failed: 'i-lucide-circle-x',
  sending: 'i-lucide-loader-circle',
  checking: 'i-lucide-loader-circle',
  done: 'i-lucide-circle-check',
  ask: 'i-lucide-circle-help',
  gone: 'i-lucide-circle-minus',
}
const TONE: Record<LinkDecisionOutcome['state'], 'success' | 'danger' | 'neutral' | 'warning'> = {
  failed: 'danger',
  sending: 'neutral',
  checking: 'neutral',
  done: 'success',
  ask: 'warning',
  gone: 'neutral',
}
const icon = (outcome: LinkDecisionOutcome) => ICON[outcome.state]
const tone = (outcome: LinkDecisionOutcome) => TONE[outcome.state]
const busy = (outcome: LinkDecisionOutcome) => outcome.state === 'sending' || outcome.state === 'checking'
function badge(outcome: LinkDecisionOutcome): string {
  if (outcome.state === 'failed') return 'Falló'
  if (outcome.state === 'sending') return 'Guardando…'
  if (outcome.state === 'checking') return 'Revisando…'
  if (outcome.state === 'ask') return 'Por decidir'
  if (outcome.state === 'gone') return 'Ya no coincide'
  return BADGE.done[outcome.draft.answer]
}
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  danger: 'text-[var(--hf-danger)]',
  warning: 'text-[var(--hf-warning)]',
  neutral: 'text-[var(--hf-muted)]',
} as const
const answerWith = (outcome: LinkDecisionOutcome, answer: DecisionAnswer) => emit('answer', outcome.key, answer)
const recheckOf = (outcome: LinkDecisionOutcome) => emit('recheck', outcome.key)
const answerLabel = (outcome: LinkDecisionOutcome) =>
  `¿${outcome.draft.match.customerName} de ${outcome.draft.match.branchName} es la misma persona?`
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
              :class="[TONE_CLASS[tone(outcome)], { 'animate-spin motion-reduce:animate-none': busy(outcome) }]"
              aria-hidden="true"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                {{ outcome.draft.match.branchName }}
                <span class="hf-status-badge" :data-tone="tone(outcome)">{{ badge(outcome) }}</span>
              </p>
              <p class="text-[13px] text-[var(--hf-ink)]">{{ outcome.text }}</p>
              <div v-if="outcome.state === 'ask'" class="mt-1 grid gap-2 sm:flex sm:flex-wrap" role="group" :aria-label="answerLabel(outcome)">
                <UButton
                  variant="outline"
                  color="neutral"
                  icon="i-lucide-user-check"
                  class="min-h-11 justify-center"
                  label="Es el mismo"
                  :disabled="!outcome.draft.match.linkable"
                  @click="answerWith(outcome, 'SAME')"
                />
                <UButton
                  variant="outline"
                  color="neutral"
                  icon="i-lucide-user-x"
                  class="min-h-11 justify-center"
                  label="Es otro cliente"
                  @click="answerWith(outcome, 'DISTINCT')"
                />
                <UButton
                  variant="ghost"
                  color="neutral"
                  icon="i-lucide-clock"
                  class="min-h-11 justify-center"
                  label="Decidir después"
                  @click="answerWith(outcome, 'LATER')"
                />
                <p v-if="!outcome.draft.match.linkable" class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)] sm:basis-full">
                  <UIcon name="i-lucide-lock" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                  Ya está vinculado con otro cliente de esta sucursal: no se puede marcar como el mismo.
                </p>
              </div>
              <div v-if="(outcome.state === 'failed' && (outcome.retryable || outcome.recheck)) || outcome.canBring" class="mt-1 flex flex-wrap gap-2">
                <UButton
                  v-if="outcome.state === 'failed' && outcome.recheck"
                  variant="outline"
                  color="neutral"
                  class="min-h-11 justify-center max-sm:w-full"
                  icon="i-lucide-search-check"
                  label="Revisar de nuevo"
                  :aria-label="`Revisar de nuevo la coincidencia con ${outcome.draft.match.customerName} de ${outcome.draft.match.branchName}`"
                  @click="recheckOf(outcome)"
                />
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
