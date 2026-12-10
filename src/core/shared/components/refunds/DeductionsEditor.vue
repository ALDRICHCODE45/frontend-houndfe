<script setup lang="ts">
/**
 * DeductionsEditor — the one refund deductions editor (handoff 74 §1, §3.2, §4.2, §5.4, Log L2/L3),
 * used by the POS cancel dialog, the chatbot CANCELLATION approval and the refunds detail: the paid
 * amount, each deduction (with its reason, who and when once applied), the total and the net, which
 * never goes below 0 (nor below what was already returned).
 *
 * `editable` (the caller decides it with `update:RefundDeduction`) lets the user change a percent or a
 * manual amount and note, remove one or add a manual one. A shipping amount is never typed: the server
 * always computes SHIPPING and PERCENT amounts (doc 74 «Diferencias (T2)» #2). An applied deduction of
 * the branch policy (`byUser: null`) reads «Automática · Según la configuración de la sucursal» (#4). Each changed or added item asks
 * for its reason, and so does each removed expected one (sent as `removedDeductions[]`, L3); a
 * removed one can be put back. Without it the list is read-only. Every edit emits `change`.
 *
 * New deductions from the server (a refetch after another user's edit) replace the list only while
 * nothing was edited here; otherwise the local edits stay and a notice offers the server version.
 *
 * Rules and bodies live in `@/core/shared/refunds/deductions`.
 */
