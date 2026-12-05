<script setup lang="ts">
import { computed } from 'vue'
import { parseDate, CalendarDate, today, getLocalTimeZone } from '@internationalized/date'

const props = withDefaults(
  defineProps<{
    /** ISO date (YYYY-MM-DD) or null when unset. */
    modelValue: string | null
    /** Placeholder label when no date is picked. */
    placeholder?: string
    /** Disable interaction. */
    disabled?: boolean
    /** Minimum selectable date as ISO (YYYY-MM-DD). Defaults to today. */
    minIso?: string | null
    /** Optional data-testid for the trigger button. */
    testid?: string
    /**
     * Optional teleport boundary marker forwarded to the installed popover
     * content root. Absent by default, which preserves every existing
     * consumer's original presentation and behavior.
     */
    portalClass?: string
  }>(),
  {
    placeholder: 'Elegir fecha',
    disabled: false,
    minIso: null,
    testid: 'date-field-popover',
  },
)

const emit = defineEmits<{
  'update:modelValue': [iso: string | null]
}>()

function isoToCalendarDate(iso: string | null): CalendarDate | undefined {
  if (!iso) return undefined
  try {
    return parseDate(iso)
  } catch {
    return undefined
  }
}

function calendarDateToIso(date: CalendarDate | undefined): string | null {
  if (!date) return null
  return date.toString()
}

function formatCalendarDate(date: CalendarDate | undefined): string {
  if (!date) return ''
  return new Intl.DateTimeFormat('es-AR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date.toDate(getLocalTimeZone()))
}

const calendarValue = computed({
  get: () => isoToCalendarDate(props.modelValue),
  set: (value) => emit('update:modelValue', calendarDateToIso(value)),
})

const minCalendarDate = computed(() => {
  if (props.minIso) {
    const parsed = isoToCalendarDate(props.minIso)
    if (parsed) return parsed
  }
  return today(getLocalTimeZone())
})

const formattedLabel = computed(() => formatCalendarDate(calendarValue.value))
// VENTAS-28: the days before the minimum are struck and dimmed, and the rule is written down.
const minHint = computed(() => `Solo desde el ${formatCalendarDate(minCalendarDate.value)}`)
const CALENDAR_UI = {
  cellTrigger: 'data-disabled:line-through data-disabled:opacity-40 data-disabled:cursor-not-allowed',
}

function clearDate() {
  emit('update:modelValue', null)
}
</script>

<template>
  <UPopover :disabled="disabled" :ui="portalClass ? { content: portalClass } : undefined">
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
        <UCalendar v-model="calendarValue" :min-value="minCalendarDate" :ui="CALENDAR_UI" />
        <p class="mt-1 px-1 text-xs text-muted" data-testid="date-field-min-hint">{{ minHint }}</p>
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
