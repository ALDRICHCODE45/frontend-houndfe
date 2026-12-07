<script setup lang="ts">
/**
 * AusenciasPanel — WU-11 + S6 (hr-validation-notifications)
 *
 * Ausencias tab panel for the Employee Detail View.
 *
 * Layout:
 *   0. Year select (drives the balance and the list) + "Solicitar ausencia"
 *   1. "Saldo de vacaciones" section (year at a glance)
 *   2. "Solicitudes" section: time-off list with a StatusBadge per request
 *      - Filter by year (current year default)
 *      - Per-row: dates and day count, then type and reason, then status
 *      - ⋮ menu: Revisar… (PENDING, gated by canUpdate = can('update', 'EmployeeTimeOff'))
 *        and Cancelar solicitud (destructive, last; gated by canCancel =
 *        can('delete', 'EmployeeTimeOff') — handoff 59 §1 row 2 — plus canCancelTimeOff)
 *      - Four states (S10): skeleton, error with Reintentar, empty, data
 *   3. "Solicitar ausencia" button (gated by canCreate = can('create', 'EmployeeTimeOff'))
 *
 * CASL gates:
 *   - Read: can('read', 'EmployeeTimeOff') — enforced at route level
 *   - Create (request): can('create', 'EmployeeTimeOff')
 *   - Review: can('update', 'EmployeeTimeOff')
 *   - Cancel: can('delete', 'EmployeeTimeOff') (59 §1 row 2; a 403 reads as a missing permission)
 *
 * Day counting (handoff 62): the request preview counts with the branch work
 * calendar (GET /admin/employees-work-calendar) and falls back to Monday–Friday
 * while it is not loaded or cannot be read. Saved rows show the server count.
 *   - SICK reason visibility: can('read', 'EmployeeTimeOffMedical') — server-side stripped
 *
 * Backend constraints (§4.5):
 *   - Review: POST /:employeeId/time-off/:timeOffId/review — PENDING only
 *   - Cancel: POST /:employeeId/time-off/:timeOffId/cancel — PENDING or future APPROVED
 *   - Pending approvals: GET /admin/employees-time-off/pending-approvals (tenant-wide, no managerId)
 *   - NEVER send tenantId.
 *
 * S6 hardening:
 *   - submitRequest surfaces the SPECIFIC voseo Zod issue message via
 *     `firstZodIssueMessage` (e.g. "La fecha de fin debe ser igual o
 *     posterior a la fecha de inicio") instead of the prior generic.
 *   - submitRequest mutation error → `resolveCreateErrorMessage` (real
 *     400 TIME_OFF_INVALID_DATE_RANGE voseo or joined Nest array).
 *   - Cancel mutation error is surfaced by `useCancelTimeOff.onError`
 *     via `resolveCancelErrorMessage` (real 409
 *     TIME_OFF_INVALID_TRANSITION voseo).
 */

import { computed, reactive, ref } from 'vue'
import EmployeeDateField from './EmployeeDateField.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { TIME_OFF_STATUS, TIME_OFF_TYPE, REVIEW_DECISION } from '../constants/employee.constants'
import type { ReviewDecisionValue } from '../constants/employee.constants'
import type { Employee, TimeOffStatus } from '../interfaces/employee.types'
import { ReviewTimeOffDtoSchema, CreateTimeOffDtoSchema } from '../interfaces/employee.types'
import {
  useEmployeeTimeOff,
  useVacationBalance,
  useCreateTimeOff,
  useCancelTimeOff,
  formatTimeOffType,
  formatTimeOffStatus,
  resolveSickReason,
  canCancelTimeOff,
  firstZodIssueMessage,
  resolveCreateErrorMessage,
  resolveTimeOffErrorMessage,
} from '../composables/useAusencias'
import { useReviewTimeOff } from '../composables/useReviewTimeOff'
import { useWorkCalendar } from '../composables/useWorkCalendar'
import { formatTimeOffDateRange } from '../composables/useEmployeeColumns'
import {
  availableVacationDays,
  countVacationBusinessDays,
  timeOffDaysLabel,
  toCalendarDay,
  vacationRequestError,
} from '../utils/employeeDates'

// ─── Props ─────────────────────────────────────────────────────────────────────

const props = withDefaults(
  defineProps<{
    employee: Employee
    canCreate: boolean
    canUpdate: boolean
    /** delete:EmployeeTimeOff — cancel a request (59 §1 row 2). */
    canCancel?: boolean
  }>(),
  { canCancel: false },
)

// ─── Queries & mutations ──────────────────────────────────────────────────────

const employeeId = computed(() => props.employee.id)

const currentYear = new Date().getFullYear()
const selectedYear = ref(currentYear)

