<script setup lang="ts">
/**
 * DeductionsEditor — the deductions of a refund (handoff 74 §1, §5.4, L2): the paid amount, each
 * deduction, the total and the net, which never goes below 0.
 *
 * `editable` (the caller decides it with `update:RefundDeduction`) lets the user change an amount (a
 * percent for a percent deduction), remove one or add a manual one; each changed or added item asks
 * for its reason. Without it the list is read-only. Every edit emits `change` with the edited list.
 *
 * Reusable: no chatbot imports (the refunds screen and the POS cancel dialog will use it too).
 */
import { computed, ref, useId, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import {
  DEDUCTION_REASON_MAX,
  DEDUCTIONS_MAX,
  deductionLabel,
  evaluateRows,
  minusMoney,
  newManualRow,
  rowAmountCents,
  rowNeedsReason,
  rowsFrom,
  type Deduction,
  type DeductionRow,
  type DeductionsEditResult,
} from './deductions'

const props = withDefaults(
  defineProps<{
    /** What was paid, in cents. */
    gross: number
    /** The starting list (the expected deductions). A new list resets the edits. */
    deductions: readonly Deduction[]
    editable: boolean
    /** Show the field errors (after a submit attempt). */
    showErrors?: boolean
    disabled?: boolean
    /** A server rejection of the whole list (400/422), shown under it. */
    serverError?: string
  }>(),
  { showErrors: false, disabled: false, serverError: undefined },
)
const emit = defineEmits<{ change: [result: DeductionsEditResult] }>()

const uid = useId()
const rows = ref<DeductionRow[]>(rowsFrom(props.deductions))
const initialCount = ref(props.deductions.length)

watch(
  () => JSON.stringify(props.deductions),
  () => {
    rows.value = rowsFrom(props.deductions)
    initialCount.value = props.deductions.length
  },
)

const evaluation = computed(() => evaluateRows(props.gross, rows.value, initialCount.value))
watch(evaluation, (value) => emit('change', value.result), { immediate: true })

const result = computed(() => evaluation.value.result)
const canAdd = computed(() => props.editable && !props.disabled && rows.value.length < DEDUCTIONS_MAX)

function errorsOf(row: DeductionRow) {
  return props.showErrors ? (evaluation.value.rowErrors[row.key] ?? {}) : {}
}
function needsReason(row: DeductionRow): boolean {
  return props.editable && rowNeedsReason(row, props.gross)
}
/** The line amount as it stands now (an invalid entry shows «—»). */
function amountOf(row: DeductionRow): string {
  const cents = rowAmountCents(row, props.gross)
  return cents === null ? '—' : minusMoney(cents)
}

function remove(index: number): void {
  rows.value = rows.value.filter((_, i) => i !== index)
}
function add(): void {
  if (!canAdd.value) return
  rows.value = [...rows.value, newManualRow()]
}
function reset(): void {
  rows.value = rowsFrom(props.deductions)
}
const fieldId = (row: DeductionRow, part: string) => `${uid}-${row.key}-${part}`
</script>

<template>
  <div class="hf-deductions" data-testid="deductions-editor">
    <dl class="hf-deductions__line">
      <dt>Pagado</dt>
      <dd data-testid="deductions-gross">{{ formatCentsMXN(gross) }}</dd>
    </dl>

    <ul v-if="rows.length" class="hf-deductions__list" aria-label="Deducciones">
      <li v-for="(row, index) in rows" :key="row.key" class="hf-deductions__item" data-testid="deduction-row">
        <div class="hf-deductions__head">
          <span class="hf-deductions__label">{{ deductionLabel({ kind: row.kind, percent: row.original?.percent }) }}</span>
          <span class="hf-deductions__amount">{{ amountOf(row) }}</span>
        </div>

        <div v-if="editable" class="hf-deductions__fields">
          <div v-if="row.kind === 'PERCENT'" class="hf-deductions__field">
            <label class="hf-deductions__field-label" :for="fieldId(row, 'percent')">Porcentaje de lo pagado</label>
            <div class="hf-deductions__control">
              <input
                :id="fieldId(row, 'percent')"
                v-model="row.percentText"
                class="hf-deductions__input"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                :disabled="disabled"
                :aria-invalid="errorsOf(row).percent ? 'true' : undefined"
                :aria-describedby="errorsOf(row).percent ? fieldId(row, 'percent-error') : undefined"
                :data-testid="`deduction-percent-${index}`"
              />
              <span class="hf-deductions__suffix" aria-hidden="true">%</span>
            </div>
            <p v-if="errorsOf(row).percent" :id="fieldId(row, 'percent-error')" class="hf-deductions__error" role="alert">
              {{ errorsOf(row).percent }}
            </p>
          </div>
          <div v-else class="hf-deductions__field">
            <label class="hf-deductions__field-label" :for="fieldId(row, 'amount')">Monto (MXN)</label>
            <div class="hf-deductions__control">
              <span class="hf-deductions__prefix" aria-hidden="true">$</span>
              <input
                :id="fieldId(row, 'amount')"
                v-model="row.amountText"
                class="hf-deductions__input"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                :disabled="disabled"
                :aria-invalid="errorsOf(row).amount ? 'true' : undefined"
                :aria-describedby="errorsOf(row).amount ? fieldId(row, 'amount-error') : undefined"
                :data-testid="`deduction-amount-${index}`"
              />
            </div>
            <p v-if="errorsOf(row).amount" :id="fieldId(row, 'amount-error')" class="hf-deductions__error" role="alert">
              {{ errorsOf(row).amount }}
            </p>
          </div>

          <div v-if="needsReason(row)" class="hf-deductions__field hf-deductions__field--wide">
            <label class="hf-deductions__field-label" :for="fieldId(row, 'reason')">
              {{ row.original ? 'Motivo del cambio' : 'Motivo del ajuste' }}
            </label>
            <input
              :id="fieldId(row, 'reason')"
              v-model="row.reason"
              class="hf-deductions__input"
              type="text"
              autocomplete="off"
              :maxlength="DEDUCTION_REASON_MAX"
              :disabled="disabled"
              :aria-invalid="errorsOf(row).reason ? 'true' : undefined"
              :aria-describedby="errorsOf(row).reason ? fieldId(row, 'reason-error') : undefined"
              :data-testid="`deduction-reason-${index}`"
            />
            <p v-if="errorsOf(row).reason" :id="fieldId(row, 'reason-error')" class="hf-deductions__error" role="alert">
              {{ errorsOf(row).reason }}
            </p>
          </div>

          <button
            type="button"
            class="hf-deductions__remove"
            :disabled="disabled"
            :aria-label="`Quitar ${deductionLabel({ kind: row.kind, percent: row.original?.percent })}`"
            :data-testid="`deduction-remove-${index}`"
            @click="remove(index)"
          >
            Quitar
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="hf-deductions__empty" data-testid="deductions-empty">Sin deducciones.</p>

    <div v-if="editable" class="hf-deductions__tools">
      <button type="button" class="hf-deductions__tool" :disabled="!canAdd" data-testid="deduction-add" @click="add">
        Agregar ajuste manual
      </button>
      <button
        v-if="result.changed"
        type="button"
        class="hf-deductions__tool"
        :disabled="disabled"
        data-testid="deduction-reset"
        @click="reset"
      >
        Volver a las esperadas
      </button>
    </div>

    <p v-if="showErrors && evaluation.totalError" class="hf-deductions__error" role="alert" data-testid="deductions-total-error">
      {{ evaluation.totalError }}
    </p>
    <p v-if="serverError" class="hf-deductions__error" role="alert" data-testid="deductions-server-error">{{ serverError }}</p>

    <dl class="hf-deductions__totals">
      <dt>Deducciones</dt>
      <dd data-testid="deductions-total">{{ result.totalCents > 0 ? minusMoney(result.totalCents) : formatCentsMXN(0) }}</dd>
      <dt>Reembolso neto</dt>
      <dd class="hf-deductions__net" data-testid="deductions-net">{{ formatCentsMXN(result.netCents) }}</dd>
    </dl>
  </div>
</template>

<style scoped>
.hf-deductions {
  display: grid;
  gap: 12px;
  font-size: 0.875rem;
}

.hf-deductions__line,
.hf-deductions__totals {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  margin: 0;
}

.hf-deductions__line dt,
.hf-deductions__totals dt {
  color: var(--hf-muted);
}

.hf-deductions__line dd,
.hf-deductions__totals dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.hf-deductions__totals {
  padding-top: 8px;
  border-top: 1px solid var(--hf-border);
}

.hf-deductions__net {
  font-weight: 600;
  color: var(--hf-heading);
}

.hf-deductions__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  overflow: hidden;
}

