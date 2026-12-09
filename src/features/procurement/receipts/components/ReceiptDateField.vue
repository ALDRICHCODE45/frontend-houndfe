<script setup lang="ts">
import { computed } from 'vue'
import { parseDateTime, type CalendarDate, type CalendarDateTime } from '@internationalized/date'
import { calendarPartsToDateString, parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
// The system date field (design system: never a native date input) over the plain strings the receipt keeps:
// 'YYYY-MM-DD', or with `withTime` the local wall time 'YYYY-MM-DDTHH:mm' that serializeReceipt sends as an instant.
const props = defineProps<{ label: string; withTime?: boolean; disabled?: boolean; invalid?: boolean }>()
const model = defineModel<string>({ required: true })
const WALL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const pad = (value: number) => String(value).padStart(2, '0')
const value = computed<CalendarDate | CalendarDateTime | undefined>(() => {
  if (!props.withTime) return parseMexicoCityCalendarDate(model.value) ?? undefined
  if (!WALL_TIME.test(model.value)) return undefined
  try { return parseDateTime(model.value) } catch { return undefined }
})
function update(next: unknown) {
  if (!next) { model.value = ''; return }
  const day = calendarPartsToDateString(next)
  if (!day) return
  if (!props.withTime) { model.value = day; return }
  const { hour, minute } = next as { hour?: number; minute?: number }
  model.value = `${day}T${pad(hour ?? 0)}:${pad(minute ?? 0)}`
}
</script>

<template>
  <UInputDate
    :model-value="value" :granularity="withTime ? 'minute' : 'day'" :hour-cycle="withTime ? 24 : undefined" :disabled="disabled"
    :aria-label="label" :aria-invalid="invalid ? 'true' : undefined" class="w-full" :ui="{ base: 'min-h-11' }"
    @update:model-value="update"
  />
</template>
