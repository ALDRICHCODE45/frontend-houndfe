<script setup lang="ts">
/**
 * linked-products T4 (S4, S6; artboard 04 «¿Aplicar también en…?», 07 result states; handoff 75
 * §5, §7): the dialog of `useLinkedApply`.
 *
 * Ask: «Tus cambios en <actual>» with antes → ahora; «Dónde más aplicar» as selectable rows (round
 * mark, live count «2 de 3 sucursales»), each with its own-value warning or, when it cannot be
 * chosen, the reason in words; «Ver detalle de <sucursal>» turns single changes off for that branch
 * (switch rows; a hidden cost or an unlinked variant is listed as never applied); the stock note;
 * the preference as radio cards. Footer: «Guardar solo en <actual>» (outline) and the one primary
 * «Guardar y aplicar en N sucursales». ✕ / Esc saves nothing.
 *
 * Result: <actual> «Guardado», then each branch in words with «Reintentar en …» (FAILED),
 * «Revisar de nuevo» (CONFLICT) or, T6, «Aplicar sin el SKU / el código» (SKU_TAKEN /
 * BARCODE_TAKEN) for that branch only.
 */
import { computed, ref, useId } from 'vue'
import HfRadioCards, { type HfRadioCardItem } from '@/core/shared/components/selection/HfRadioCards.vue'
import HfSelectableRows from '@/core/shared/components/selection/HfSelectableRows.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import { LINKED_APPLY_MODES, type LinkedApplyMode } from '../interfaces/product-links.types'
import type { LinkedApplyFlow } from '../composables/useLinkedApply'
import {
  LINKED_APPLY_MODE_DESCRIPTIONS,
  LINKED_APPLY_MODE_LABELS,
  LINKED_EXCLUDE_LABELS,
  linkedTargetsFor,
  type LinkedApplyTone,
} from '../utils/linkedApply'

const props = defineProps<{ flow: LinkedApplyFlow }>()

const uid = useId()
const state = computed(() => props.flow.state)
const here = computed(() => props.flow.currentBranchName())
const expanded = ref<string[]>([])

const open = computed({
  get: () => state.value.open,
  set: (value: boolean) => {
    if (!value && state.value.phase !== 'working') {
      expanded.value = []
      props.flow.cancel()
    }
  },
})

const branchItems = computed(() =>
  state.value.rows.map((row) => ({ value: row.tenantId, label: row.name, disabled: !row.selectable })),
)
const rowOf = (tenantId: string) => state.value.rows.find((row) => row.tenantId === tenantId)!
const selectableRows = computed(() => state.value.rows.filter((row) => row.selectable))
const targetCount = computed(() => linkedTargetsFor(state.value.rows, state.value.selected, state.value.excluded).length)
const countLabel = (selected: number, total: number) => `${selected} de ${total} ${total === 1 ? 'sucursal' : 'sucursales'}`
const branchesWord = (count: number) => (count === 1 ? '1 sucursal' : `${count} sucursales`)

const intro = computed(() => {
  if (state.value.afterSave) return `${here.value} ya quedó guardado. Elige dónde más aplicarlo.`
  const others = state.value.rows.length
  return `Este producto está vinculado en ${branchesWord(others)} más. Primero se guarda ${here.value}; después se aplica en las que elijas.`
})

const primaryLabel = computed(() => {
  if (targetCount.value === 0) return 'Elige una sucursal'
  return `${state.value.applyVerb} ${branchesWord(targetCount.value)}`
})
const secondaryLabel = computed(() => (state.value.afterSave ? 'Ahora no' : `${state.value.hereVerb} ${here.value}`))

const modeItems = computed<HfRadioCardItem[]>(() =>
  LINKED_APPLY_MODES.map((mode) => ({ value: mode, label: LINKED_APPLY_MODE_LABELS[mode], description: LINKED_APPLY_MODE_DESCRIPTIONS[mode] })),
)
function setMode(value: string) {
  state.value.mode = value as LinkedApplyMode
}

function toggleDetail(tenantId: string) {
  expanded.value = expanded.value.includes(tenantId) ? expanded.value.filter((id) => id !== tenantId) : [...expanded.value, tenantId]
}
const isOn = (tenantId: string, key: string) => !(state.value.excluded[tenantId] ?? []).includes(key)