const {
  data: timeOffResponse,
  isLoading: isLoadingList,
  isError: isListError,
  refetch: refetchList,
} = useEmployeeTimeOff(employeeId, selectedYear)
const { data: balance, isLoading: isLoadingBalance } = useVacationBalance(employeeId, selectedYear)

const { mutateAsync: requestTimeOff, isPending: isRequesting } = useCreateTimeOff(employeeId)
const { mutateAsync: cancelTimeOff, isPending: isCancelling } = useCancelTimeOff(employeeId)
const { mutateAsync: reviewTimeOff, isPending: isReviewing } = useReviewTimeOff(employeeId)

// Handoff 62: the branch calendar decides which days count. Null (loading,
// error, 403) keeps the default Monday–Friday rule, like the server's default.
const { data: workCalendar } = useWorkCalendar(selectedYear)
const calendarRules = computed(() => workCalendar.value ?? null)

// ─── Derived data ─────────────────────────────────────────────────────────────

const timeOffList = computed(() => timeOffResponse.value?.data ?? [])

// ─── Request form state ───────────────────────────────────────────────────────

const isRequestOpen = ref(false)
const requestForm = reactive({
  type: TIME_OFF_TYPE.VACATION,
  startDate: '',
  endDate: '',
  reason: '',
})
const requestError = ref<string | null>(null)

// D21 + handoff 62: while picking dates, preview the business days (the branch
// working days without federal and company rest days, the server's rule) against
// the server `available`. Saved rows show the server `businessDays`.
const requestDaysSummary = computed<string | null>(() => {
  if (requestForm.type !== TIME_OFF_TYPE.VACATION) return null
  const start = toCalendarDay(requestForm.startDate)
  if (!start || !toCalendarDay(requestForm.endDate)) return null
  const days = countVacationBusinessDays(requestForm.startDate, requestForm.endDate, calendarRules.value)
  const used = `${days} ${days === 1 ? 'día hábil' : 'días hábiles'}`
  const current = balance.value
  if (!current || current.year !== start.year) return used
  return `${used} · quedan ${availableVacationDays(current)} disponibles`
})

async function submitRequest(): Promise<void> {
  requestError.value = null
  const balanceError = vacationRequestError(requestForm, balance.value, calendarRules.value)
  if (balanceError) {
    requestError.value = balanceError
    return
  }
  const parseResult = CreateTimeOffDtoSchema.safeParse({
    type: requestForm.type,
    startDate: requestForm.startDate,
    endDate: requestForm.endDate,
    reason: requestForm.reason || undefined,
  })
  if (!parseResult.success) {
    // S6: surface the SPECIFIC voseo message from the schema (e.g.
    // "La fecha de fin debe ser igual o posterior a la fecha de
    // inicio") instead of the prior generic "Verifica los datos del
    // formulario." Falls back to a generic only if the error carries
    // no issue (defensive — should never happen with safeParse).
    requestError.value =
      firstZodIssueMessage(parseResult.error) ??
      'Verifica los datos del formulario.'
    return
  }
  try {
    await requestTimeOff(parseResult.data)
    isRequestOpen.value = false
    requestForm.type = TIME_OFF_TYPE.VACATION
    requestForm.startDate = ''
    requestForm.endDate = ''
    requestForm.reason = ''
  } catch (err) {
    // S6: route the mutation error through `resolveCreateErrorMessage`
    // so the user sees the REAL 400 TIME_OFF_INVALID_DATE_RANGE voseo
    // message OR a joined Nest class-validator array — never the prior
    // generic "Error al enviar la solicitud. Intenta de nuevo."
    requestError.value = resolveCreateErrorMessage(err)
  }
}

// ─── Cancel handler ───────────────────────────────────────────────────────────

const cancellingId = ref<string | null>(null)

async function handleCancel(timeOffId: string): Promise<void> {
  cancellingId.value = timeOffId
  try {
    await cancelTimeOff(timeOffId)
  } catch {
    // useCancelTimeOff.onError shows the toast (a 403 reads as a missing permission).
  } finally {
    cancellingId.value = null
  }
}

// ─── Review form state ────────────────────────────────────────────────────────

const isReviewOpen = ref(false)
const reviewingId = ref<string | null>(null)
const reviewForm = reactive({
  decision: REVIEW_DECISION.APPROVED as ReviewDecisionValue,
  reviewerNotes: '',
})
const reviewError = ref<string | null>(null)

function openReview(timeOffId: string): void {
  reviewingId.value = timeOffId
  reviewForm.decision = REVIEW_DECISION.APPROVED
  reviewForm.reviewerNotes = ''
  reviewError.value = null
  isReviewOpen.value = true
}

