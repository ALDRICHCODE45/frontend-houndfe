<script setup lang="ts">
/**
 * CancellationRulesCard — «Cancelaciones y reembolsos» of the branch (handoff 74 §2, bot-cancellations
 * T2). Whether a paid order the customer cancels on WhatsApp is cancelled at once or waits for the
 * team's approval (always, or from a paid amount on, inclusive), how often the team is reminded while
 * it is pending (owner S4: it repeats until resolved), and the deduction the branch computes on every
 * cancellation (owner S4). Segmented radio groups, never checkboxes. «Guardar» sends only the changed
 * keys plus the saved manager threshold (the PUT needs it); going back to the saved values disables it.
 * A field error shows once the field was touched (typed in or left) or a save was tried, never just
 * because an option was picked (live check Norte #4); a save with an error sends nothing.
 * Without `update:PosSettings` it is read-only.
 */
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import {
  BOT_CANCEL_MODES,
  REFUND_DEDUCTION_TYPES,
  type BotCancelMode,
  type PosSettings,
  type PosSettingsPutBody,
  type RefundDeductionType,
} from '../interfaces/pos-settings.types'
import {
  BOT_CANCEL_MODE_ITEMS,
  BOT_CANCEL_SCOPE_NOTE,
  DEDUCTION_SCOPE_NOTE,
  DEDUCTION_TYPE_ITEMS,
  REMINDER_HOURS_OFF_REASON,
  botCancelModeHelp,
  cancellationChanges,
  cancellationFieldErrors,
  cancellationSaveError,
  type CancellationFieldErrors,
  deductionHelp,
  formatPercent,
  validateCancellationDraft,
} from '../utils/cancellationRules'
import '../styles/pos-settings-choices.css'

const props = defineProps<{
  settings: PosSettings
  canUpdate: boolean
  saving: boolean
  save: (body: PosSettingsPutBody) => Promise<unknown>
}>()

// The three labels are long: below sm each group stacks one per row so every label reads whole.
const isPhone = useBreakpoints(breakpointsTailwind).smaller('sm')
const choiceColumns = computed(() => (isPhone.value ? 1 : 3))

const uid = useId()
const ids = {
  mode: `${uid}-mode`,
  threshold: `${uid}-threshold`,
  hours: `${uid}-hours`,
  deduction: `${uid}-deduction`,
  percent: `${uid}-percent`,
}

const mode = shallowRef<BotCancelMode>('INSTANT')
const thresholdCents = shallowRef<number | null>(null)
const thresholdParseError = shallowRef<string | null>(null)
const reminderHoursText = shallowRef('')
const deductionType = shallowRef<RefundDeductionType>('NONE')
const percentText = shallowRef('')
const saveState = shallowRef<'idle' | 'saved' | 'error'>('idle')
const saveError = shallowRef('')
/** L3 field errors of the last 400, shown under each field until the form changes. */
const serverErrors = shallowRef<CancellationFieldErrors>({})
/** Fields typed in or left, and whether a save was tried: only then a local error shows. */
const touched = ref({ threshold: false, hours: false, percent: false })
const tried = shallowRef(false)
function touch(field: keyof typeof touched.value) {
  touched.value = { ...touched.value, [field]: true }
}

function loadSaved(saved: PosSettings) {
  mode.value = saved.botCancelMode
  thresholdCents.value = saved.botCancelApprovalThresholdCents
  thresholdParseError.value = null
  reminderHoursText.value = String(saved.botCancelApprovalReminderHours)
  deductionType.value = saved.refundDeductionPolicy.type
  percentText.value = formatPercent(saved.refundDeductionPolicy.percent)
  touched.value = { threshold: false, hours: false, percent: false }
  tried.value = false
}

// Only these keys reload the form: saving another card never drops unsaved edits here.
watch(
  () => {
    const s = props.settings
    return [
      s.botCancelMode,
      s.botCancelApprovalThresholdCents,
      s.botCancelApprovalReminderHours,
      s.refundDeductionPolicy.type,
      s.refundDeductionPolicy.percent,
    ].join('|')
  },
  () => loadSaved(props.settings),
  { immediate: true },
)
watch(thresholdCents, () => touch('threshold'))
watch(reminderHoursText, () => touch('hours'))
watch(percentText, () => touch('percent'))
watch([mode, thresholdCents, reminderHoursText, deductionType, percentText], () => {
  if (saveState.value !== 'idle') saveState.value = 'idle'
  serverErrors.value = {}
})

