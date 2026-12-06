<script setup lang="ts">
/**
 * Birth date of a pet (audit CLIENTES-11): future days cannot be picked, the calendar opens on the
 * chosen date or two years ago (a birth date is usually years back) and announces itself in Spanish.
 * The generic `DateFieldPopover` of the sale is for due dates (minimum today), so this one is local.
 */
import { computed } from 'vue'
import { CalendarDate, parseDate } from '@internationalized/date'

const props = withDefaults(
  defineProps<{
    /** ISO date (YYYY-MM-DD) or null when unset. */
    modelValue: string | null
    /** Today in the business timezone (YYYY-MM-DD), the last pickable day. */
    todayIso: string
    /** First pickable day (YYYY-MM-DD). */
    minIso?: string
    placeholder?: string
    testid?: string
  }>(),
  { minIso: '1950-01-01', placeholder: 'Elegir fecha de nacimiento', testid: 'pet-birth-date' },
)

const emit = defineEmits<{ 'update:modelValue': [iso: string | null] }>()

function toCalendarDate(iso: string | null | undefined): CalendarDate | undefined {
  if (!iso) return undefined
  try {
    return parseDate(iso)
  } catch {
    return undefined
  }
}

const maxDate = computed(() => toCalendarDate(props.todayIso))
const minDate = computed(() => toCalendarDate(props.minIso))
const value = computed({
  get: () => toCalendarDate(props.modelValue),
  set: (date: CalendarDate | undefined) => emit('update:modelValue', date ? date.toString() : null),
})
/** The month shown when the calendar opens. */
const initialMonth = computed(() => value.value ?? maxDate.value?.subtract({ years: 2 }))

const label = computed(() => {
  const date = value.value
  if (!date) return ''
  return new Intl.DateTimeFormat('es-MX', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(date.year, date.month - 1, date.day)),
  )
})
</script>

<template>
  <UPopover>
    <UButton
      :label="label || placeholder"
      icon="i-lucide-calendar"
      color="neutral"
      variant="outline"
      class="w-full justify-start"
      :data-testid="testid"
    />

    <template #content>
      <div class="p-2">
        <UCalendar
          v-model="value"
          :default-placeholder="initialMonth"
          :min-value="minDate"
          :max-value="maxDate"
          calendar-label="Fecha de nacimiento"
          :data-testid="`${testid}-calendar`"
        />
        <div v-if="modelValue" class="mt-2 flex justify-end">
          <UButton
            color="error"
            variant="ghost"
            size="xs"
            label="Limpiar"
            icon="i-lucide-x"
            :data-testid="`${testid}-clear`"
            @click="emit('update:modelValue', null)"
          />
        </div>
      </div>
    </template>
  </UPopover>
</template>
