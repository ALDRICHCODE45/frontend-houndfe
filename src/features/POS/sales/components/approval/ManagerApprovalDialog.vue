<script setup lang="ts">
/**
 * ManagerApprovalDialog — the manager step of a manual price or discount (handoff 44 §4, T4h1, S8/S11).
 *
 * Opened by the caller when its change answers `422 APPROVAL_REQUIRED`. It shows what needs approval
 * (kind, requested reduction vs. the threshold, reference price), who approves, the approver's PIN and
 * the reason (required). «Autorizar y aplicar» re-sends the SAME original body plus the top-level
 * `reason` and `approval: { approverUserId, pin }` exactly once per click (handoff 44 §4 «UI flow»);
 * an error is explained inline and nothing is retried automatically.
 *
 * zero-price-lines (handoff 67 parte 2): with `line` it approves ONE line — sell a line without price
 * at $0.00 (S3, `kind: 'unpriced'`, held by the caller for the charge) or gift it (S4, `kind: 'gift'`).
 * Same approver + PIN; the reason is optional (3–200 when written) and omitted from the body when
 * empty. `send` then also gets the approver's name, so the line can say «Autorizó: …».
 *
 * UX audit 2026-12-09 (3.1, 3.6; system «Diálogo de autorización de gerente»): the $0.00 charge keeps
 * its approval (owner decision, zero-price-lines S5) with its own copy; «Quién autoriza» is a radio
 * group with the round mark at the start; the PIN takes the focus and its error sits under it.
 *
 * reserved-stock T2 (handoff 70 §8.2): with `reservedStock` it authorizes selling stock held by deferred
 * sales. The approvers come from `?purpose=RESERVED_STOCK` (`approve:ReservedStockOverride`), there is
 * no reason, and the charge body is re-sent with `reservedStockApproval: { approverUserId, pin }`.
 *
 * customer-credit T1 (handoff 72 §5.2): with `credit` it authorizes a debt over the customer's
 * credit limit or with overdue debt. Approvers from `?purpose=CREDIT_LIMIT`
 * (`approve:CreditLimitOverride`), no reason, the charge re-sent with `creditApproval`.
 *
 * Security (risk item 2): the PIN lives only in a local ref and in the one body built at send time.
 * The ref is cleared as soon as the body is built and on close; the body's PIN is blanked and the
 * axios error's serialized request dropped once the request ends. Never logged, emitted, stored,
 * put in a URL, a query key or a toast.
 */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { loadApprovers } from '../../api/approval.api'
import type {
  ApprovalPurpose,
  ApprovalRequiredDetails,
  ApproverOption,
  ApproversSource,
} from '../../interfaces/approval.types'
import { hasSalesEntryToken } from '../../utils/salesEntryPortal'
import { formatCentsMXN } from '../../utils/currency.utils'
import HfSelectionMark from '@/core/shared/components/selection/HfSelectionMark.vue'
import {
  APPROVAL_GENERIC_ERROR,
  ApprovalDialogError,
  REASON_MAX,
  approvalErrorMessage,
  approverAvailability,
  describeApprovalRequest,
  isValidPin,
  isValidReason,
  readApprovalError,
  sanitizePinInput,
  scrubApprovalRequest,
  withApproval,
  withCreditApproval,
  withReservedStockApproval,
} from './managerApproval'
import { creditApprovalSummary, type CreditRefusal } from '../../utils/creditCharge.utils'
import { reservedForDeferredSaleMessage } from '../../utils/saleStock.utils'

const props = defineProps<{
  open: boolean
  /** The price/discount request; absent for a $0.00 charge (`zeroTotal`). */
  details?: ApprovalRequiredDetails
  /** D9 (handoff 52 §2): the approval of a charge whose total is $0.00. */
  zeroTotal?: boolean
  /** The original request body, re-sent unchanged plus `reason` and `approval`. */
  body: object
  /** Handoff 70 §8.2: the charge needs units held by deferred sales (409 figures). */
  reservedStock?: { available: number; reservedForDeferredSales: number }
  /** Handoff 72 §5.2: the charge leaves debt over the credit limit or with overdue debt (422 figures). */
  credit?: CreditRefusal
  /** Handoff 67: the approval of one line (S3 sold without price, S4 gift). */
  line?: { kind: 'unpriced' | 'gift'; productLabel: string; amountCents?: number }
  /** Sends one request with the given body (the caller's own submit); a `line` also gets who approved. */
  send: (body: object, context?: { approverName: string }) => Promise<unknown>
  /**
   * Handoff 72 §14: the step reopens because the server attributed a PIN failure to it
   * (`approvalTarget`); the message is shown from the start.
   */
  initialError?: string
  /** Reason already chosen in the caller (e.g. the price dialog's chip). */
  initialReason?: string
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; approved: [] }>()