const resultSummary = computed(() => {
  const results = state.value.results
  const done = results.filter((row) => row.view.tone === 'success' && !row.view.unchanged).length
  const same = results.filter((row) => row.view.unchanged).length
  const failed = results.filter((row) => row.view.tone === 'danger').map((row) => row.name)
  const start = state.value.afterSave ? `${here.value} ya estaba guardado.` : `${here.value} quedó guardado.`
  const sameText = same > 0 ? `; ${same === 1 ? '1 ya tenía' : `${same} ya tenían`} esos mismos valores` : ''
  const failedText = failed.length > 0 ? `; ${failed.join(', ')} ${failed.length === 1 ? 'falló' : 'fallaron'}` : ''
  return `${start} Se aplicó en ${done} de ${branchesWord(results.length)}${sameText}${failedText}.`
})

const ICONS: Record<LinkedApplyTone, string> = {
  success: 'i-lucide-circle-check',
  warning: 'i-lucide-triangle-alert',
  danger: 'i-lucide-circle-x',
  neutral: 'i-lucide-circle-minus',
}
const TONE_CLASS: Record<LinkedApplyTone, string> = {
  success: 'text-[var(--hf-success)]',
  warning: 'text-[var(--hf-warning)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
}

/** An already-saved change has no «antes» of its own (images, «Revisar»): show only «Ahora». */
const showBefore = computed(() => state.value.changeRows.some((row) => row.before !== row.after))

