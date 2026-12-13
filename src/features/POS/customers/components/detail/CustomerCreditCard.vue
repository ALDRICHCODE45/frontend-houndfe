<script setup lang="ts">
/**
 * CustomerCreditCard — «Crédito» on the customer page (handoff 72 §4 and §11 «Ficha del cliente»,
 * customer-credit T1). Shows the credit block: available credit with the limit's origin («(de la
 * sucursal)»), open debt, overdue debt in red and the note. With `canEdit` (update:CustomerCredit)
 * «Editar crédito» opens the credit fields: credit on/off (switch row), limit and days each «De la
 * sucursal» / «Propio» (segmented), and the note. «Guardar» PATCHes only what changed; a 403
 * CUSTOMER_CREDIT_FORBIDDEN is explained and nothing is saved. Rendered only when the block came.
 *
 * Linked customers T3a (handoff 76 §9.6): with `credit.shared` («Crédito compartido» on and a real link
 * group) the reading is the debt in every linked branch, the overdue of any of them and the available
 * against THIS branch's limit («Límite de esta sucursal»), plus the per-branch breakdown. Without it the
 * card is exactly as before. Editing always changes this branch's values only.
 */
import { computed, reactive, ref, shallowRef, useId } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CustomerCreditBlock, CustomerDetail } from '../../interfaces/customer.types'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useCustomerCreditEditor } from '../../composables/useCustomerCreditEditor'
import { daysLabel, describeCustomerCredit } from '../../utils/customerCredit'
import { sharedCreditView } from '../../utils/sharedCustomerMoney'
import {
  CREDIT_MODE_ITEMS,
  CREDIT_NOTE_MAX,
  creditFormErrors,
  creditPatch,
  customerCreditErrorMessage,
  initialCreditForm,
  type CreditValueMode,
  type CustomerCreditFormState,
} from '../../utils/customerCreditForm'

const props = defineProps<{
  customer: CustomerDetail
  canEdit: boolean
}>()

/** Absent without read:Sale nor read:CustomerCredit: the card then renders nothing. */
const EMPTY_CREDIT: CustomerCreditBlock = {
  enabled: false, limitCents: null, days: 0, note: null, openDebtCents: 0, overdueDebtCents: 0, availableCents: 0, source: 'BRANCH',
}
const credit = computed(() => props.customer.credit ?? EMPTY_CREDIT)

const uid = useId()
const ids = {
  heading: `${uid}-heading`,
  limitMode: `${uid}-limit-mode`,
  limit: `${uid}-limit`,
  daysMode: `${uid}-days-mode`,
  days: `${uid}-days`,
  note: `${uid}-note`,
}

const editor = useCustomerCreditEditor()
const auth = useAuthStore()
const summary = computed(() => describeCustomerCredit(credit.value))
/** Handoff 76 §9.6: `null` without `credit.shared` (the per-branch reading below stays as before). */
const shared = computed(() => sharedCreditView(credit.value, auth.currentTenant?.name || 'Esta sucursal'))
const debtText = computed(() => `Debe ${formatCentsMXN(credit.value.openDebtCents)}`)
// Live audit L1: say where the values come from when they follow the branch.
const termText = computed(() => {
  const fromBranch = props.customer.creditSettings?.creditDays === null ? ' (de la sucursal)' : ''
  return `Plazo: ${daysLabel(credit.value.days)}${fromBranch}`
})
const noLimitFromBranch = computed(
  () => credit.value.enabled && credit.value.limitCents === null && credit.value.source === 'BRANCH',
)

const editing = shallowRef(false)
const initial = shallowRef<CustomerCreditFormState | null>(null)
const form = reactive<CustomerCreditFormState>({
  enabled: true,
  limitMode: 'branch',
  limitCents: null,
  daysMode: 'branch',
  daysText: '',
  note: '',
})
const limitParseError = ref<string | null>(null)
const saveError = shallowRef<string | null>(null)

const errors = computed(() => creditFormErrors(form))
const patch = computed(() => (initial.value ? creditPatch(initial.value, form) : {}))
const valid = computed(() => !errors.value.limit && !errors.value.days && !errors.value.note && !limitParseError.value)
const canSave = computed(() => valid.value && Object.keys(patch.value).length > 0 && !editor.saving.value)

/** Editing needs the stored values (handoff 72 §4); without them «propio» and «sucursal» are unknown. */
const editable = computed(() => props.canEdit && !!props.customer.creditSettings)

function startEdit() {
  const own = props.customer.creditSettings
  if (!own) return
  const start = initialCreditForm(credit.value, own)
  initial.value = start
  Object.assign(form, start)
  limitParseError.value = null
  saveError.value = null
  editing.value = true
}