const auth = useAuthStore()
const uid = useId()
const pinId = `${uid}-pin`
const reasonId = `${uid}-reason`

const approvers = ref<ApproverOption[]>([])
const source = ref<ApproversSource>('approvers')
const loadState = ref<'idle' | 'loading' | 'error' | 'ready'>('idle')
const selectedId = ref('')
const pin = ref('')
const reason = ref('')
const errorText = ref<string | null>(null)
/** A caller-provided way out of the error (ApprovalDialogError.action); cleared with the error. */
const errorAction = shallowRef<{ label: string; run: () => void } | null>(null)
const submitting = ref(false)
/** The last error was «write the reason»: it sits under the reason; every other one under the PIN. */
const reasonErrorFromServer = ref(false)
const pinInError = computed(() => !!errorText.value && !reasonErrorFromServer.value)

const summary = computed(() => (props.details ? describeApprovalRequest(props.details) : null))
const reservedMode = computed(() => !!props.reservedStock)
const creditMode = computed(() => !!props.credit)
/** The charge approvals (reserved stock, credit) carry no reason and re-send the charge. */
const chargeMode = computed(() => reservedMode.value || creditMode.value)
const purpose = computed<ApprovalPurpose>(() => {
  if (creditMode.value) return 'CREDIT_LIMIT'
  return reservedMode.value ? 'RESERVED_STOCK' : 'PRICE_OVERRIDE'
})
const creditSummary = computed(() => (props.credit ? creditApprovalSummary(props.credit) : ''))
const reservedSummary = computed(() => (props.reservedStock ? reservedForDeferredSaleMessage(props.reservedStock) : ''))
const dialogTitle = computed(() => {
  if (creditMode.value) return 'Autorizar venta a crédito'
  return reservedMode.value ? 'Autorizar venta de stock apartado' : 'Autorización de gerente'
})
const dialogDescription = computed(() => {
  if (creditMode.value) return 'Dejar esta deuda al cliente necesita la autorización de un gerente.'
  if (reservedMode.value) return 'Vender stock apartado para ventas por entregar necesita la autorización de un gerente.'
  if (props.line?.kind === 'unpriced') return 'Vender en $0.00 un producto sin precio necesita la autorización de un gerente.'
  if (props.line?.kind === 'gift') return 'Regalar un producto necesita la autorización de un gerente.'
  return props.zeroTotal
    ? 'Cobrar una venta en $0.00 necesita la autorización de un gerente.'
    : 'Este cambio baja el precio más de lo que se permite sin autorización.'
})
// Handoff 67: the reason of a line approval is optional; when written it follows the 3–200 rule.
const reasonOptional = computed(() => !!props.line)
const reasonLabel = computed(() => (reasonOptional.value ? 'Motivo (opcional)' : 'Motivo (obligatorio)'))
const reasonPlaceholder = computed(() => {
  if (props.line?.kind === 'unpriced') return 'Por qué se vende sin precio'
  if (props.line?.kind === 'gift') return 'Por qué se regala'
  if (props.zeroTotal) return 'Por qué se cobra en $0.00'
  return 'Por qué se cambia el precio'
})
const confirmLabel = computed(() => {
  if (chargeMode.value) return 'Autorizar y cobrar'
  if (props.line?.kind === 'unpriced') return 'Autorizar'
  if (props.line?.kind === 'gift') return 'Autorizar regalo'
  if (props.zeroTotal) return 'Autorizar y cobrar'
  return 'Autorizar y aplicar'
})
const lineAmount = computed(() => formatCentsMXN(props.line?.amountCents ?? 0))
const currentUserId = computed(() => auth.user?.id ?? '')
const currentUserCanApprove = computed(() => {
  if (creditMode.value) return auth.userCan('approve', 'CreditLimitOverride')
  return reservedMode.value ? auth.userCan('approve', 'ReservedStockOverride') : auth.userCan('validate', 'PriceOverride')
})