const draft = computed(() => ({
  mode: mode.value,
  thresholdCents: thresholdCents.value,
  reminderHoursText: reminderHoursText.value,
  deductionType: deductionType.value,
  percentText: percentText.value,
}))
const localErrors = computed(() => validateCancellationDraft(draft.value))
/** Local checks first; a server field error shows where nothing local is wrong. */
const shown = (field: keyof typeof touched.value, error: string | null) =>
  tried.value || touched.value[field] ? error : null
const errors = computed(() => ({
  thresholdError: shown('threshold', localErrors.value.thresholdError) ?? serverErrors.value.thresholdError ?? null,
  reminderHoursError: shown('hours', localErrors.value.reminderHoursError) ?? serverErrors.value.reminderHoursError ?? null,
  percentError: shown('percent', localErrors.value.percentError) ?? serverErrors.value.percentError ?? null,
}))
const showsThreshold = computed(() => mode.value === 'APPROVAL_ABOVE_THRESHOLD')
const remindsTeam = computed(() => mode.value !== 'INSTANT')
const showsPercent = computed(() => deductionType.value === 'PERCENT')
const valid = computed(
  () =>
    !localErrors.value.thresholdError &&
    !localErrors.value.reminderHoursError &&
    !localErrors.value.percentError &&
    !(showsThreshold.value && thresholdParseError.value),
)
const changes = computed(() => cancellationChanges(props.settings, draft.value))
const changed = computed(() => Object.keys(changes.value).length > 0)
/** Enabled with any change: a save with an error shows the errors instead of sending (Norte #4). */
const canSave = computed(() => props.canUpdate && changed.value && !props.saving)

function onMode(value: string) {
  const match = BOT_CANCEL_MODES.find((option) => option === value)
  if (match) mode.value = match
}
function onDeduction(value: string) {
  const match = REFUND_DEDUCTION_TYPES.find((option) => option === value)
  if (match) deductionType.value = match
}

async function onSave() {
  if (!canSave.value) return
  tried.value = true
  if (!valid.value) return
  try {
    await props.save({
      manualPriceManagerApprovalPercent: props.settings.manualPriceManagerApprovalPercent,
      ...changes.value,
    })
    saveState.value = 'saved'
  } catch (err) {
    serverErrors.value = cancellationFieldErrors(err) ?? {}
    saveError.value = cancellationSaveError(err)
    saveState.value = 'error'
  }
}
</script>