.hf-deductions__item {
  display: grid;
  gap: 8px;
  padding: 12px;
}

.hf-deductions__item + .hf-deductions__item {
  border-top: 1px solid var(--hf-border);
}

.hf-deductions__head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.hf-deductions__label {
  font-weight: 600;
  color: var(--hf-heading);
}

.hf-deductions__amount {
  font-variant-numeric: tabular-nums;
}

.hf-deductions__fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 8px 12px;
}

.hf-deductions__field {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.hf-deductions__field--wide {
  grid-column: 1 / -1;
  order: 3;
}

.hf-deductions__field-label {
  font-size: 0.8125rem;
  font-weight: 500;
}

.hf-deductions__control {
  display: flex;
  align-items: center;
  gap: 6px;
}

.hf-deductions__prefix,
.hf-deductions__suffix {
  color: var(--hf-muted);
}

.hf-deductions__input {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hf-border);
  border-radius: 6px;
  background: var(--hf-field);
  color: inherit;
  font: inherit;
}

.hf-deductions__input:hover:not(:disabled) {
  border-color: var(--hf-field-border);
}

.hf-deductions__input:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: -1px;
}

.hf-deductions__input[aria-invalid='true'] {
  border-color: var(--hf-danger);
}

.hf-deductions__remove,
.hf-deductions__tool {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hf-border);
  border-radius: 6px;
  background: var(--hf-surface);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.hf-deductions__remove {
  color: var(--hf-danger);
}

.hf-deductions__tool {
  color: var(--hf-action);
}

.hf-deductions__remove:disabled,
.hf-deductions__tool:disabled {
  background: var(--hf-page);
  color: var(--hf-muted);
  cursor: not-allowed;
}

.hf-deductions__tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hf-deductions__empty {
  margin: 0;
  color: var(--hf-muted);
}

.hf-deductions__error {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--hf-danger);
}
</style>