const rows = computed(() =>
  approvers.value.map((option) => ({
    ...option,
    ...approverAvailability(option),
    isMe: option.id === currentUserId.value,
  })),
)
const selected = computed(() => rows.value.find((row) => row.id === selectedId.value && row.selectable) ?? null)

// Handoff 70 §8.2 / 72 §5.2: the reserved-stock and credit approvals carry no reason.
const reasonValid = computed(
  () => chargeMode.value || (reasonOptional.value && reason.value.trim().length === 0) || isValidReason(reason.value),
)
const canSubmit = computed(
  () => !submitting.value && selected.value !== null && isValidPin(pin.value) && reasonValid.value,
)
const reasonError = computed(() =>
  reason.value.length > 0 && !reasonValid.value ? `Escribe de 3 a ${REASON_MAX} caracteres.` : undefined,
)

const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass) ? `${props.portalClass} sales-pos-checkout` : props.portalClass
  return { content }
})

/** The PIN is the field to type into: it takes the focus, never the ✕ (UX audit 3.6). */
function focusPin() {
  void nextTick(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.id === reasonId) return
    ;(document.getElementById(pinId) as HTMLInputElement | null)?.focus()
  })
}

const modalContent = {
  class: [
    'sm:max-w-lg',
    'max-sm:left-0 max-sm:top-auto max-sm:bottom-0 max-sm:translate-x-0 max-sm:translate-y-0',
    'max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:max-h-[90dvh]',
  ].join(' '),
  onOpenAutoFocus: (event: Event) => {
    event.preventDefault()
    focusPin()
  },
}

async function fetchApprovers() {
  loadState.value = 'loading'
  try {
    const result = await loadApprovers(purpose.value)
    let list = result.approvers
    const me = auth.user
    // Fallback list: the backend does not filter it; the current user may approve only with the permission.
    if (result.source === 'assignable' && me && currentUserCanApprove.value && !list.some((row) => row.id === me.id)) {
      list = [{ id: me.id, name: me.name, hasPin: null, lockedUntil: null }, ...list]
    }
    approvers.value = list
    source.value = result.source
    loadState.value = 'ready'
    const mine = rows.value.find((row) => row.isMe && row.selectable)
    const mayPreselectMe = result.source === 'approvers' || currentUserCanApprove.value
    selectedId.value = mine && mayPreselectMe ? mine.id : ''
    // UX audit 3.6 / live audit M8: once the approvers load, the next thing to do is the PIN.
    focusPin()
  } catch {
    loadState.value = 'error'
  }
}

function selectApprover(id: string) {
  const row = rows.value.find((candidate) => candidate.id === id)
  if (!row?.selectable) return
  selectedId.value = id
  errorText.value = null
  focusPin()
}

function onPin(value: string | number | null | undefined) {
  pin.value = sanitizePinInput(String(value ?? ''))
  void nextTick(() => {
    const el = document.getElementById(pinId) as HTMLInputElement | null
    if (el && el.value !== pin.value) el.value = pin.value
  })
}

function clearPin() {
  pin.value = ''
  const el = typeof document !== 'undefined' ? (document.getElementById(pinId) as HTMLInputElement | null) : null
  if (el) el.value = ''
}

/** Reflect what the backend just told about the approver, so the picker does not offer it again. */
function markApprover(id: string, patch: Partial<ApproverOption>) {
  approvers.value = approvers.value.map((row) => (row.id === id ? { ...row, ...patch } : row))
  if (!rows.value.find((row) => row.id === id)?.selectable) selectedId.value = ''
}