function cancel() {
  editing.value = false
  saveError.value = null
}

function asMode(value: string): CreditValueMode | null {
  return value === 'branch' || value === 'own' ? value : null
}
function onLimitMode(value: string) {
  const mode = asMode(value)
  if (mode) form.limitMode = mode
}
function onDaysMode(value: string) {
  const mode = asMode(value)
  if (mode) form.daysMode = mode
}

async function save() {
  if (!canSave.value) return
  saveError.value = null
  try {
    await editor.save(props.customer.id, patch.value)
    editing.value = false
  } catch (error) {
    saveError.value = customerCreditErrorMessage(error)
  }
}
</script>

<template>
  <section
    v-if="customer.credit"
    class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3"
    :aria-labelledby="ids.heading"
    data-testid="customer-credit"
  >
    <template v-if="shared">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="grid min-w-0 gap-1">
          <h2 :id="ids.heading" class="text-[15px] font-semibold text-(--hf-heading)">Crédito</h2>
          <div class="grid gap-0.5" data-testid="customer-credit-shared">
            <p class="flex items-center gap-1.5 text-[13px] text-(--hf-muted)">
              <UIcon name="i-lucide-link" class="size-3.5 shrink-0" aria-hidden="true" />
              {{ shared.title }}
            </p>
            <p class="flex flex-wrap items-baseline gap-x-3">
              <span class="hf-figure text-base font-semibold text-(--hf-heading)">{{ shared.debt }}</span>
              <span
                v-if="shared.overdue"
                class="hf-figure text-[13px] font-semibold text-(--hf-danger)"
                data-testid="customer-credit-shared-overdue"
              >{{ shared.overdue }}</span>
            </p>
          </div>
          <p class="text-sm text-(--hf-ink)" data-testid="customer-credit-available">
            <span class="hf-figure">{{ shared.available }}</span>
            <span v-if="shared.limitNote" class="text-(--hf-muted)"> · {{ shared.limitNote }}</span>
          </p>
          <p v-if="credit.enabled" class="text-[13px] text-(--hf-muted)">{{ shared.term }}</p>
          <p
            v-if="shared.overLimit"
            class="text-[13px] font-semibold text-(--hf-warning)"
            data-testid="customer-credit-over-limit"
          >
            <span class="hf-figure">{{ shared.overLimit }}</span>
          </p>
        </div>
        <UButton
          v-if="editable && !editing"
          type="button"
          color="neutral"
          variant="outline"
          icon="i-lucide-pencil"
          label="Editar crédito"
          class="min-h-11"
          data-testid="customer-credit-edit"
          @click="startEdit"
        />
      </div>
      <ul
        class="w-full max-w-xl divide-y divide-(--hf-border) rounded-xl border border-(--hf-border)"
        aria-label="Deuda por sucursal"
        data-testid="customer-credit-shared-list"
      >
        <li
          v-for="row in shared.rows"
          :key="row.key"
          class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-[13px]"
          data-testid="customer-credit-shared-row"
        >
          <span class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 font-medium text-(--hf-ink) [overflow-wrap:anywhere]">{{ row.name }}</span>
            <span v-if="row.here" class="hf-status-badge shrink-0" data-tone="neutral">Aquí</span>
          </span>
          <span class="ms-auto flex flex-wrap items-baseline justify-end gap-x-2">
            <span class="hf-figure font-semibold text-(--hf-heading)">{{ row.debt }}</span>
            <span v-if="row.overdue" class="hf-figure font-semibold text-(--hf-danger)">{{ row.overdue }}</span>
          </span>
        </li>
      </ul>
      <p class="text-[13px] text-(--hf-muted)">Los abonos siguen siendo por sucursal: un abono aquí paga ventas de esta sucursal.</p>
      <p v-if="credit.note" class="text-[13px] text-(--hf-ink)" data-testid="customer-credit-note-text">
        Nota: {{ credit.note }}
      </p>
    </template>
    <div v-else class="flex flex-wrap items-start justify-between gap-2">
      <div class="grid min-w-0 gap-1">
        <h2 :id="ids.heading" class="text-[15px] font-semibold text-(--hf-heading)">Crédito</h2>
        <p class="text-sm text-(--hf-ink)" data-testid="customer-credit-available">
          <span class="hf-figure">{{ summary.available }}</span>
          <span v-if="summary.source" class="text-(--hf-muted)"> {{ summary.source }}</span>
          <span v-else-if="noLimitFromBranch" class="text-(--hf-muted)"> (de la sucursal)</span>
        </p>
        <p class="flex flex-wrap gap-x-3 text-[13px] text-(--hf-muted)">
          <span class="hf-figure">{{ debtText }}</span>
          <span v-if="credit.enabled && credit.limitCents === null">{{ termText }}</span>
        </p>
        <p
          v-if="summary.overLimit"
          class="text-[13px] font-semibold text-(--hf-warning)"
          data-testid="customer-credit-over-limit"
        >
          <span class="hf-figure">{{ summary.overLimit }}</span>
        </p>
        <p
          v-if="summary.overdue"
          class="text-[13px] font-semibold text-(--hf-danger)"
          data-testid="customer-credit-overdue"
        >
          <span class="hf-figure">{{ summary.overdue }}</span>
        </p>
        <p v-if="credit.note" class="text-[13px] text-(--hf-ink)" data-testid="customer-credit-note-text">
          Nota: {{ credit.note }}
        </p>
      </div>
      <UButton
        v-if="editable && !editing"
        type="button"
        color="neutral"
        variant="outline"
        icon="i-lucide-pencil"
        label="Editar crédito"
        class="min-h-11"
        data-testid="customer-credit-edit"
        @click="startEdit"
      />
    </div>

    <form v-if="editable && editing" class="space-y-4 border-t border-(--hf-border) pt-3" data-testid="customer-credit-form" @submit.prevent="save">
      <HfSwitchRow
        v-model="form.enabled"
        test-id="customer-credit-enabled"
        label="Puede comprar a crédito"
        description="Si lo apagas, solo puede llevarse ventas pagadas completas."
      />

      <div class="space-y-1.5">
        <p :id="ids.limitMode" class="text-[13px] font-semibold text-(--hf-ink)">Límite de crédito</p>
        <HfSegmented
          data-testid="customer-credit-limit-mode"
          class="customer-credit-choices"
          :items="CREDIT_MODE_ITEMS"
          :model-value="form.limitMode"
          :labelledby="ids.limitMode"
          @update:model-value="onLimitMode"
        />
        <template v-if="form.limitMode === 'own'">
          <HfMoneyInput
            :id="ids.limit"
            v-model="form.limitCents"
            data-testid="customer-credit-limit"
            aria-label="Límite propio del cliente"
            :min-cents="0"
            :error="errors.limit"
            @validation="limitParseError = $event"
          />
        </template>
        <p v-else class="text-[13px] text-(--hf-muted)">Usa el límite de la sucursal.</p>
      </div>

      <div class="space-y-1.5">
        <p :id="ids.daysMode" class="text-[13px] font-semibold text-(--hf-ink)">Plazo de crédito</p>
        <HfSegmented
          data-testid="customer-credit-days-mode"
          class="customer-credit-choices"
          :items="CREDIT_MODE_ITEMS"
          :model-value="form.daysMode"
          :labelledby="ids.daysMode"
          @update:model-value="onDaysMode"
        />
        <div v-if="form.daysMode === 'own'" class="flex items-center gap-2">
          <UInput
            :id="ids.days"
            v-model="form.daysText"
            data-testid="customer-credit-days"
            aria-label="Plazo propio del cliente en días"
            inputmode="numeric"
            class="w-28"
            :aria-invalid="errors.days ? 'true' : undefined"
          />
          <span class="text-sm text-(--hf-muted)">días</span>
        </div>
        <p v-else class="text-[13px] text-(--hf-muted)">Usa el plazo de la sucursal.</p>
        <p v-if="errors.days" class="text-[13px] text-(--hf-danger)" role="alert">{{ errors.days }}</p>
      </div>

      <div class="space-y-1.5">
        <label :for="ids.note" class="block text-[13px] font-semibold text-(--hf-ink)">Nota de crédito (opcional)</label>
        <UTextarea
          :id="ids.note"
          v-model="form.note"
          data-testid="customer-credit-note"
          :rows="2"
          :maxlength="CREDIT_NOTE_MAX"
          placeholder="Por ejemplo: paga los viernes"
          class="w-full"
        />
        <p v-if="errors.note" class="text-[13px] text-(--hf-danger)" role="alert">{{ errors.note }}</p>
      </div>

      <p v-if="saveError" class="text-[13px] text-(--hf-danger)" role="alert" data-testid="customer-credit-error">
        {{ saveError }}
      </p>

      <!-- Live audit L10: on phones two equal 44px columns (HfSaveBar phone rule). -->
      <div class="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end" data-testid="customer-credit-actions">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          label="Cancelar"
          class="min-h-11 justify-center"
          :disabled="editor.saving.value"
          @click="cancel"
        />
        <UButton
          type="submit"
          color="primary"
          label="Guardar"
          class="min-h-11 justify-center"
          data-testid="customer-credit-save"
          :loading="editor.saving.value"
          :disabled="!canSave"
        />
      </div>
    </form>
  </section>
</template>
