<script setup lang="ts">
/**
 * SupportReportPeriod — the period of the support report: «Este mes», «Mes
 * anterior», «Últimos 30 días» or «Elegir fechas» on the project calendar (no
 * native date input), the same pattern as the customer statement. The label
 * reads the LAST INCLUDED day; the parent keeps the exclusive `to` and the
 * validation (≤ 366 days) and asks the server only with a valid period.
 *
 * Presentational: the parent owns the preset, the range and the message.
 */
import { computed, shallowRef, useId } from 'vue'
import type { CalendarDate } from '@internationalized/date'
import { parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
import {
  formatSupportReportPeriod,
  SUPPORT_REPORT_PRESETS,
  type SupportReportPresetId,
  type SupportReportRange,
} from '../utils/supportReport'

type CalendarRange = { start?: CalendarDate; end?: CalendarDate }

const props = defineProps<{
  preset: SupportReportPresetId | null
  range: SupportReportRange
  validationMessage: string | null
}>()
const emit = defineEmits<{ preset: [id: SupportReportPresetId]; days: [start: CalendarDate | undefined, end: CalendarDate | undefined] }>()

const uid = useId()
const calendarId = `${uid}-calendar`
const customOpen = shallowRef(false)

const periodLabel = computed(() => formatSupportReportPeriod(props.range.from, props.range.to) ?? 'Elige las fechas')
const calendarModel = computed<CalendarRange | undefined>(() => {
  const start = parseMexicoCityCalendarDate(props.range.from) ?? undefined
  const end = parseMexicoCityCalendarDate(props.range.to)?.subtract({ days: 1 })
  return start ? { start, end } : undefined
})

function pickDays(value: unknown) {
  const picked = (value ?? undefined) as CalendarRange | undefined
  emit('days', picked?.start, picked?.end)
}
</script>

<template>
  <div class="report-period">
    <div class="report-period__row">
      <div role="group" aria-label="Periodo" class="report-period__presets">
        <UButton
          v-for="option in SUPPORT_REPORT_PRESETS"
          :key="option.id"
          data-testid="support-report-preset"
          type="button"
          size="sm"
          :variant="preset === option.id ? 'soft' : 'outline'"
          :color="preset === option.id ? 'primary' : 'neutral'"
          :aria-pressed="preset === option.id ? 'true' : 'false'"
          class="min-h-11 justify-center"
          :class="preset === option.id ? 'font-semibold' : 'font-medium'"
          @click="emit('preset', option.id)"
        >
          {{ option.label }}
        </UButton>
        <UButton
          data-testid="support-report-custom"
          type="button"
          size="sm"
          :variant="preset === null ? 'soft' : 'outline'"
          :color="preset === null ? 'primary' : 'neutral'"
          icon="i-lucide-calendar"
          :trailing-icon="customOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="min-h-11 justify-center"
          :aria-expanded="customOpen ? 'true' : 'false'"
          :aria-controls="calendarId"
          @click="customOpen = !customOpen"
        >
          Elegir fechas
        </UButton>
      </div>
      <p class="report-period__label">
        <span class="sr-only">Periodo: </span>
        <b data-testid="support-report-period" class="hf-figure">{{ periodLabel }}</b>
      </p>
    </div>

    <div v-if="customOpen" :id="calendarId" class="report-period__calendar">
      <UCalendar
        data-testid="support-report-calendar"
        class="w-full min-w-0"
        range
        :model-value="calendarModel"
        @update:model-value="pickDays"
      />
      <p class="report-period__hint">Ambos días incluidos · hasta 366 días.</p>
    </div>

    <p v-if="validationMessage" data-testid="support-report-validation" role="alert" class="report-period__error">
      <UIcon name="i-lucide-circle-alert" class="report-period__error-icon" aria-hidden="true" />
      <span>{{ validationMessage }}</span>
    </p>
  </div>
</template>

<style scoped>
.report-period { display: grid; gap: 8px; min-width: 0; }
.report-period__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.report-period__presets { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
.report-period__label { color: var(--hf-muted); font-size: 13px; }
.report-period__label b { color: var(--hf-ink); font-weight: 600; }
.report-period__calendar { width: 100%; max-width: 22rem; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); padding: 12px; overflow-x: hidden; }
.report-period__hint { margin-top: 8px; color: var(--hf-muted); font-size: 12px; }
.report-period__error { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-danger); font-size: 12px; font-weight: 500; }
.report-period__error-icon { flex: none; width: 14px; height: 14px; margin-top: 1px; }
</style>