async function submit() {
  if (!canSubmit.value || !selected.value) return
  submitting.value = true
  errorText.value = null
  errorAction.value = null
  reasonErrorFromServer.value = false
  const approver = selected.value
  const approval = { approverUserId: approver.id, pin: pin.value }
  const body = creditMode.value
    ? withCreditApproval(props.body, approval)
    : reservedMode.value
    ? withReservedStockApproval(props.body, approval)
    : reasonOptional.value && reason.value.trim().length === 0
      ? { ...props.body, approval }
      : withApproval(props.body, reason.value, approval)
  clearPin()
  try {
    // Lines and charge steps tell who approved (the charge reopens a step naming its approver).
    if (props.line || chargeMode.value || props.zeroTotal) await props.send(body, { approverName: approver.name })
    else await props.send(body)
    emit('approved')
    emit('update:open', false)
  } catch (error) {
    scrubApprovalRequest(body, error)
    if (error instanceof ApprovalDialogError) {
      errorText.value = error.message
      errorAction.value = error.action ?? null
      await nextTick()
      document.getElementById(pinId)?.focus()
      return
    }
    const parsed = readApprovalError(error)
    reasonErrorFromServer.value = parsed?.code === 'APPROVAL_REASON_REQUIRED'
    errorText.value = parsed
      ? approvalErrorMessage(parsed, { approverName: approver.name, purpose: purpose.value })
      : APPROVAL_GENERIC_ERROR
    if (parsed?.code === 'APPROVAL_PIN_LOCKED') markApprover(approver.id, { lockedUntil: parsed.unlockAt })
    if (parsed?.code === 'APPROVAL_PIN_NOT_SET') markApprover(approver.id, { hasPin: false })
    await nextTick()
    const focusTarget = parsed?.code === 'APPROVAL_REASON_REQUIRED' ? reasonId : pinId
    document.getElementById(focusTarget)?.focus()
  } finally {
    scrubApprovalRequest(body)
    submitting.value = false
  }
}

// Security verify F2: with a request in flight the dialog cannot vanish (Cancel, ✕, Esc and an
// outside click are all ignored until the request ends).
// Live audit M6: the ✕ is a 44px target on every size.
const modalClose = computed(() => ({
  class: 'min-h-11 min-w-11 justify-center',
  'aria-label': 'Cerrar',
  ...(submitting.value ? { disabled: true } : {}),
}))

function close() {
  if (submitting.value) return
  clearPin()
  emit('update:open', false)
}

function runErrorAction() {
  const action = errorAction.value
  if (!action || submitting.value) return
  errorAction.value = null
  action.run()
  close()
}

function onOpenChange(value: boolean) {
  if (!value) close()
}

watch(
  () => props.open,
  (isOpen) => {
    clearPin()
    if (!isOpen) return
    reason.value = props.initialReason ?? ''
    errorText.value = props.initialError ?? null
    reasonErrorFromServer.value = false
    errorAction.value = null
    submitting.value = false
    selectedId.value = ''
    void fetchApprovers()
  },
  { immediate: true },
)

onBeforeUnmount(clearPin)
</script>

