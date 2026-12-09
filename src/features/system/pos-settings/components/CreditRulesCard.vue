<script setup lang="ts">
/**
 * CreditRulesCard — «Crédito a clientes» of the branch (handoff 72 §2, customer-credit T1). Sits
 * next to the «Inventario» card. Days, default limit (empty = no limit), the two policies as
 * segmented radio groups with a plain explanation, the reminders switch («Requiere la plantilla de
 * WhatsApp aprobada») and the reminder days. «Guardar» sends the six credit keys plus the saved
 * threshold (the PUT needs it); a policy is never sent as `null`. Going back to the saved values
 * disables it again. Without `update:PosSettings` it is read-only.
 */
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import {
  CREDIT_OVERDUE_POLICIES,
  CREDIT_OVER_LIMIT_POLICIES,
  type CreditOverduePolicy,
  type CreditOverLimitPolicy,
  type PosSettings,
  type PosSettingsPutBody,
} from '../interfaces/pos-settings.types'
import {
  CREDIT_PIN_NOTE,
  CREDIT_SCOPE_NOTE,
  REMINDER_OFFSETS_OFF_REASON,
  OVERDUE_POLICY_ITEMS,
  OVER_LIMIT_POLICY_ITEMS,
  formatReminderOffsets,
  overdueHelp,
  overLimitHelp,
  parseCreditDaysInput,
  parseReminderOffsetsInput,
} from '../utils/creditRules'
import '../styles/pos-settings-choices.css'

const props = defineProps<{
  settings: PosSettings
  canUpdate: boolean
  saving: boolean
  save: (body: PosSettingsPutBody) => Promise<unknown>
}>()

// Live audit H3: below sm the 4-option groups stack 2×2 so every label reads whole.
const isPhone = useBreakpoints(breakpointsTailwind).smaller('sm')
const policyColumns = computed(() => (isPhone.value ? 2 : 4))

const uid = useId()
const ids = {
  days: `${uid}-days`,
  limit: `${uid}-limit`,
  overLimit: `${uid}-over-limit`,
  overdue: `${uid}-overdue`,
  offsets: `${uid}-offsets`,
}

const daysText = shallowRef('')
const limitCents = shallowRef<number | null>(null)
const limitError = shallowRef<string | null>(null)
const overLimit = shallowRef<CreditOverLimitPolicy>('WARN')
const overdue = shallowRef<CreditOverduePolicy>('OFF')
const reminders = shallowRef(false)
const offsetsText = shallowRef('')
const saveState = ref<'idle' | 'saved' | 'error'>('idle')

function loadSaved(saved: PosSettings) {
  daysText.value = String(saved.defaultCreditDays)
  limitCents.value = saved.defaultCreditLimitCents
  limitError.value = null
  overLimit.value = saved.creditOverLimitPolicy
  overdue.value = saved.creditOverduePolicy
  reminders.value = saved.creditRemindersEnabled
  offsetsText.value = formatReminderOffsets(saved.creditReminderOffsetsDays)
}

// Only the credit keys reload the form: saving another card never drops unsaved credit edits.
watch(
  () => {
    const s = props.settings
    return [
      s.defaultCreditDays,
      s.defaultCreditLimitCents,
      s.creditOverLimitPolicy,
      s.creditOverduePolicy,
      s.creditRemindersEnabled,
      formatReminderOffsets(s.creditReminderOffsetsDays),
    ].join('|')
  },
  () => loadSaved(props.settings),
  { immediate: true },
)
watch([daysText, limitCents, overLimit, overdue, reminders, offsetsText], () => {
  if (saveState.value !== 'idle') saveState.value = 'idle'
})

const days = computed(() => parseCreditDaysInput(daysText.value))
const offsets = computed(() => parseReminderOffsetsInput(offsetsText.value))
const daysError = computed(() => ('error' in days.value ? days.value.error : null))
const offsetsError = computed(() => ('error' in offsets.value ? offsets.value.error : null))
const valid = computed(() => !daysError.value && !offsetsError.value && !limitError.value)

const sameList = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, index) => value === b[index])

const changed = computed(() => {
  const saved = props.settings
  return (
    ('value' in days.value && days.value.value !== saved.defaultCreditDays) ||
    limitCents.value !== saved.defaultCreditLimitCents ||
    overLimit.value !== saved.creditOverLimitPolicy ||
    overdue.value !== saved.creditOverduePolicy ||
    reminders.value !== saved.creditRemindersEnabled ||
    ('value' in offsets.value && !sameList(offsets.value.value, saved.creditReminderOffsetsDays))
  )
})
const canSave = computed(() => props.canUpdate && valid.value && changed.value && !props.saving)
const asksPin = computed(() => overLimit.value === 'ALLOW_WITH_PIN' || overdue.value === 'ALLOW_WITH_PIN')

function onOverLimit(value: string) {
  const match = CREDIT_OVER_LIMIT_POLICIES.find((policy) => policy === value)
  if (match) overLimit.value = match
}
function onOverdue(value: string) {
  const match = CREDIT_OVERDUE_POLICIES.find((policy) => policy === value)
  if (match) overdue.value = match
}

async function onSave() {
  if (!canSave.value || !('value' in days.value) || !('value' in offsets.value)) return
  try {
    await props.save({
      manualPriceManagerApprovalPercent: props.settings.manualPriceManagerApprovalPercent,
      defaultCreditDays: days.value.value,
      defaultCreditLimitCents: limitCents.value,
      creditOverLimitPolicy: overLimit.value,
      creditOverduePolicy: overdue.value,
      creditRemindersEnabled: reminders.value,
      creditReminderOffsetsDays: offsets.value.value,
    })
    saveState.value = 'saved'
  } catch {
    saveState.value = 'error'
  }
}
</script>