function confirm() {
  expanded.value = []
  void props.flow.confirm()
}
function onlyHere() {
  expanded.value = []
  void props.flow.saveHereOnly()
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="state.phase === 'result' ? 'Resultado en tus sucursales' : state.title"
    :description="state.phase === 'result' ? undefined : intro"
    :dismissible="state.phase !== 'working'"
    :close="state.phase !== 'working'"
    :content="{ class: 'hf-theme hf-ui sm:max-w-2xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div data-testid="linked-apply-dialog" class="flex flex-col gap-5 text-sm">
        <!-- Result per branch -->
        <div v-if="state.phase === 'result'" class="flex flex-col gap-4" data-testid="linked-apply-results">
          <p class="text-[var(--hf-ink)]" role="status">{{ resultSummary }}</p>
          <ul class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]" aria-label="Resultado por sucursal">
            <li v-if="!state.afterSave" class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3" data-testid="linked-apply-result">
              <UIcon name="i-lucide-circle-check" class="mt-0.5 size-5 text-[var(--hf-success)]" aria-hidden="true" />
              <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                  {{ here }} <span class="hf-status-badge" data-tone="success">Guardado</span>
                </p>
                <p class="text-[13px] text-[var(--hf-muted)]">{{ state.savedHere }}.</p>
              </div>
            </li>
            <li
              v-for="row in state.results"
              :key="row.tenantId"
              class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3"
              data-testid="linked-apply-result"
              :data-tenant="row.tenantId"
            >
              <UIcon :name="ICONS[row.view.tone]" class="mt-0.5 size-5" :class="TONE_CLASS[row.view.tone]" aria-hidden="true" />
              <div class="flex min-w-0 flex-col gap-1">
                <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                  {{ row.name }} <span class="hf-status-badge" :data-tone="row.view.tone">{{ row.view.badge }}</span>
                </p>
                <p class="text-[13px] text-[var(--hf-ink)]">{{ row.view.text }}</p>
                <p v-for="note in row.view.notes" :key="note" class="flex items-start gap-1.5 text-xs font-semibold text-[var(--hf-warning)]">
                  <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                  {{ note }}
                </p>
                <div v-if="row.view.action !== 'none'" class="mt-1">
                  <UButton
                    v-if="row.view.action === 'retry'"
                    variant="outline"
                    color="neutral"
                    class="min-h-11 justify-center max-sm:w-full"
                    icon="i-lucide-refresh-cw"
                    :loading="state.busy[row.tenantId]"
                    :label="`Reintentar en ${row.name}`"
                    @click="flow.retry(row.tenantId)"
                  />
                  <UButton
                    v-else-if="row.view.action === 'exclude' && row.view.excludeField"
                    variant="outline"
                    color="neutral"
                    class="min-h-11 justify-center max-sm:w-full"
                    icon="i-lucide-list-x"
                    :loading="state.busy[row.tenantId]"
                    :label="LINKED_EXCLUDE_LABELS[row.view.excludeField]"
                    :aria-label="`${LINKED_EXCLUDE_LABELS[row.view.excludeField]} en ${row.name}`"
                    @click="flow.applyWithout(row.tenantId)"
                  />
                  <UButton
                    v-else
                    variant="outline"
                    color="neutral"
                    class="min-h-11 justify-center max-sm:w-full"
                    icon="i-lucide-search-check"
                    :loading="state.busy[row.tenantId]"
                    label="Revisar de nuevo"
                    :aria-label="`Revisar de nuevo ${row.name}`"
                    @click="flow.review(row.tenantId)"
                  />
                </div>
              </div>
            </li>
          </ul>
          <p v-if="state.notice" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-warning)]">
            <UIcon name="i-lucide-eye-off" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ state.notice }}
          </p>
          <p class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
            <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {{ here }} ya quedó guardado; lo de las otras sucursales no lo deshace. Cada cambio queda en el historial del producto de su sucursal.
          </p>
        </div>

        <!-- Ask -->
        <template v-else>
          <section class="flex flex-col gap-2" :aria-labelledby="`${uid}-changes`">
            <h3 :id="`${uid}-changes`" class="flex items-baseline justify-between gap-2 font-semibold text-[var(--hf-heading)]">
              Tus cambios en {{ here }}
              <span class="text-[13px] font-normal text-[var(--hf-muted)]">
                {{ state.changeRows.length === 1 ? '1 cambio' : `${state.changeRows.length} cambios` }}
              </span>
            </h3>
            <div class="overflow-x-auto rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]" data-testid="linked-apply-changes">
              <!-- Phones: one block per change, so a long value wraps at words instead of squeezing a
                   four-column table into 326px. -->
              <ul class="divide-y divide-[var(--hf-border)] text-[13px] sm:hidden" aria-label="Cambios">
                <li v-for="change in state.changeRows" :key="change.key" class="flex flex-col gap-0.5 px-3 py-2">
                  <span class="font-medium text-[var(--hf-heading)]">{{ change.label }}</span>
                  <span class="hf-figure break-words">
                    <template v-if="showBefore">
                      <span class="text-[var(--hf-muted)] line-through decoration-[var(--hf-border)]">{{ change.before }}</span>
                      <span class="text-[var(--hf-muted)]" aria-hidden="true"> → </span><span class="sr-only"> cambia a </span>
                    </template>
                    <span class="font-semibold text-[var(--hf-ink)]">{{ change.after }}</span>
                  </span>
                </li>
              </ul>
              <table class="w-full text-left text-[13px] max-sm:hidden">
                <thead class="bg-[var(--hf-table-head,var(--hf-surface-muted))] text-[var(--hf-muted)]">
                  <tr>
                    <th scope="col" class="px-3 py-2 font-semibold">Campo</th>
                    <template v-if="showBefore">
                      <th scope="col" class="px-3 py-2 font-semibold">Antes</th>
                      <th scope="col" class="px-3 py-2 font-semibold"><span class="sr-only">cambia a</span></th>
                    </template>
                    <th scope="col" class="px-3 py-2 font-semibold">Ahora</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--hf-border)]">
                  <tr v-for="change in state.changeRows" :key="change.key">
                    <th scope="row" class="px-3 py-2 font-medium text-[var(--hf-heading)]">{{ change.label }}</th>
                    <template v-if="showBefore">
                      <td class="hf-figure px-3 py-2 text-[var(--hf-muted)] line-through decoration-[var(--hf-border)] [overflow-wrap:anywhere]">{{ change.before }}</td>
                      <td class="px-1 py-2 text-[var(--hf-muted)]" aria-hidden="true">→</td>
                    </template>
                    <td class="hf-figure px-3 py-2 font-semibold text-[var(--hf-ink)] [overflow-wrap:anywhere]">{{ change.after }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="flex flex-col gap-2" :aria-labelledby="`${uid}-branches`">
            <h3 :id="`${uid}-branches`" class="font-semibold text-[var(--hf-heading)]">Dónde más aplicar</h3>
            <HfSelectableRows
              v-model="state.selected"
              :items="branchItems"
              :labelledby="`${uid}-branches`"
              :count-label="countLabel"
              :disabled="state.phase === 'working'"
            >
              <template #option="{ item }">
                <span class="flex min-w-0 flex-col gap-0.5" data-testid="linked-apply-branch" :data-tenant="item.value">
                  <span class="font-semibold text-[var(--hf-heading)]">{{ item.label }}</span>
                  <template v-if="rowOf(item.value).selectable">
                    <span
                      v-for="warning in rowOf(item.value).warnings"
                      :key="warning"
                      class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-warning)]"
                    >
                      <UIcon name="i-lucide-triangle-alert" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      {{ warning }}
                    </span>
                    <span v-if="rowOf(item.value).summary" class="text-[13px] text-[var(--hf-muted)]">{{ rowOf(item.value).summary }}</span>
                  </template>
                  <span v-else class="flex items-start gap-1.5 text-[13px] text-[var(--hf-muted)]">
                    <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {{ rowOf(item.value).reason }}
                  </span>
                </span>
              </template>
            </HfSelectableRows>

            <div v-if="selectableRows.length > 0" class="flex flex-col gap-2">
              <div v-for="row in selectableRows" :key="row.tenantId" class="flex flex-col gap-2">
                <UButton
                  variant="ghost"
                  color="neutral"
                  class="min-h-11 self-start"
                  :icon="expanded.includes(row.tenantId) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                  :label="`Ver detalle de ${row.name}`"
                  :aria-expanded="expanded.includes(row.tenantId)"
                  :aria-controls="`${uid}-detail-${row.tenantId}`"
                  :disabled="state.phase === 'working'"
                  @click="toggleDetail(row.tenantId)"
                />
                <div
                  v-if="expanded.includes(row.tenantId)"
                  :id="`${uid}-detail-${row.tenantId}`"
                  class="flex flex-col gap-2 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-surface-muted)] p-3"
                  :data-testid="`linked-apply-detail-${row.tenantId}`"
                >
                  <p class="text-[13px] text-[var(--hf-muted)]">
                    Elige qué cambios se aplican en {{ row.name }}. Si uno no se puede aplicar, no se cambia nada en {{ row.name }}.
                  </p>
                  <div v-for="key in row.keys" :key="key.key" :data-key="key.key">
                    <HfSwitchRow
                      v-if="key.toggleable"
                      :model-value="isOn(row.tenantId, key.key)"
                      :label="key.label"
                      :description="key.text"
                      on-label="Se aplica"
                      off-label="No se aplica"
                      :disabled="state.phase === 'working' || !state.selected.includes(row.tenantId)"
                      :disabled-reason="state.selected.includes(row.tenantId) ? undefined : `Elige ${row.name} para aplicar sus cambios.`"
                      @update:model-value="flow.toggleKey(row.tenantId, key.key)"
                    />
                    <p v-else class="flex items-start gap-1.5 px-1 py-2 text-[13px] text-[var(--hf-muted)]">
                      <UIcon name="i-lucide-eye-off" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span><span class="font-medium text-[var(--hf-ink)]">{{ key.label }}</span> · {{ key.text }}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <p class="flex items-start gap-1.5 rounded-[var(--hf-radius-control)] bg-[var(--hf-surface-muted)] p-3 text-[13px] text-[var(--hf-ink)]">
            <UIcon name="i-lucide-package" class="mt-0.5 size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
            El stock no cambia. Cada sucursal conserva el suyo; esto solo copia los cambios de arriba.
          </p>
          <p v-if="state.notice" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-warning)]">
            <UIcon name="i-lucide-eye-off" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ state.notice }}
          </p>

          <section class="flex flex-col gap-2" :aria-labelledby="`${uid}-mode`" data-testid="linked-apply-preference">
            <h3 :id="`${uid}-mode`" class="font-semibold text-[var(--hf-heading)]">Cuando guardes un producto vinculado</h3>
            <HfRadioCards
              :model-value="state.mode"
              :items="modeItems"
              :labelledby="`${uid}-mode`"
              :disabled="state.phase === 'working'"
              @update:model-value="setMode"
            />
            <p class="text-xs text-[var(--hf-muted)]">
              Es tu preferencia: te sigue en todas tus sucursales y dispositivos. Se guarda al confirmar. Sin preguntar, igual te avisamos qué sucursal se omitió.
            </p>
          </section>
        </template>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <template v-if="state.phase === 'result'">
          <UButton label="Listo" color="primary" class="hf-primary-control justify-center" @click="flow.close()" />
        </template>
        <template v-else>
          <UButton
            :label="secondaryLabel"
            color="neutral"
            variant="outline"
            class="justify-center"
            :disabled="state.phase === 'working'"
            data-testid="linked-apply-only-here"
            @click="onlyHere"
          />
          <UButton
            :label="primaryLabel"
            color="primary"
            class="hf-primary-control justify-center"
            :disabled="targetCount === 0"
            :loading="state.phase === 'working'"
            data-testid="linked-apply-confirm"
            @click="confirm"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
