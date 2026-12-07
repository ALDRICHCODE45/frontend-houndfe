<script setup lang="ts">
/**
 * EmployeeDateField — HR date picker (AUTH-RRHH-01/02).
 *
 * HR records facts that already happened (hire date, sick leave, retroactive
 * raises, terminations, expired documents), so unlike the shared sales picker
 * this field has NO implicit minimum: `minIso`/`maxIso` restrict the calendar
 * only when a screen passes them. The value is an exact `YYYY-MM-DD` calendar
 * day; no JS Date is involved in selection, so no time zone shifts the day.
 * Picking a day closes the popover, like the other date fields (T7 / L11);
 * «Limpiar» keeps it open so another day can be chosen.
 */
import { computed, ref } from 'vue'
import type { CalendarDate } from '@internationalized/date'
import { parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'

const props = withDefaults(
  defineProps<{
    /** ISO date (YYYY-MM-DD), '' or null when unset. */
    modelValue: string | null
    placeholder?: string
    disabled?: boolean
    /** Optional earliest selectable day (YYYY-MM-DD). Null = no limit. */
    minIso?: string | null
    /** Optional latest selectable day (YYYY-MM-DD). Null = no limit. */
    maxIso?: string | null
    testid?: string
    /** Teleport boundary marker forwarded to the popover content root. */
    portalClass?: string
  }>(),
  {
    placeholder: 'Elegir fecha',
    disabled: false,
    minIso: null,
    maxIso: null,
    testid: 'date-field-popover',
    portalClass: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [iso: string | null]
}>()

const DATE_LABEL = new Intl.DateTimeFormat('es-MX', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
})

function formatCalendarDate(date: CalendarDate | null | undefined): string {
  if (!date) return ''
  // Format the calendar day at UTC noon so no zone can move it to another day.
  // setUTCFullYear keeps years 1–99 (Date.UTC would map them to 1900–1999).
  const instant = new Date(Date.UTC(2000, 0, 1, 12))
  instant.setUTCFullYear(date.year, date.month - 1, date.day)
  return DATE_LABEL.format(instant)
}

const open = ref(false)

const calendarValue = computed({
  get: () => parseMexicoCityCalendarDate(props.modelValue) ?? undefined,
  set: (value: CalendarDate | undefined) => {
    emit('update:modelValue', value ? value.toString() : null)
    if (value) open.value = false
  },
})

const minDate = computed(() => parseMexicoCityCalendarDate(props.minIso) ?? undefined)
const maxDate = computed(() => parseMexicoCityCalendarDate(props.maxIso) ?? undefined)

const formattedLabel = computed(() => formatCalendarDate(calendarValue.value))

const rangeHint = computed(() => {
  if (minDate.value && maxDate.value) {
    return `Del ${formatCalendarDate(minDate.value)} al ${formatCalendarDate(maxDate.value)}`
  }
  if (minDate.value) return `Desde el ${formatCalendarDate(minDate.value)}`
  if (maxDate.value) return `Hasta el ${formatCalendarDate(maxDate.value)}`
  return ''
})

const CALENDAR_UI = {
  cellTrigger: 'data-disabled:line-through data-disabled:opacity-40 data-disabled:cursor-not-allowed',
}

function clearDate() {
  emit('update:modelValue', null)
}
</script>

<template>
  <UPopover v-model:open="open" :disabled="disabled" :ui="portalClass ? { content: portalClass } : undefined">
    <UButton
      :label="formattedLabel || placeholder"
      icon="i-lucide-calendar"
      color="neutral"
      variant="outline"
      class="w-full justify-start"
      :disabled="disabled"
      :data-testid="testid"
    />

    <template #content>
      <div class="p-2">
        <UCalendar
          v-model="calendarValue"
          :min-value="minDate"
          :max-value="maxDate"
          :ui="CALENDAR_UI"
        />
        <p v-if="rangeHint" class="mt-1 px-1 text-xs text-muted" data-testid="date-field-range-hint">
          {{ rangeHint }}
        </p>
        <div v-if="modelValue" class="mt-2 flex justify-end">
          <UButton
            color="error"
            variant="ghost"
            size="xs"
            label="Limpiar"
            icon="i-lucide-x"
            :data-testid="`${testid}-clear`"
            @click="clearDate"
          />
        </div>
      </div>
    </template>
  </UPopover>
</template>
