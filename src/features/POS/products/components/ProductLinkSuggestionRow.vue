<script setup lang="ts">
/**
 * linked-products T5 (S5, S6; artboard 06 «Vincular productos existentes»; handoff 75 §6.1): one
 * proposed group. The product here, then its candidates per branch with why they match («Mismo
 * SKU», «Mismo código de barras»…) and how sure («Exacta» / «Posible»).
 *
 * Selection without checkboxes (design/system.md): the row has a 24px round mark in a 44px button
 * (`HfRowMark`); a single candidate of a branch has its own mark (include / leave out); an
 * ambiguous branch is a radio group (one per branch, never pre-picked). «No son el mismo» saves a
 * dismissal and turns into «Deshacer». A dismissed candidate is never selectable.
 */
import { computed } from 'vue'
import HfRowMark from '@/core/shared/components/selection/HfRowMark.vue'
import HfSelectionMark from '@/core/shared/components/selection/HfSelectionMark.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { LinkSuggestion, LinkSuggestionCandidate } from '../interfaces/product-links.types'
import { confidenceLabel, matchReasonLabel, rowBranches, type RowChoice } from '../utils/linkSuggestions'

export interface CandidateNotice {
  state: 'busy' | 'dismissed' | 'error' | 'undoing'
  /** Dismissal id (to undo). */
  id?: string
  text?: string
}

const props = withDefaults(
  defineProps<{
    row: LinkSuggestion
    choice?: RowChoice
    /** Tenant ids of ambiguous branches the person must choose in (after tapping the row). */
    attention?: readonly string[]
    currentBranchName: string
    /** By candidate product id. */
    notices?: Readonly<Record<string, CandidateNotice>>
    disabled?: boolean
  }>(),
  { choice: undefined, attention: () => [], notices: () => ({}), disabled: false },
)

const emit = defineEmits<{
  toggle: []
  pick: [tenantId: string, productId: string]
  dismiss: [candidate: LinkSuggestionCandidate]
  undo: [candidate: LinkSuggestionCandidate, dismissalId: string]
}>()

const branches = computed(() => rowBranches(props.row))
const selected = computed(() => Object.keys(props.choice ?? {}).length > 0)
const chosen = (tenantId: string, productId: string) => props.choice?.[tenantId] === productId

const codes = (sku: string | null, barcode: string | null) => [sku ? `SKU ${sku}` : null, barcode ?? null].filter(Boolean).join(' · ')
const hereCodes = computed(() => codes(props.row.product.sku, props.row.product.barcode) || 'Sin SKU ni código')

const notice = (candidate: LinkSuggestionCandidate) => props.notices[candidate.productId]
/** Dismissed on the server (and not undone) or here just now. */
function serverDismissal(candidate: LinkSuggestionCandidate) {
  const local = notice(candidate)
  if (local?.state === 'dismissed') return null
  return candidate.dismissed
}
const isDismissedNow = (candidate: LinkSuggestionCandidate) => notice(candidate)?.state === 'dismissed'
const blocked = (candidate: LinkSuggestionCandidate) =>
  props.disabled || candidate.dismissed !== null || isDismissedNow(candidate) || notice(candidate)?.state === 'busy'

function dismissedBy(candidate: LinkSuggestionCandidate): string {
  const mark = serverDismissal(candidate)
  if (!mark) return ''
  const who = mark.byName ? `Descartado por ${mark.byName}` : 'Descartado'
  return mark.at ? `${who} · ${formatShortDateTime(mark.at)}` : who
}

function undo(candidate: LinkSuggestionCandidate) {
  const id = notice(candidate)?.id ?? candidate.dismissed?.id
  if (id) emit('undo', candidate, id)
}

const reasonTone = (confidence: LinkSuggestionCandidate['confidence']) => (confidence === 'EXACT' ? 'success' : 'warning')
</script>