async function submitReview(): Promise<void> {
  if (!reviewingId.value) return
  reviewError.value = null

  const parseResult = ReviewTimeOffDtoSchema.safeParse({
    decision: reviewForm.decision,
    reviewerNotes: reviewForm.reviewerNotes || undefined,
  })

  if (!parseResult.success) {
    reviewError.value = 'Las notas no pueden superar los 500 caracteres.'
    return
  }

  try {
    await reviewTimeOff({ timeOffId: reviewingId.value, dto: parseResult.data })
    isReviewOpen.value = false
    reviewingId.value = null
  } catch (err) {
    // D21: approving past the balance is refused with the day counts.
    reviewError.value = resolveTimeOffErrorMessage(err, 'Error al procesar la revisión. Intenta de nuevo.')
  }
}

// ─── Year options ─────────────────────────────────────────────────────────────

const yearOptions = computed(() => {
  const years: { label: string; value: number }[] = []
  for (let y = currentYear + 1; y >= currentYear - 2; y--) {
    years.push({ label: String(y), value: y })
  }
  return years
})

// ─── Time-off type options (Spanish labels) ──────────────────────────────────

const TIME_OFF_TYPE_OPTIONS = [
  { label: 'Vacaciones', value: TIME_OFF_TYPE.VACATION },
  { label: 'Enfermedad', value: TIME_OFF_TYPE.SICK },
  { label: 'Personal', value: TIME_OFF_TYPE.PERSONAL },
  { label: 'Sin goce de sueldo', value: TIME_OFF_TYPE.UNPAID },
] as const

// ─── Review decision options ─────────────────────────────────────────────────

const REVIEW_DECISION_OPTIONS = [
  { label: 'Aprobar', value: REVIEW_DECISION.APPROVED },
  { label: 'Rechazar', value: REVIEW_DECISION.REJECTED },
] as const

// ─── Status badge tone ────────────────────────────────────────────────────────
// Pending is the only state that needs action (warning). A decision or a
// cancellation closes the request, so rejected and cancelled stay neutral.

type TimeOffTone = 'warning' | 'success' | 'neutral'

function statusTone(status: string): TimeOffTone {
  const map: Record<string, TimeOffTone> = {
    [TIME_OFF_STATUS.PENDING]: 'warning',
    [TIME_OFF_STATUS.APPROVED]: 'success',
    [TIME_OFF_STATUS.REJECTED]: 'neutral',
    [TIME_OFF_STATUS.CANCELLED]: 'neutral',
  }
  return map[status] ?? 'neutral'
}

// ─── Row menu ─────────────────────────────────────────────────────────────────

function rowActionsFor(item: { status: TimeOffStatus; startDate: string }): RowAction[] {
  const actions: RowAction[] = []
  if (props.canUpdate && item.status === TIME_OFF_STATUS.PENDING) {
    actions.push({ key: 'review', label: 'Revisar…', icon: 'i-lucide-clipboard-check' })
  }
  if (props.canCancel && canCancelTimeOff(item.status, item.startDate)) {
    actions.push({
      key: 'cancel',
      label: 'Cancelar solicitud',
      icon: 'i-lucide-x-circle',
      destructive: true,
      disabled: isCancelling.value,
    })
  }
  return actions
}

function onRowAction(key: string, timeOffId: string): void {
  if (key === 'review') openReview(timeOffId)
  else if (key === 'cancel') void handleCancel(timeOffId)
}
</script>