<template>
  <UModal
    :open="open"
    class="hf-dialog"
    :title="dialogTitle"
    :description="dialogDescription"
    :content="modalContent"
    :ui="modalUi"
    :dismissible="!submitting"
    :close="modalClose"
    @update:open="onOpenChange"
  >
    <template #body>
      <div class="space-y-4 sales-pos-checkout-window" data-testid="manager-approval">
        <!-- Handoff 72 §5.2: why the credit sale needs a manager. -->
        <section
          v-if="credit"
          class="space-y-1 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          data-testid="approval-summary"
          aria-label="Qué necesita autorización"
        >
          <p class="font-semibold text-(--hf-heading)">{{ creditSummary }}</p>
          <p class="text-(--hf-muted)">Se guarda quién autorizó, el límite, la deuda y el monto.</p>
        </section>
        <!-- Handoff 70 §8.2: why the charge needs a manager, and what happens to the deferred sale. -->
        <section
          v-else-if="reservedStock"
          class="space-y-1 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          data-testid="approval-summary"
          aria-label="Qué necesita autorización"
        >
          <p class="font-semibold text-(--hf-heading)">{{ reservedSummary }}</p>
          <p class="text-(--hf-muted)">
            Se toma de la venta por entregar más reciente, que queda con faltante de stock hasta que se vuelva a
            apartar. Se guarda quién autorizó.
          </p>
        </section>
        <!-- Handoff 67: the line being approved (S3 at $0.00, S4 gift). -->
        <section
          v-else-if="line"
          class="space-y-1 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          data-testid="approval-summary"
          aria-label="Qué necesita autorización"
        >
          <p class="font-semibold text-(--hf-heading)">{{ line.productLabel }}</p>
          <p v-if="line.kind === 'unpriced'" class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">Se cobra en</span>
            <span class="font-semibold tabular-nums text-(--hf-heading)">$0.00</span>
          </p>
          <p v-else class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">Regalo</span>
            <span class="font-semibold tabular-nums text-(--hf-heading)">−{{ lineAmount }}</span>
          </p>
          <p class="text-(--hf-muted)">
            <template v-if="line.kind === 'unpriced'">El PIN se revisa al cobrar. </template>Se guarda quién autorizó.
          </p>
        </section>
        <section
          v-else-if="zeroTotal || !summary"
          class="space-y-1 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          data-testid="approval-summary"
          aria-label="Qué necesita autorización"
        >
          <p class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">Total a cobrar</span>
            <span class="font-semibold tabular-nums text-(--hf-heading)">$0.00</span>
          </p>
          <p class="text-(--hf-muted)">
            Esto autoriza cobrar toda la venta en $0.00, aunque sus productos ya tengan autorización. Se guarda quién
            autorizó y el motivo.
          </p>
        </section>
        <section
          v-else
          class="space-y-1 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          data-testid="approval-summary"
          aria-label="Qué necesita autorización"
        >
          <p class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">{{ summary.kindLabel }}</span>
            <span class="font-semibold tabular-nums text-(--hf-heading)">Baja {{ summary.reduction }}</span>
          </p>
          <p class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">Sin autorización se permite hasta</span>
            <span class="tabular-nums text-(--hf-ink)">{{ summary.threshold }}</span>
          </p>
          <p class="flex items-baseline justify-between gap-2">
            <span class="text-(--hf-muted)">Precio de referencia (lista de la venta)</span>
            <span class="tabular-nums text-(--hf-ink)">{{ summary.reference }}</span>
          </p>
          <p v-if="summary.linesNote" class="text-(--hf-muted)">{{ summary.linesNote }}</p>
        </section>

        <fieldset class="space-y-2">
          <legend :id="`${uid}-approver`" class="mb-2 text-[13px] font-semibold text-(--hf-ink)">Quién autoriza</legend>

          <p v-if="loadState === 'loading'" class="text-sm text-(--hf-muted)" role="status">Cargando quién puede autorizar…</p>

          <div v-else-if="loadState === 'error'" class="space-y-2">
            <UAlert color="error" variant="soft" description="No se pudo cargar quién puede autorizar." />
            <UButton type="button" variant="soft" label="Reintentar" @click="fetchApprovers" />
          </div>

          <p v-else-if="loadState === 'ready' && rows.length === 0" class="text-sm text-(--hf-muted)" data-testid="approvers-empty">
            <template v-if="credit">
              No hay nadie en esta sucursal que pueda autorizar ventas a crédito sobre el límite. Pide que den a un
              gerente el permiso «Autorizar ventas a crédito sobre el límite o con deuda vencida».
            </template>
            <template v-else-if="reservedStock">
              No hay nadie en esta sucursal que pueda autorizar la venta de stock apartado. Pide que den a un gerente
              el permiso «Autorizar la venta de stock apartado».
            </template>
            <template v-else>
              No hay nadie en esta sucursal que pueda autorizar precios. Pide que den a un gerente el permiso «Autorizar
              precios y descuentos manuales».
            </template>
          </p>

          <!-- Compact radio cards: one choice, round mark at the start (system «Selección sin checkboxes»). -->
          <div
            v-else-if="loadState === 'ready'"
            class="overflow-hidden rounded-xl border border-(--hf-border)"
            role="radiogroup"
            :aria-labelledby="`${uid}-approver`"
          >
            <button
              v-for="row in rows"
              :key="row.id"
              type="button"
              role="radio"
              :data-testid="`approver-${row.id}`"
              :aria-checked="row.id === selectedId && row.selectable ? 'true' : 'false'"
              :disabled="!row.selectable"
              class="grid min-h-12 w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 border-b border-(--hf-border) px-3.5 py-2 text-left last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--hf-focus)"
              :class="
                !row.selectable
                  ? 'cursor-not-allowed bg-(--hf-page)'
                  : row.id === selectedId
                    ? 'bg-(--hf-active-soft) shadow-[inset_0_0_0_1px_var(--hf-active)]'
                    : 'bg-(--hf-surface) hover:bg-(--hf-surface-muted)/45'
              "
              @click="selectApprover(row.id)"
            >
              <HfSelectionMark :state="row.id === selectedId && row.selectable ? 'checked' : 'unchecked'" />
              <span
                class="truncate text-sm"
                :class="row.selectable ? (row.id === selectedId ? 'font-semibold text-(--hf-heading)' : 'font-medium text-(--hf-ink)') : 'font-medium text-(--hf-muted)'"
              >{{ row.name }}<template v-if="row.isMe"> (tú)</template></span>
              <span class="text-xs text-(--hf-muted)">{{ row.note ?? '' }}</span>
            </button>
          </div>

          <p v-if="loadState === 'ready' && source === 'assignable'" class="text-xs text-(--hf-muted)">
            Solo puede aprobar quien tiene permiso para autorizar precios.
          </p>
        </fieldset>

        <!-- Recheck 3.6 / live audit M7: the error goes through the field (`:error` + #error), so Nuxt sets
             the input's aria-invalid and aria-describedby to the message; a sibling message left it «false».
             An `initialError` (a charge step reopened by the server) shows here from the start. -->
        <UFormField
          :label="selected ? `PIN de ${selected.name}` : 'PIN del gerente'"
          :error="pinInError ? (errorText ?? undefined) : undefined"
          :ui="{ label: 'text-[13px] font-semibold', error: 'mt-1.5' }"
        >
          <UInput
            :id="pinId"
            :model-value="pin"
            data-testid="approval-pin"
            type="password"
            inputmode="numeric"
            pattern="[0-9]*"
            autocomplete="off"
            maxlength="6"
            placeholder="4 a 6 dígitos"
            class="w-full"
            :color="pinInError ? 'error' : undefined"
            :highlight="pinInError"
            :aria-invalid="pinInError ? 'true' : undefined"
            @update:model-value="onPin"
            @keydown.enter.prevent="submit"
          />
          <template #error="{ error }">
            <span
              v-if="error"
              class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
              data-testid="approval-error"
              role="alert"
            >
              <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{{ error }}</span>
            </span>
          </template>
        </UFormField>

        <!-- Handoff 70 §8.2 / 72 §5.2: the reserved-stock and credit approvals carry no reason. -->
        <UFormField
          v-if="!chargeMode"
          :label="reasonLabel"
          :error="reasonErrorFromServer ? (errorText ?? undefined) : reasonError"
          :ui="{ label: 'text-[13px] font-semibold', error: 'mt-1.5' }"
        >
          <UInput
            :id="reasonId"
            v-model="reason"
            data-testid="approval-reason"
            :maxlength="REASON_MAX"
            :placeholder="reasonPlaceholder"
            class="w-full"
            :aria-invalid="reasonErrorFromServer ? 'true' : undefined"
            @keydown.enter.prevent="submit"
          />
          <template #error="{ error }">
            <span
              v-if="reasonErrorFromServer"
              class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
              data-testid="approval-error"
              role="alert"
            >
              <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{{ error }}</span>
            </span>
            <template v-else>{{ error }}</template>
          </template>
        </UFormField>
        <UButton
          v-if="errorText && errorAction"
          type="button"
          color="neutral"
          variant="outline"
          data-testid="approval-error-action"
          :label="errorAction.label"
          :disabled="submitting"
          class="w-full justify-center whitespace-normal"
          @click="runErrorAction"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          label="Cancelar"
          :disabled="submitting"
          class="min-h-11 justify-center"
          @click="close"
        />
        <UButton
          type="button"
          color="primary"
          :label="confirmLabel"
          :loading="submitting"
          :disabled="!canSubmit"
          class="min-h-11 justify-center"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