<template>
  <li
    class="link-row"
    :data-selected="selected ? 'true' : undefined"
    data-testid="link-row"
    :data-product="row.product.productId"
  >
    <div class="link-row__lead">
      <HfRowMark
        :checked="selected"
        :label="`Seleccionar ${row.product.productName}`"
        :disabled="disabled"
        @update:checked="emit('toggle')"
      />
    </div>

    <div class="link-row__body">
      <div class="link-row__here">
        <p class="link-row__branch">{{ currentBranchName }}</p>
        <p class="link-row__name">{{ row.product.productName }}</p>
        <p class="link-row__codes">{{ hereCodes }}</p>
      </div>

      <div class="link-row__others">
      <section
        v-for="branch in branches"
        :key="branch.tenantId"
        class="link-row__branch-block"
        :aria-label="`Candidatos en ${branch.branchName}`"
      >
        <template v-if="branch.ambiguous">
          <p
            class="link-row__ambiguous"
            :data-attention="attention.includes(branch.tenantId) ? 'true' : undefined"
            :role="attention.includes(branch.tenantId) ? 'alert' : undefined"
          >
            <UIcon name="i-lucide-split" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ branch.candidates.length }} productos de {{ branch.branchName }} coinciden: elige cuál es el mismo.
          </p>
        </template>

        <div
          :role="branch.ambiguous ? 'radiogroup' : undefined"
          :aria-label="branch.ambiguous ? `Cuál producto de ${branch.branchName} es el mismo` : undefined"
          class="link-row__candidates"
        >
          <div
            v-for="candidate in branch.candidates"
            :key="candidate.productId"
            class="link-candidate"
            data-testid="link-candidate"
            :data-candidate="candidate.productId"
            :data-dismissed="candidate.dismissed || isDismissedNow(candidate) ? 'true' : undefined"
          >
            <button
              v-if="branch.ambiguous"
              type="button"
              role="radio"
              class="link-candidate__mark"
              :aria-checked="chosen(branch.tenantId, candidate.productId) ? 'true' : 'false'"
              :aria-label="`${candidate.productName} de ${branch.branchName}`"
              :disabled="blocked(candidate)"
              @click="emit('pick', branch.tenantId, candidate.productId)"
            >
              <HfSelectionMark :state="chosen(branch.tenantId, candidate.productId) ? 'checked' : 'unchecked'" />
            </button>
            <HfRowMark
              v-else
              class="link-candidate__mark"
              :checked="chosen(branch.tenantId, candidate.productId)"
              :label="`Incluir ${candidate.productName} de ${branch.branchName}`"
              :disabled="blocked(candidate)"
              @update:checked="emit('pick', branch.tenantId, candidate.productId)"
            />

            <div class="min-w-0">
              <p class="link-row__branch">{{ branch.branchName }}</p>
              <p class="link-row__name">{{ candidate.productName }}</p>
              <p class="link-row__codes">{{ codes(candidate.sku, candidate.barcode) || 'Sin SKU ni código' }}</p>
              <p class="link-candidate__why">
                <span class="hf-status-badge" :data-tone="reasonTone(candidate.confidence)">
                  <span class="hf-status-badge__dot" aria-hidden="true" />{{ confidenceLabel(candidate.confidence) }}
                </span>
                <span v-for="reason in candidate.reasons" :key="reason" class="hf-status-badge" data-tone="neutral">
                  {{ matchReasonLabel(reason) }}
                </span>
              </p>
              <p v-if="candidate.groupId" class="link-row__codes">Ya está vinculado con otras sucursales: se unirá a ese grupo.</p>

              <p v-if="serverDismissal(candidate)" class="link-candidate__note">
                <UIcon name="i-lucide-ban" class="mt-px size-4 shrink-0" aria-hidden="true" />
                {{ dismissedBy(candidate) }}. No se vuelve a sugerir.
              </p>
              <p v-if="notice(candidate)?.text" class="link-candidate__note" :data-tone="notice(candidate)?.state === 'error' ? 'danger' : undefined" role="status">
                <UIcon
                  :name="notice(candidate)?.state === 'error' ? 'i-lucide-circle-alert' : 'i-lucide-circle-check'"
                  class="mt-px size-4 shrink-0"
                  aria-hidden="true"
                />
                {{ notice(candidate)?.text }}
              </p>
            </div>

            <div class="link-candidate__actions">
              <UButton
                v-if="serverDismissal(candidate) || isDismissedNow(candidate)"
                label="Deshacer"
                color="neutral"
                variant="outline"
                icon="i-lucide-undo-2"
                class="min-h-11 justify-center"
                :loading="notice(candidate)?.state === 'undoing'"
                :disabled="disabled"
                @click="undo(candidate)"
              />
              <UButton
                v-else
                label="No son el mismo"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                class="min-h-11 justify-center"
                :aria-label="`No son el mismo: ${candidate.productName} de ${branch.branchName}`"
                :loading="notice(candidate)?.state === 'busy'"
                :disabled="disabled"
                @click="emit('dismiss', candidate)"
              />
            </div>
          </div>
        </div>
      </section>
      </div>
    </div>
  </li>
</template>

<style scoped>
.link-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 4px 8px;
  padding: 12px 16px 12px 8px;
}

.link-row + .link-row {
  border-top: 1px solid var(--hf-border);
}

.link-row[data-selected='true'] {
  background: color-mix(in srgb, var(--hf-active-soft) 55%, transparent);
}

.link-row__body {
  display: grid;
  grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
  gap: 8px 24px;
  min-width: 0;
  padding-top: 10px;
}

.link-row__here {
  min-width: 0;
}

.link-row__others {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.link-row__branch {
  font-size: 12px;
  font-weight: 600;
  color: var(--hf-muted);
}

.link-row__name {
  font-weight: 600;
  color: var(--hf-heading);
  overflow-wrap: anywhere;
}

.link-row__codes {
  font-size: 13px;
  color: var(--hf-muted);
  overflow-wrap: anywhere;
}

.link-row__branch-block {
  min-width: 0;
}

.link-row__ambiguous {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 500;
  color: var(--hf-ink);
}

.link-row__ambiguous[data-attention='true'] {
  font-weight: 600;
  color: var(--hf-warning);
}

.link-row__candidates {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.link-candidate {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  align-items: start;
  gap: 4px 8px;
}

.link-candidate[data-dismissed='true'] .link-row__name {
  color: var(--hf-muted);
}

.link-candidate__mark {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--hf-radius-control);
}

button.link-candidate__mark:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: -2px;
}

button.link-candidate__mark:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.link-candidate__why {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin-top: 6px;
}

.link-candidate__note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  color: var(--hf-ink);
}

.link-candidate__note[data-tone='danger'] {
  font-weight: 500;
  color: var(--hf-danger);
}

.link-candidate__actions {
  display: flex;
  justify-content: flex-end;
}

/* Phones (390): everything stacks; the candidate's action takes its own full-width 44px line. */
@media (max-width: 767px) {
  .link-row {
    padding: 12px 12px 12px 4px;
  }

  .link-row__body {
    grid-template-columns: minmax(0, 1fr);
    padding-top: 10px;
  }

  .link-row__here {
    padding-bottom: 8px;
    border-bottom: 1px dashed var(--hf-border);
  }

  .link-candidate {
    grid-template-columns: 44px minmax(0, 1fr);
  }

  .link-candidate__actions {
    grid-column: 2;
    justify-content: stretch;
  }

  .link-candidate__actions :deep(button) {
    width: 100%;
  }
}
</style>
