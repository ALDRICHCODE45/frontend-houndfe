<script setup lang="ts">
/**
 * RefundDeductionsEditor — the deductions of one refund (handoff 74 §5.4, Log L2): each with its
 * amount, its reason, who applied it and when, then gross − deductions = net.
 *
 * Editable (the parent checked `update:SaleRefund` + `update:RefundDeduction`): a PERCENT edits its
 * percent (amount previewed half up), a MANUAL its amount and note, any can be removed, and
 * «Agregar ajuste manual» adds one (5 at most). A changed or added item asks for its own reason.
 * SHIPPING has no amount to type: the server computes it from the shipping charged.
 *
 * Contract shared with the chatbot cancellation editor so the parent can unify them later:
 * props `{gross, deductions, editable}`, emits `update:deductions` with the edited list.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { parseMoneyInput } from '@/core/shared/utils/money-input.utils'
import {
  addManualDeduction,
  deductionAmountCents,
  deductionsTotalCents,
  isDeductionChanged,
  MAX_DEDUCTIONS,
  type DeductionItemErrors,
  type EditableDeduction,
} from '../utils/deductions'
import { deductionKindLabel } from '../utils/refundView'
import { centsToAmountInput } from '../utils/settlementForm'

const props = withDefaults(
  defineProps<{
    gross: number
    deductions: readonly EditableDeduction[]
    editable: boolean
    /** Per-item messages from `validateDeductions`, by index. */
    errors?: Record<number, DeductionItemErrors>
  }>(),
  { errors: () => ({}) },
)

const emit = defineEmits<{ 'update:deductions': [deductions: EditableDeduction[]] }>()

const totalCents = computed(() => deductionsTotalCents(props.deductions, props.gross))
const netCents = computed(() => props.gross - totalCents.value)
const canAdd = computed(() => props.editable && props.deductions.length < MAX_DEDUCTIONS)

const rows = computed(() =>
  props.deductions.map((item, index) => ({
    item,
    index,
    amountCents: deductionAmountCents(item, props.gross),
    changed: isDeductionChanged(item),
    title:
      item.kind === 'PERCENT' && item.percent !== null
        ? `${deductionKindLabel(item.kind)} (${item.percent} %)`
        : deductionKindLabel(item.kind),
    applied: item.applied
      ? {
          reason: item.applied.reason,
          who: item.applied.byUser?.name ?? 'Automática',
          when: formatShortDateTime(item.applied.at),
        }
      : null,
  })),
)

function patch(index: number, change: Partial<EditableDeduction>) {
  emit(
    'update:deductions',
    props.deductions.map((item, at) => (at === index ? { ...item, ...change } : { ...item })),
  )
}

function remove(index: number) {
  emit(
    'update:deductions',
    props.deductions.filter((_, at) => at !== index).map((item) => ({ ...item })),
  )
}

function add() {
  emit('update:deductions', addManualDeduction(props.deductions))
}

function onPercent(index: number, event: Event) {
  const value = Number((event.target as HTMLInputElement).value.replace(',', '.'))
  patch(index, { percent: Number.isFinite(value) ? Math.round(value * 100) / 100 : 0 })
}

function onAmount(index: number, event: Event) {
  const parsed = parseMoneyInput((event.target as HTMLInputElement).value)
  patch(index, { amountCents: 'cents' in parsed ? parsed.cents : 0 })
}

const amountInput = (cents: number) => (cents > 0 ? centsToAmountInput(cents) : '')
const fieldId = (item: EditableDeduction, field: string) => `${item.key}-${field}`
</script>