<template>
  <div class="employees-panel">

    <!-- Controls row: the year drives the balance and the list; request button -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <USelect
        v-model="selectedYear"
        :items="yearOptions"
        value-key="value"
        label-key="label"
        aria-label="Año"
        class="w-28"
        :ui="{ content: 'hf-theme hf-ui employees-list-portal' }"
      />
      <UButton
        v-if="canCreate"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        @click="isRequestOpen = true"
      >
        Solicitar ausencia
      </UButton>
    </div>

    <!-- Balance -->
    <HfSectionCard v-if="isLoadingBalance || balance" title="Saldo de vacaciones" :heading-level="2">
      <div
        v-if="isLoadingBalance"
        class="hf-skeleton h-16 animate-pulse rounded-lg"
        aria-busy="true"
        data-testid="balance-skeleton"
      />
      <dl
        v-else-if="balance"
        class="employees-figures grid-cols-2 sm:grid-cols-4"
        data-testid="vacation-balance"
      >
        <div>
          <dt>Asignadas</dt>
          <dd class="employees-figure hf-figure">{{ balance.entitlement }}</dd>
        </div>
        <div>
          <dt>Usadas</dt>
          <dd class="employees-figure hf-figure">{{ balance.used }}</dd>
        </div>
        <div>
          <dt>Pendientes</dt>
          <dd class="employees-figure employees-figure--warning hf-figure">{{ balance.pending }}</dd>
        </div>
        <div>
          <dt>Disponibles</dt>
          <dd class="employees-figure hf-figure">{{ availableVacationDays(balance) }}</dd>
        </div>
      </dl>
    </HfSectionCard>

    <!-- Time-off list -->
    <HfSectionCard title="Solicitudes" :heading-level="2">
      <!-- Loading -->
      <div
        v-if="isLoadingList"
        class="employees-section-skeleton"
        aria-busy="true"
        data-testid="time-off-skeleton"
      >
        <span class="sr-only">Cargando</span>
        <div v-for="n in 3" :key="n" class="hf-skeleton h-14 animate-pulse rounded-lg" aria-hidden="true" />
      </div>

      <!-- Error -->
      <div v-else-if="isListError" data-testid="time-off-error">
        <EmptyState
          kind="error"
          title="No se pudieron cargar las ausencias"
          action-label="Reintentar"
          action-test-id="time-off-retry"
          @action="() => refetchList()"
        />
      </div>

      <!-- Empty -->
      <div v-else-if="timeOffList.length === 0" data-testid="time-off-empty">
        <EmptyState
          :title="`Sin ausencias en ${selectedYear}`"
          description="Aquí aparecerán las solicitudes del colaborador."
          icon="i-lucide-calendar-off"
        />
      </div>

      <!-- List -->
      <ul v-else class="employees-section-list">
        <li
          v-for="item in timeOffList"
          :key="item.id"
          class="flex items-center gap-3"
          data-testid="time-off-row"
        >
          <div class="min-w-0 flex-1">
            <p class="hf-row-primary">
              {{ formatTimeOffDateRange(item.startDate, item.endDate) }}
              <span class="font-normal text-muted">
                · {{ timeOffDaysLabel(item.type, item.startDate, item.endDate, item.businessDays, calendarRules) }}
              </span>
            </p>
            <p class="hf-row-secondary">
              {{ formatTimeOffType(item.type) }}<template v-if="item.reason !== undefined"> · {{ resolveSickReason(item.type, item.reason) }}</template>
            </p>
          </div>

          <StatusBadge :tone="statusTone(item.status)" :label="formatTimeOffStatus(item.status)" />

          <RowActionsMenu
            :actions="rowActionsFor(item)"
            :row-label="`la ausencia del ${formatTimeOffDateRange(item.startDate, item.endDate)}`"
            portal-class="employees-list-portal"
            @select="onRowAction($event, item.id)"
          />
        </li>
      </ul>
    </HfSectionCard>

  </div>

  <!-- Request time-off modal -->
  <UModal :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }" v-model:open="isRequestOpen" title="Solicitar ausencia">
    <template #body>
      <div class="flex flex-col gap-4">
        <UFormField label="Tipo">
          <USelect :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
            v-model="requestForm.type"
            :items="TIME_OFF_TYPE_OPTIONS"
            value-key="value"
            label-key="label"
            placeholder="Seleccionar tipo"
            class="w-full"
          />
        </UFormField>
        <UFormField label="Fecha inicio">
          <EmployeeDateField portal-class="hf-theme hf-ui hf-form-overlay employees-form-portal"
            v-model="requestForm.startDate"
            placeholder="Elegir fecha inicio"
          />
        </UFormField>
        <UFormField label="Fecha fin">
          <EmployeeDateField portal-class="hf-theme hf-ui hf-form-overlay employees-form-portal"
            v-model="requestForm.endDate"
            placeholder="Elegir fecha fin"
            :min-iso="requestForm.startDate"
          />
        </UFormField>
        <p v-if="requestDaysSummary" class="text-sm text-muted" data-testid="time-off-request-days">
          {{ requestDaysSummary }}
        </p>
        <UFormField label="Motivo (opcional)">
          <UTextarea
            v-model="requestForm.reason"
            placeholder="Motivo de la ausencia..."
            :rows="3"
            class="w-full"
          />
        </UFormField>
        <p v-if="requestError" class="text-sm text-(--hf-danger)" role="alert">{{ requestError }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end">
        <UButton :loading="isRequesting" @click="submitRequest">
          Solicitar
        </UButton>
      </div>
    </template>
  </UModal>

  <!-- Review modal -->
  <UModal :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }" v-model:open="isReviewOpen" title="Revisar solicitud">
    <template #body>
      <div class="flex flex-col gap-4">
        <UFormField label="Decisión">
          <URadioGroup
            v-model="reviewForm.decision"
            :items="REVIEW_DECISION_OPTIONS"
            value-key="value"
            label-key="label"
          />
        </UFormField>
        <UFormField label="Notas (opcional, máx. 500 caracteres)">
          <UTextarea
            v-model="reviewForm.reviewerNotes"
            placeholder="Notas para el colaborador..."
            :rows="3"
            :maxlength="500"
            class="w-full"
          />
        </UFormField>
        <p v-if="reviewError" class="text-sm text-(--hf-danger)" role="alert">{{ reviewError }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end">
        <UButton :loading="isReviewing" @click="submitReview">
          Confirmar
        </UButton>
      </div>
    </template>
  </UModal>
</template>
