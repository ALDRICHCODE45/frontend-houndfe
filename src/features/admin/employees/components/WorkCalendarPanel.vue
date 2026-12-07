<script setup lang="ts">
/**
 * WorkCalendarPanel — «Días laborales» of the current branch (handoff 62, S3).
 *
 * Sections:
 *   1. Días laborales: Monday–Sunday, at least one.
 *   2. Días de descanso de la empresa: named dates, once or every year from the
 *      year of the date (election day goes here when there are elections).
 *   3. Días festivos de ley (LFT art. 74) of the chosen year: read-only, from the GET.
 *
 * Permissions (never by role): reading needs read:EmployeeTimeOff (the entry,
 * WorkCalendarButton, is hidden without it); editing needs update:EmployeeTimeOff
 * (`canUpdate`), otherwise everything is read-only and there is no Guardar.
 *
 * The PUT replaces everything, so both full lists are always sent. Saving
 * recalculates the days and balances of existing requests (the server never
 * stores the count), which the panel says before the user saves.
 */
import { computed, reactive, ref, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { HfSwitchRow, HfToggleChips, type HfToggleChipItem } from '@/core/shared/components/selection'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import { mexicoCityToday } from '@/core/shared/utils/mexicoCityCalendar'
import EmployeeDateField from './EmployeeDateField.vue'
import { formatCalendarDayLong } from '../utils/employeeDates'
import {
  REST_DAY_NAME_MAX,
  WEEKDAYS,
  buildWorkCalendarPayload,
  validateWorkCalendarDraft,
} from '../utils/workCalendar'
import {
  resolveWorkCalendarSaveError,
  useSaveWorkCalendar,
  useWorkCalendar,
} from '../composables/useWorkCalendar'
import type {
  RestDayDraft,
  WorkCalendar,
  WorkCalendarDraftErrors,
} from '../interfaces/workCalendar.types'

const props = defineProps<{ canUpdate: boolean }>()
const emit = defineEmits<{ saved: [calendar: WorkCalendar] }>()

const MIN_YEAR = 2000
const MAX_YEAR = 2100

const year = ref(mexicoCityToday().year)
const { data: calendar, isLoading, isError, refetch } = useWorkCalendar(year)
const { mutateAsync: saveCalendar, isPending: isSaving } = useSaveWorkCalendar(year)

// ─── Draft ─────────────────────────────────────────────────────────────────────

let rowSeq = 0
const nextKey = () => `rest-day-${++rowSeq}`

const draft = reactive<{ workingDays: number[]; restDays: RestDayDraft[] }>({
  workingDays: [],
  restDays: [],
})
/** True once the user edits; a year change then keeps the edits on screen. */
const touched = ref(false)
const errors = ref<WorkCalendarDraftErrors | null>(null)
const saveError = ref<string | null>(null)

function hydrate(source: WorkCalendar): void {
  draft.workingDays = [...source.workingDays]
  draft.restDays = source.companyRestDays.map((rest) => ({
    key: nextKey(),
    date: rest.date,
    name: rest.name,
    recurring: rest.recurring === true,
  }))
  touched.value = false
  errors.value = null
}

watch(
  calendar,
  (value) => {
    if (value && !touched.value) hydrate(value)
  },
  { immediate: true },
)

// Toggle chips work with strings; the contract uses ISO weekday numbers.
const weekdayChips: HfToggleChipItem[] = WEEKDAYS.map((day) => ({ value: String(day.value), label: day.label }))
const workingDayValues = computed(() => draft.workingDays.map(String))

function setWorkingDays(values: string[]): void {
  touched.value = true
  draft.workingDays = values.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
}

function addRestDay(): void {
  touched.value = true
  draft.restDays.push({ key: nextKey(), date: '', name: '', recurring: false })
}

function removeRestDay(key: string): void {
  touched.value = true
  draft.restDays = draft.restDays.filter((row) => row.key !== key)
}

function setRestDate(row: RestDayDraft, value: string | null): void {
  touched.value = true
  row.date = value ?? ''
}

function markTouched(): void {
  touched.value = true
}

// ─── Year (holidays of the chosen year) ───────────────────────────────────────

/** The holidays shown belong to the chosen year (the previous year's stay hidden while loading). */
const holidays = computed(() =>
  calendar.value && calendar.value.year === year.value ? calendar.value.statutoryHolidays : null,
)

function shiftYear(delta: number): void {
  year.value = Math.min(MAX_YEAR, Math.max(MIN_YEAR, year.value + delta))
}

// ─── Save ──────────────────────────────────────────────────────────────────────

async function onSave(): Promise<void> {
  if (!props.canUpdate) return
  saveError.value = null
  const found = validateWorkCalendarDraft(draft)
  errors.value = found
  if (found) return
  try {
    const saved = await saveCalendar(buildWorkCalendarPayload(draft))
    hydrate(saved)
    emit('saved', saved)
  } catch (err) {
    saveError.value = resolveWorkCalendarSaveError(err)
  }
}

function rowError(key: string): { date?: string; name?: string } {
  return errors.value?.restDays[key] ?? {}
}

function recurringLabel(date: string, recurring: boolean): string {
  if (!recurring) return 'Solo ese día'
  return `Cada año desde ${date.slice(0, 4)}`
}
</script>

<template>
  <div class="flex flex-col gap-5" data-testid="work-calendar-panel">
    <!-- Loading -->
    <div v-if="isLoading && !calendar" class="flex flex-col gap-3" aria-busy="true" data-testid="work-calendar-skeleton">
      <span class="sr-only">Cargando</span>
      <div v-for="n in 3" :key="n" class="hf-skeleton h-20 animate-pulse rounded-lg" aria-hidden="true" />
    </div>

    <!-- Error -->
    <div v-else-if="isError && !calendar" data-testid="work-calendar-error">
      <EmptyState
        kind="error"
        title="No se pudo cargar el calendario"
        action-label="Reintentar"
        action-test-id="work-calendar-retry"
        @action="() => refetch()"
      />
    </div>

    <template v-else-if="calendar">
      <p class="text-sm text-muted">
        Las vacaciones se cuentan solo en los días laborales de esta sucursal que no sean días festivos de ley
        ni días de descanso de la empresa.
      </p>

      <UAlert
        v-if="calendar.isDefault"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        title="Esta sucursal aún no tiene calendario guardado"
        description="Mientras tanto, las vacaciones se cuentan de lunes a viernes, sin los días festivos de ley."
        data-testid="work-calendar-default"
      />

      <UAlert
        v-if="canUpdate"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Los cambios se aplican también a solicitudes existentes"
        description="Al guardar, se recalculan los días y el saldo de vacaciones de todas las solicitudes, incluso las ya aprobadas."
        data-testid="work-calendar-recalc-warning"
      />

      <!-- 1. Working days -->
      <HfSectionCard title="Días laborales" :heading-level="3">
        <fieldset class="m-0 border-0 p-0">
          <legend class="mb-3 text-sm text-muted">
            {{ canUpdate ? 'Marca los días que trabaja esta sucursal.' : 'Días que trabaja esta sucursal.' }}
          </legend>
          <HfToggleChips
            :items="weekdayChips"
            :model-value="workingDayValues"
            label="Días laborales"
            :disabled="!canUpdate || isSaving"
            @update:model-value="setWorkingDays"
          />
          <p v-if="errors?.workingDays" class="mt-2 text-sm text-(--hf-danger)" role="alert">
            {{ errors.workingDays }}
          </p>
        </fieldset>
      </HfSectionCard>

      <!-- 2. Company rest days -->
      <HfSectionCard title="Días de descanso de la empresa" :heading-level="3">
        <div class="flex flex-col gap-4">
          <p class="text-sm text-muted">
            Se suman a los días festivos de ley y no cuentan como días de vacaciones. Si hay elecciones,
            agrega la jornada electoral como día de descanso de la empresa.
          </p>

          <!-- Editable -->
          <template v-if="canUpdate">
            <p v-if="draft.restDays.length === 0" class="text-sm text-muted" data-testid="rest-days-empty">
              Sin días de descanso propios.
            </p>
            <div
              v-for="(row, index) in draft.restDays"
              :key="row.key"
              class="flex flex-col gap-3 rounded-lg border border-default p-3"
              data-testid="rest-day-row"
            >
              <div class="grid gap-3 sm:grid-cols-2">
                <UFormField label="Fecha" required :error="rowError(row.key).date">
                  <EmployeeDateField
                    :model-value="row.date"
                    placeholder="Elegir fecha"
                    :testid="`rest-day-date-${index}`"
                    :disabled="isSaving"
                    portal-class="hf-theme hf-ui hf-form-overlay employees-form-portal"
                    @update:model-value="setRestDate(row, $event)"
                  />
                </UFormField>
                <UFormField label="Nombre" required :error="rowError(row.key).name">
                  <UInput
                    v-model="row.name"
                    :data-testid="`rest-day-name-${index}`"
                    :maxlength="REST_DAY_NAME_MAX"
                    placeholder="Ej.: Día de la Virgen de Guadalupe"
                    class="w-full"
                    :disabled="isSaving"
                    @update:model-value="markTouched"
                  />
                </UFormField>
              </div>
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <HfSwitchRow
                    v-model="row.recurring"
                    label="Se repite cada año"
                    :description="row.date ? `Desde ${row.date.slice(0, 4)} en adelante` : undefined"
                    on-label="Sí"
                    off-label="No"
                    :disabled="isSaving"
                    :test-id="`rest-day-recurring-${index}`"
                    @update:model-value="markTouched"
                  />
                </div>
                <UButton
                  icon="i-lucide-trash-2"
                  color="neutral"
                  variant="ghost"
                  :aria-label="`Quitar ${row.name.trim() || 'día de descanso'}`"
                  :disabled="isSaving"
                  @click="removeRestDay(row.key)"
                />
              </div>
            </div>
            <div>
              <UButton
                icon="i-lucide-plus"
                color="neutral"
                variant="outline"
                data-testid="rest-day-add"
                :disabled="isSaving"
                @click="addRestDay"
              >
                Agregar día de descanso
              </UButton>
            </div>
          </template>

          <!-- Read-only -->
          <template v-else>
            <p v-if="calendar.companyRestDays.length === 0" class="text-sm text-muted" data-testid="rest-days-empty">
              Sin días de descanso propios.
            </p>
            <ul v-else class="m-0 flex list-none flex-col gap-2 p-0">
              <li
                v-for="rest in calendar.companyRestDays"
                :key="`${rest.date}-${rest.name}`"
                class="flex flex-wrap items-baseline justify-between gap-2 text-sm"
                data-testid="rest-day-item"
              >
                <span class="font-medium">{{ rest.name }}</span>
                <span class="text-muted">
                  {{ formatCalendarDayLong(rest.date) }} · {{ recurringLabel(rest.date, rest.recurring) }}
                </span>
              </li>
            </ul>
          </template>
        </div>
      </HfSectionCard>

      <!-- 3. Legal holidays of the chosen year (read-only) -->
      <HfSectionCard title="Días festivos de ley" :heading-level="3">
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              aria-label="Año anterior"
              :disabled="year <= MIN_YEAR"
              @click="shiftYear(-1)"
            />
            <span class="hf-figure min-w-14 text-center font-semibold" data-testid="work-calendar-year" aria-live="polite">
              {{ year }}
            </span>
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              aria-label="Año siguiente"
              :disabled="year >= MAX_YEAR"
              @click="shiftYear(1)"
            />
          </div>
          <p class="text-sm text-muted">
            Los marca la Ley Federal del Trabajo (art. 74). Siempre se descansan y no se pueden cambiar.
          </p>
          <div v-if="!holidays" class="hf-skeleton h-24 animate-pulse rounded-lg" aria-busy="true" />
          <ul v-else class="m-0 flex list-none flex-col gap-2 p-0">
            <li
              v-for="holiday in holidays"
              :key="holiday.date"
              class="flex flex-wrap items-baseline justify-between gap-2 text-sm"
              data-testid="statutory-holiday"
            >
              <span class="font-medium">{{ holiday.name }}</span>
              <span class="text-muted">{{ formatCalendarDayLong(holiday.date) }}</span>
            </li>
          </ul>
        </div>
      </HfSectionCard>

      <!-- Save -->
      <div v-if="canUpdate" class="flex flex-col gap-2">
        <p v-if="saveError" class="text-sm text-(--hf-danger)" role="alert" data-testid="work-calendar-save-error">
          {{ saveError }}
        </p>
        <div class="flex justify-end">
          <UButton
            class="hf-primary-control"
            data-testid="work-calendar-save"
            :loading="isSaving"
            @click="onSave"
          >
            Guardar calendario
          </UButton>
        </div>
      </div>
    </template>
  </div>
</template>