<template>
  <section class="refund-deductions" data-testid="deductions-editor" aria-label="Deducciones">
    <p v-if="rows.length === 0" class="refund-deductions__empty">Sin deducciones: se devuelve todo lo pagado.</p>

    <ul v-else class="refund-deductions__list">
      <li
        v-for="row in rows"
        :key="row.item.key"
        class="refund-deductions__row"
        data-testid="deduction-row"
      >
        <div class="refund-deductions__line">
          <span class="refund-deductions__title">{{ row.title }}</span>
          <span class="hf-figure refund-deductions__amount">−{{ formatCentsMXN(row.amountCents) }}</span>
          <UButton
            v-if="editable"
            type="button"
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-trash-2"
            :aria-label="`Quitar ${row.title}`"
            data-testid="deduction-remove"
            @click="remove(row.index)"
          />
        </div>

        <p v-if="row.applied" class="refund-deductions__meta">
          <span v-if="row.applied.reason">{{ row.applied.reason }}</span>
          <span>{{ row.applied.who }} · {{ row.applied.when }}</span>
        </p>
        <p v-if="!editable && row.item.note" class="refund-deductions__meta">{{ row.item.note }}</p>

        <div v-if="editable && row.item.kind !== 'SHIPPING'" class="refund-deductions__fields">
          <label v-if="row.item.kind === 'PERCENT'" class="refund-deductions__field" :for="fieldId(row.item, 'percent')">
            <span>Porcentaje</span>
            <input
              :id="fieldId(row.item, 'percent')"
              class="hf-field-control refund-deductions__input hf-figure"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              data-testid="deduction-percent"
              :value="row.item.percent ?? ''"
              :aria-invalid="errors[row.index]?.amount ? 'true' : 'false'"
              @change="onPercent(row.index, $event)"
            >
          </label>
          <template v-else>
            <label class="refund-deductions__field" :for="fieldId(row.item, 'amount')">
              <span>Monto</span>
              <input
                :id="fieldId(row.item, 'amount')"
                class="hf-field-control refund-deductions__input hf-figure"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                placeholder="0.00"
                data-testid="deduction-amount"
                :value="amountInput(row.item.amountCents)"
                :aria-invalid="errors[row.index]?.amount ? 'true' : 'false'"
                @change="onAmount(row.index, $event)"
              >
            </label>
            <label class="refund-deductions__field" :for="fieldId(row.item, 'note')">
              <span>Nota (opcional)</span>
              <input
                :id="fieldId(row.item, 'note')"
                class="hf-field-control refund-deductions__input"
                type="text"
                maxlength="200"
                autocomplete="off"
                data-testid="deduction-note"
                :value="row.item.note"
                @input="patch(row.index, { note: ($event.target as HTMLInputElement).value })"
              >
            </label>
          </template>
          <p v-if="errors[row.index]?.amount" class="refund-deductions__error" role="alert">
            {{ errors[row.index]?.amount }}
          </p>
        </div>

        <label v-if="editable && row.changed" class="refund-deductions__field" :for="fieldId(row.item, 'reason')">
          <span>Motivo de esta deducción</span>
          <input
            :id="fieldId(row.item, 'reason')"
            class="hf-field-control refund-deductions__input"
            type="text"
            maxlength="500"
            autocomplete="off"
            data-testid="deduction-reason"
            :value="row.item.reason"
            :aria-invalid="errors[row.index]?.reason ? 'true' : 'false'"
            @input="patch(row.index, { reason: ($event.target as HTMLInputElement).value })"
          >
          <span v-if="errors[row.index]?.reason" class="refund-deductions__error" role="alert">
            {{ errors[row.index]?.reason }}
          </span>
        </label>
      </li>
    </ul>

    <UButton
      v-if="canAdd"
      type="button"
      color="neutral"
      variant="outline"
      icon="i-lucide-plus"
      class="refund-deductions__add"
      data-testid="deduction-add"
      @click="add"
    >
      Agregar ajuste manual
    </UButton>

    <dl class="refund-deductions__totals">
      <div>
        <dt>Pagado (bruto)</dt>
        <dd class="hf-figure">{{ formatCentsMXN(gross) }}</dd>
      </div>
      <div>
        <dt>Deducciones</dt>
        <dd class="hf-figure">{{ totalCents ? `−${formatCentsMXN(totalCents)}` : '—' }}</dd>
      </div>
      <div data-testid="deductions-net">
        <dt>Neto a devolver</dt>
        <dd class="hf-figure">{{ formatCentsMXN(Math.max(0, netCents)) }}</dd>
      </div>
    </dl>
  </section>
</template>