<template>
  <HfSectionCard title="Cancelaciones y reembolsos" :heading-level="2" data-testid="pos-cancel-rules">
    <form class="space-y-6" @submit.prevent="onSave">
      <div class="space-y-2">
        <p :id="ids.mode" class="text-[13px] font-semibold text-(--hf-ink)">
          Cuando el cliente cancela por WhatsApp un pedido ya pagado
        </p>
        <HfSegmented
          data-testid="pos-cancel-mode"
          class="pos-settings-choices"
          :columns="choiceColumns"
          :items="BOT_CANCEL_MODE_ITEMS"
          :model-value="mode"
          :labelledby="ids.mode"
          :disabled="!canUpdate"
          @update:model-value="onMode"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-cancel-mode-help">{{ botCancelModeHelp(mode) }}</p>
        <p class="text-[13px] text-(--hf-muted)">{{ BOT_CANCEL_SCOPE_NOTE }}</p>
      </div>

      <div v-if="showsThreshold" class="space-y-1.5" @focusout="touch('threshold')">
        <label :for="ids.threshold" class="block text-[13px] font-semibold text-(--hf-ink)">
          Monto pagado desde el que se pide aprobación
        </label>
        <HfMoneyInput
          :id="ids.threshold"
          v-model="thresholdCents"
          data-testid="pos-cancel-threshold"
          class="w-full sm:w-48"
          :min-cents="0"
          :disabled="!canUpdate"
          :error="errors.thresholdError"
          @validation="thresholdParseError = $event"
        />
        <p v-if="!errors.thresholdError" class="text-[13px] text-(--hf-muted)">
          Incluye el monto exacto: si el cliente pagó este monto o más, se pide aprobación.
        </p>
      </div>

      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-(--hf-ink)">
          <label :for="ids.hours">Recordar al equipo cada</label>
          <UInput
            :id="ids.hours"
            v-model="reminderHoursText"
            data-testid="pos-cancel-reminder-hours"
            inputmode="numeric"
            class="w-20"
            :disabled="!canUpdate || !remindsTeam"
            :aria-invalid="remindsTeam && errors.reminderHoursError ? 'true' : undefined"
            :aria-describedby="`${ids.hours}-hint`"
          />
          <span>horas mientras siga pendiente</span>
        </div>
        <p
          v-if="!remindsTeam"
          :id="`${ids.hours}-hint`"
          class="flex items-center gap-1 text-[13px] text-(--hf-muted)"
          data-testid="pos-cancel-reminder-off"
        ><UIcon name="i-lucide-lock" class="size-3.5 shrink-0" aria-hidden="true" />{{ REMINDER_HOURS_OFF_REASON }}</p>
        <p v-else-if="errors.reminderHoursError" :id="`${ids.hours}-hint`" class="text-[13px] text-(--hf-danger)" role="alert">
          {{ errors.reminderHoursError }}
        </p>
        <p v-else :id="`${ids.hours}-hint`" class="text-[13px] text-(--hf-muted)">
          De 1 a 168 horas (una semana). El aviso al equipo se repite hasta que alguien apruebe o rechace; al cliente
          se le avisa una sola vez que sigue en revisión.
        </p>
      </div>

      <div class="space-y-2">
        <p :id="ids.deduction" class="text-[13px] font-semibold text-(--hf-ink)">Al reembolsar</p>
        <HfSegmented
          data-testid="pos-cancel-deduction"
          class="pos-settings-choices"
          :columns="choiceColumns"
          :items="DEDUCTION_TYPE_ITEMS"
          :model-value="deductionType"
          :labelledby="ids.deduction"
          :disabled="!canUpdate"
          @update:model-value="onDeduction"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-cancel-deduction-help">{{ deductionHelp(deductionType) }}</p>
      </div>

      <div v-if="showsPercent" class="space-y-1.5" @focusout="touch('percent')">
        <label :for="ids.percent" class="block text-[13px] font-semibold text-(--hf-ink)">Porcentaje a descontar</label>
        <div class="flex items-center gap-2">
          <UInput
            :id="ids.percent"
            v-model="percentText"
            data-testid="pos-cancel-percent"
            inputmode="decimal"
            class="w-28"
            :disabled="!canUpdate"
            :aria-invalid="errors.percentError ? 'true' : undefined"
            :aria-describedby="`${ids.percent}-hint`"
          />
          <span class="text-sm text-(--hf-muted)" aria-hidden="true">%</span>
        </div>
        <p v-if="errors.percentError" :id="`${ids.percent}-hint`" class="text-[13px] text-(--hf-danger)" role="alert">
          {{ errors.percentError }}
        </p>
        <p v-else :id="`${ids.percent}-hint`" class="text-[13px] text-(--hf-muted)">De 0.01 a 100 %, sobre lo pagado.</p>
      </div>

      <p class="text-[13px] text-(--hf-muted)" data-testid="pos-cancel-deduction-note">{{ DEDUCTION_SCOPE_NOTE }}</p>

      <p v-if="!canUpdate" class="text-[13px] text-(--hf-muted)">
        Solo lectura: para cambiarlo se necesita el permiso «Editar ajustes del punto de venta».
      </p>

      <div v-else class="flex flex-wrap items-center justify-end gap-3">
        <span v-if="saveState === 'saved'" class="text-[13px] text-(--hf-success)" role="status">Guardado</span>
        <span v-else-if="saveState === 'error'" class="text-[13px] text-(--hf-danger)" role="alert">{{ saveError }}</span>
        <UButton
          type="submit"
          color="primary"
          label="Guardar"
          data-testid="pos-cancel-save"
          class="min-h-11"
          :loading="saving"
          :disabled="!canSave"
        />
      </div>
    </form>
  </HfSectionCard>
</template>
