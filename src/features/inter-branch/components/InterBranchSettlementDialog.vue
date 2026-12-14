<script setup lang="ts">
/**
 * InterBranchSettlementDialog — «Registrar liquidación» (handoff 76 §9.8, linked-customers T3a).
 *
 * Records that the debtor paid the creditor. It moves no cash and no store credit, and the dialog says
 * so before the button. The amount starts at the whole net and cannot pass it (the server also refuses
 * with 422 SETTLEMENT_EXCEEDS_BALANCE, said in words in the right direction). Optional note ≤ 500.
 * L13-F2: after that 422 the dialog takes the server's current net (`netCents`): the debt line,
 * «Hasta $…» and the cap follow it, and with nothing owed the submit stays off.
 */
import { computed, ref, useId, watch } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { InterBranchBalance, InterBranchSettlementResult } from '../interfaces/interBranch.types'
import {
  SETTLEMENT_NOTE_MAX,
  settlementAmountError,
  settlementDialogCopy,
  settlementErrorMessage,
  settlementExceededNet,
} from '../utils/interBranchCopy'

const props = defineProps<{
  balance: InterBranchBalance
  saving: boolean
  settle: (payload: { debtorTenantId: string; creditorTenantId: string; amountCents: number; note?: string }) => Promise<InterBranchSettlementResult>
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ settled: [amountCents: number, result: InterBranchSettlementResult] }>()

const uid = useId()
const ids = { amount: `${uid}-amount`, note: `${uid}-note`, hint: `${uid}-hint` }
// The net the dialog trusts: the list's, until a 422 says what is owed today.
const serverNet = ref<number | null>(null)
const current = computed<InterBranchBalance>(() =>
  serverNet.value === null ? props.balance : { ...props.balance, netCents: serverNet.value },
)
const copy = computed(() => settlementDialogCopy(current.value))
const amountCents = ref<number | null>(props.balance.netCents)
const note = ref('')
const parseError = ref<string | null>(null)
const touched = ref(false)
const saveError = ref<string | null>(null)

watch(
  () => props.balance,
  (balance) => {
    serverNet.value = null
    amountCents.value = balance.netCents
    note.value = ''
    touched.value = false
    saveError.value = null
  },
)

const amountError = computed(() => settlementAmountError(amountCents.value, current.value))
const shownAmountError = computed(() => (touched.value || amountCents.value !== current.value.netCents ? amountError.value : null))
const canSubmit = computed(
  () =>
    current.value.netCents > 0 &&
    !amountError.value &&
    !parseError.value &&
    !props.saving &&
    note.value.trim().length <= SETTLEMENT_NOTE_MAX,
)

async function submit() {
  touched.value = true
  if (!canSubmit.value || amountCents.value === null) return
  saveError.value = null
  const amount = amountCents.value
  try {
    const result = await props.settle({
      debtorTenantId: props.balance.debtor.tenantId,
      creditorTenantId: props.balance.creditor.tenantId,
      amountCents: amount,
      note: note.value,
    })
    emit('settled', amount, result)
    open.value = false
  } catch (error) {
    saveError.value = settlementErrorMessage(error, props.balance)
    const net = settlementExceededNet(error)
    if (net !== null) serverNet.value = net
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="copy.title"
    :description="copy.question"
    :dismissible="!saving"
    :close="saving ? false : { class: 'size-11 justify-center' }"
    :content="{ class: 'hf-theme hf-ui sm:max-w-lg' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <form class="grid gap-4" data-testid="inter-branch-settle-dialog" @submit.prevent="submit">
        <p class="hf-figure rounded-xl border border-(--hf-border) bg-(--hf-page) px-3 py-2.5 text-sm font-medium text-(--hf-heading)">
          {{ copy.owes }}
        </p>

        <div class="grid gap-1.5">
          <label :for="ids.amount" class="text-[13px] font-semibold text-(--hf-ink)">Monto que se pagó</label>
          <HfMoneyInput
            :id="ids.amount"
            v-model="amountCents"
            data-testid="inter-branch-settle-amount"
            :min-cents="0"
            :error="shownAmountError"
            :aria-describedby="shownAmountError ? undefined : ids.hint"
            @validation="parseError = $event"
            @blur="touched = true"
          />
          <p v-if="!shownAmountError" :id="ids.hint" class="hf-figure text-[13px] text-(--hf-muted)">
            Hasta {{ formatCentsMXN(current.netCents) }}.
          </p>
        </div>

        <div class="grid gap-1.5">
          <label :for="ids.note" class="text-[13px] font-semibold text-(--hf-ink)">
            Nota <span class="font-normal text-(--hf-muted)">(opcional)</span>
          </label>
          <UTextarea
            :id="ids.note"
            v-model="note"
            data-testid="inter-branch-settle-note"
            :rows="2"
            :maxlength="SETTLEMENT_NOTE_MAX"
            placeholder="Por ejemplo: transferencia del 12 dic"
            class="w-full"
          />
        </div>

        <p class="flex items-start gap-2 text-[13px] text-(--hf-ink)">
          <UIcon name="i-lucide-info" class="mt-0.5 size-4 shrink-0 text-(--hf-active)" aria-hidden="true" />
          <span>{{ copy.recordOnly }}</span>
        </p>

        <p
          v-if="saveError"
          class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
          role="alert"
          data-testid="inter-branch-settle-error"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{{ saveError }}</span>
        </p>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="saving" @click="open = false" />
        <UButton
          label="Registrar liquidación"
          color="primary"
          class="hf-primary-control justify-center"
          data-testid="inter-branch-settle-submit"
          :loading="saving"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