<template>
  <HfSectionCard title="Crédito a clientes" :heading-level="2" data-testid="pos-credit-rules">
    <form class="space-y-6" @submit.prevent="onSave">
      <p class="text-[13px] text-(--hf-muted)">{{ CREDIT_SCOPE_NOTE }}</p>

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label :for="ids.days" class="block text-[13px] font-semibold text-(--hf-ink)">Plazo de crédito (días)</label>
          <UInput
            :id="ids.days"
            v-model="daysText"
            data-testid="pos-credit-days"
            inputmode="numeric"
            class="w-28"
            :disabled="!canUpdate"
            :aria-invalid="daysError ? 'true' : undefined"
            :aria-describedby="`${ids.days}-hint`"
          />
          <p v-if="daysError" :id="`${ids.days}-hint`" class="text-[13px] text-(--hf-danger)" role="alert">{{ daysError }}</p>
          <p v-else :id="`${ids.days}-hint`" class="text-[13px] text-(--hf-muted)">
            La deuda vence esos días después del cobro, salvo que el cliente tenga su propio plazo.
          </p>
        </div>

        <div class="space-y-1.5">
          <label :for="ids.limit" class="block text-[13px] font-semibold text-(--hf-ink)">
            Límite de crédito por defecto (vacío = sin límite)
          </label>
          <HfMoneyInput
            :id="ids.limit"
            v-model="limitCents"
            data-testid="pos-credit-limit"
            placeholder="Sin límite"
            :min-cents="0"
            :disabled="!canUpdate"
            @validation="limitError = $event"
          />
        </div>
      </div>

      <div class="space-y-2">
        <p :id="ids.overLimit" class="text-[13px] font-semibold text-(--hf-ink)">Si se pasa del límite</p>
        <HfSegmented
          data-testid="pos-credit-over-limit"
          class="pos-settings-choices"
          :columns="policyColumns"
          :items="OVER_LIMIT_POLICY_ITEMS"
          :model-value="overLimit"
          :labelledby="ids.overLimit"
          :disabled="!canUpdate"
          @update:model-value="onOverLimit"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-credit-over-limit-help">{{ overLimitHelp(overLimit) }}</p>
      </div>

      <div class="space-y-2">
        <p :id="ids.overdue" class="text-[13px] font-semibold text-(--hf-ink)">Si tiene deuda vencida</p>
        <HfSegmented
          data-testid="pos-credit-overdue"
          class="pos-settings-choices"
          :columns="policyColumns"
          :items="OVERDUE_POLICY_ITEMS"
          :model-value="overdue"
          :labelledby="ids.overdue"
          :disabled="!canUpdate"
          @update:model-value="onOverdue"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-credit-overdue-help">{{ overdueHelp(overdue) }}</p>
      </div>

      <!-- Live audit L4: the approver note covers both groups, so it sits after both. -->
      <p v-if="asksPin" class="text-[13px] text-(--hf-muted)" data-testid="pos-credit-pin-note">{{ CREDIT_PIN_NOTE }}</p>

      <div class="space-y-3">
        <HfSwitchRow
          v-model="reminders"
          test-id="pos-credit-reminders"
          label="Recordar la deuda al cliente por WhatsApp"
          description="Requiere la plantilla de WhatsApp aprobada."
          :disabled="!canUpdate"
        />
        <div class="space-y-1.5">
          <label :for="ids.offsets" class="block text-[13px] font-semibold text-(--hf-ink)">
            Días del recordatorio (antes del vencimiento con signo menos)
          </label>
          <UInput
            :id="ids.offsets"
            v-model="offsetsText"
            data-testid="pos-credit-offsets"
            placeholder="Ningún recordatorio"
            class="w-full sm:w-64"
            :disabled="!canUpdate || !reminders"
            :aria-invalid="offsetsError ? 'true' : undefined"
            :aria-describedby="`${ids.offsets}-hint`"
          />
          <p
            v-if="!reminders"
            :id="`${ids.offsets}-hint`"
            class="flex items-center gap-1 text-[13px] text-(--hf-muted)"
            data-testid="pos-credit-offsets-off"
          ><UIcon name="i-lucide-lock" class="size-3.5 shrink-0" aria-hidden="true" />{{ REMINDER_OFFSETS_OFF_REASON }}</p>
          <p v-else-if="offsetsError" :id="`${ids.offsets}-hint`" class="text-[13px] text-(--hf-danger)" role="alert">
            {{ offsetsError }}
          </p>
          <p v-else :id="`${ids.offsets}-hint`" class="text-[13px] text-(--hf-muted)">
            Con -3, 0, 7 se recuerda 3 días antes, el día que vence y 7 días después. Déjalo vacío para no recordar.
          </p>
        </div>
      </div>

      <p v-if="!canUpdate" class="text-[13px] text-(--hf-muted)">
        Solo lectura: para cambiarlo se necesita el permiso «Editar ajustes del punto de venta».
      </p>

      <div v-else class="flex flex-wrap items-center justify-end gap-3">
        <span v-if="saveState === 'saved'" class="text-[13px] text-(--hf-success)" role="status">Guardado</span>
        <span v-else-if="saveState === 'error'" class="text-[13px] text-(--hf-danger)" role="alert">
          No se pudo guardar. Intenta de nuevo.
        </span>
        <UButton
          type="submit"
          color="primary"
          label="Guardar"
          data-testid="pos-credit-save"
          class="min-h-11"
          :loading="saving"
          :disabled="!canSave"
        />
      </div>
    </form>
  </HfSectionCard>
</template>