import { computed, ref, useId, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import {
  DEDUCTION_NOTE_MAX,
  DEDUCTION_REASON_MAX,
  DEDUCTIONS_MAX,
  activeRows,
  appliedDeductionLine,
  appliedDeductionReason,
  deductionLabel,
  evaluateRows,
  minusMoney,
  newManualRow,
  rowAmountCents,
  rowIsServerComputed,
  rowNeedsReason,
  rowPercent,
  rowsFrom,
  type Deduction,
  type DeductionRow,
  type DeductionsEditResult,
  type DeductionsOptions,
} from '@/core/shared/refunds/deductions'

const props = withDefaults(
  defineProps<{
    /** What was paid, in cents. */
    gross: number
    /** The starting list (expected or applied deductions). A different list resets the edits. */
    deductions: readonly Deduction[]
    editable: boolean
    /** Show the field errors (after a submit attempt). */
    showErrors?: boolean
    disabled?: boolean
    /** A server rejection of the whole list (400/422), shown under it. */
    serverError?: string
    /** Already returned: the net can never go below it. */
    settledCents?: number
  }>(),
  { showErrors: false, disabled: false, serverError: undefined, settledCents: 0 },
)
const emit = defineEmits<{ change: [result: DeductionsEditResult] }>()

const uid = useId()
const rows = ref<DeductionRow[]>(rowsFrom(props.deductions))
/** The server list changed under local edits (F5): kept, with a notice to load the server one. */
const serverChanged = ref(false)

const options = computed<DeductionsOptions>(() => ({ settledCents: props.settledCents }))
const evaluation = computed(() => evaluateRows(props.gross, rows.value, options.value))
watch(evaluation, (value) => emit('change', value.result), { immediate: true })

watch(
  () => JSON.stringify(props.deductions),
  () => {
    if (evaluation.value.result.changed) serverChanged.value = true
    else loadServer()
  },
)

function loadServer(): void {
  rows.value = rowsFrom(props.deductions)
  serverChanged.value = false
}

const result = computed(() => evaluation.value.result)
const active = computed(() => activeRows(rows.value))
const removedRows = computed(() => rows.value.filter((row) => row.removed))
const canAdd = computed(() => props.editable && !props.disabled && active.value.length < DEDUCTIONS_MAX)

function errorsOf(row: DeductionRow) {
  return props.showErrors ? (evaluation.value.rowErrors[row.key] ?? {}) : {}
}
function needsReason(row: DeductionRow): boolean {
  return props.editable && rowNeedsReason(row, props.gross, options.value)
}
function serverComputed(row: DeductionRow): boolean {
  return props.editable && rowIsServerComputed(row, props.gross, options.value)
}
/** T2 #2: only MANUAL has a typed amount; SHIPPING and PERCENT amounts are the server's. */
function amountEditable(row: DeductionRow): boolean {
  return row.kind === 'MANUAL'
}
/** The line amount as it stands now (an invalid entry shows «—»). */
function amountOf(row: DeductionRow): string {
  const cents = rowAmountCents(row, props.gross, options.value)
  return cents === null ? '—' : minusMoney(cents)
}
function labelOf(row: DeductionRow): string {
  return deductionLabel({ kind: row.kind, percent: rowPercent(row) })
}
function appliedLine(row: DeductionRow): string | null {
  return row.applied ? appliedDeductionLine(row.applied, formatShortDateTime) : null
}
function appliedReason(row: DeductionRow): string | null {
  return row.applied ? appliedDeductionReason(row.applied) : null
}

function remove(row: DeductionRow): void {
  rows.value = row.original
    ? rows.value.map((item) => (item.key === row.key ? { ...item, removed: true, removalReason: '' } : item))
    : rows.value.filter((item) => item.key !== row.key)
}
function restore(row: DeductionRow): void {
  rows.value = rows.value.map((item) => (item.key === row.key ? { ...item, removed: false } : item))
}
function add(): void {
  if (!canAdd.value) return
  rows.value = [...rows.value, newManualRow()]
}
function reset(): void {
  loadServer()
}
const fieldId = (row: DeductionRow, part: string) => `${uid}-${row.key}-${part}`
</script>

<template>
  <div class="hf-deductions" data-testid="deductions-editor">
    <div v-if="serverChanged" class="hf-deductions__notice" role="status" data-testid="deductions-server-changed">
      <p>Otra persona cambió las deducciones; revisa antes de guardar.</p>
      <button
        type="button"
        class="hf-deductions__tool"
        :disabled="disabled"
        data-testid="deductions-load-server"
        @click="loadServer"
      >
        Cargar las deducciones actuales
      </button>
    </div>

    <dl class="hf-deductions__line">
      <dt>Pagado</dt>
      <dd data-testid="deductions-gross">{{ formatCentsMXN(gross) }}</dd>
    </dl>

    <ul v-if="active.length" class="hf-deductions__list" aria-label="Deducciones">
      <li v-for="(row, index) in active" :key="row.key" class="hf-deductions__item" data-testid="deduction-row">
        <div class="hf-deductions__head">
          <span class="hf-deductions__label">{{ labelOf(row) }}</span>
          <span class="hf-deductions__amount">{{ amountOf(row) }}</span>
        </div>
        <p v-if="row.applied" class="hf-deductions__meta">
          <span v-if="appliedReason(row)">{{ appliedReason(row) }}</span>
          <span>{{ appliedLine(row) }}</span>
        </p>
        <p v-if="!editable && row.noteText" class="hf-deductions__meta">{{ row.noteText }}</p>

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
            <p v-else-if="serverComputed(row)" class="hf-deductions__help" :data-testid="`deduction-percent-hint-${index}`">
              Monto estimado. El sistema calcula el monto final con este porcentaje.
            </p>
          </div>
          <div v-else-if="amountEditable(row)" class="hf-deductions__field">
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
          <p v-else class="hf-deductions__help hf-deductions__field">El monto lo calcula el sistema con el envío cobrado.</p>

          <div v-if="row.kind === 'MANUAL'" class="hf-deductions__field hf-deductions__field--wide">
            <label class="hf-deductions__field-label" :for="fieldId(row, 'note')">Nota (opcional)</label>
            <input
              :id="fieldId(row, 'note')"
              v-model="row.noteText"
              class="hf-deductions__input"
              type="text"
              autocomplete="off"
              :maxlength="DEDUCTION_NOTE_MAX"
              :disabled="disabled"
              :aria-invalid="errorsOf(row).note ? 'true' : undefined"
              :data-testid="`deduction-note-${index}`"
            />
            <p v-if="errorsOf(row).note" class="hf-deductions__error" role="alert">{{ errorsOf(row).note }}</p>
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
            :aria-label="`Quitar ${labelOf(row)}`"
            :data-testid="`deduction-remove-${index}`"
            @click="remove(row)"
          >
            Quitar
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="hf-deductions__empty" data-testid="deductions-empty">Sin deducciones.</p>

    <ul v-if="editable && removedRows.length" class="hf-deductions__list" aria-label="Deducciones quitadas">
      <li v-for="(row, index) in removedRows" :key="row.key" class="hf-deductions__item" data-testid="deduction-removed">
        <div class="hf-deductions__head">
          <span class="hf-deductions__label hf-deductions__label--removed">{{ labelOf(row) }}</span>
          <span class="hf-deductions__muted">Quitada</span>
        </div>
        <div class="hf-deductions__fields">
          <div class="hf-deductions__field">
            <label class="hf-deductions__field-label" :for="fieldId(row, 'removal')">Motivo para quitarla</label>
            <input
              :id="fieldId(row, 'removal')"
              v-model="row.removalReason"
              class="hf-deductions__input"
              type="text"
              autocomplete="off"
              :maxlength="DEDUCTION_REASON_MAX"
              :disabled="disabled"
              :aria-invalid="errorsOf(row).reason ? 'true' : undefined"
              :aria-describedby="errorsOf(row).reason ? fieldId(row, 'removal-error') : undefined"
              :data-testid="`deduction-removed-reason-${index}`"
            />
            <p v-if="errorsOf(row).reason" :id="fieldId(row, 'removal-error')" class="hf-deductions__error" role="alert">
              {{ errorsOf(row).reason }}
            </p>
          </div>
          <button
            type="button"
            class="hf-deductions__tool"
            :disabled="disabled"
            :aria-label="`Volver a aplicar ${labelOf(row)}`"
            :data-testid="`deduction-restore-${index}`"
            @click="restore(row)"
          >
            Deshacer
          </button>
        </div>
      </li>
    </ul>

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

.hf-deductions__label--removed {
  text-decoration: line-through;
  color: var(--hf-muted);
}

.hf-deductions__amount {
  font-variant-numeric: tabular-nums;
}

.hf-deductions__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  font-size: 0.8125rem;
  color: var(--hf-muted);
}

.hf-deductions__muted,
.hf-deductions__help {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--hf-muted);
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

.hf-deductions__notice {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--hf-warning);
  border-radius: 12px;
  background: var(--hf-warning-soft);
  color: var(--hf-heading);
}

.hf-deductions__notice p {
  margin: 0;
}

.hf-deductions__error {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--hf-danger);
}
</style>
