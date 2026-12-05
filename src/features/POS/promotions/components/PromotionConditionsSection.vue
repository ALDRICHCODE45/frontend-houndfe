<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { parseDate, CalendarDate } from '@internationalized/date'
import type { CustomerScope, DayOfWeek, PromotionFormState } from '../interfaces/promotion.types'
import { DAY_OPTIONS, CUSTOMER_SCOPE_OPTIONS } from '../composables/usePromotionForm'
import { usePromotionPriceLists } from '../composables/usePromotionPriceLists'
import { CUSTOMER_SCOPE } from '../constants/promotion.constants'
import { formatPetMatchHint } from '@/features/POS/customers/composables/useCustomerColumns'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import { HfSelectableRows, HfSwitchRow, HfToggleChips } from '@/core/shared/components/selection'

// ── Props & emits ─────────────────────────────────────────────────────────────

const props = withDefaults(
  defineProps<{
    modelValue: PromotionFormState
    mode: 'create' | 'edit'
    /** COT-11: names of the saved customers (id → name), from the read response. */
    customerLabels?: Record<string, string>
  }>(),
  {
    mode: 'create',
    customerLabels: () => ({}),
  },
)

const emit = defineEmits<{
  'update:modelValue': [state: PromotionFormState]
}>()

// ── Field update helper ───────────────────────────────────────────────────────

function updateField<K extends keyof PromotionFormState>(key: K, value: PromotionFormState[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

// ── Customer search ───────────────────────────────────────────────────────────

const customerSearchQuery = ref('')

// Lazy-loaded customers (only when SPECIFIC scope is active)
const { data: customerResults } = useQuery({
  queryKey: ['customers-search', customerSearchQuery],
  queryFn: async () => {
    const { customerApi } = await import('@/features/POS/customers/api/customer.api')
    const result = await customerApi.getPaginated({
      pageIndex: 0,
      pageSize: 20,
      sorting: [{ id: 'firstName', desc: false }],
      globalFilter: customerSearchQuery.value,
    })
    return result.data ?? []
  },
  enabled: () =>
    props.modelValue.customerScope === CUSTOMER_SCOPE.SPECIFIC &&
    customerSearchQuery.value.length > 0,
})

// Map customers to SelectMenu format; a match by pet name says why (handoff 27 §4).
const searchItems = computed(() =>
  (customerResults.value ?? []).map((customer) => {
    const petHint = formatPetMatchHint(customer)
    return {
      value: customer.id,
      label: `${customer.firstName} ${customer.lastName ?? ''}`.trim(),
      ...(petHint ? { description: petHint } : {}),
    }
  }),
)

// COT-11: the menu labels a selection only from its current items, so a saved
// customer, or one picked from an earlier search, showed its UUID. Every name
// ever seen is remembered, and the selected customers stay in the items.
const seenCustomerLabels = ref<Record<string, string>>({})
watch(
  searchItems,
  (items) => {
    if (items.length === 0) return
    const next = { ...seenCustomerLabels.value }
    for (const item of items) next[item.value] = item.label
    seenCustomerLabels.value = next
  },
  { immediate: true },
)

const UNKNOWN_CUSTOMER_LABEL = 'Cliente sin nombre'

const customerItems = computed(() => {
  const inResults = new Set(searchItems.value.map((item) => item.value))
  const selected = props.modelValue.customerIds
    .filter((id) => !inResults.has(id))
    .map((id) => ({
      value: id,
      label: seenCustomerLabels.value[id] || props.customerLabels[id] || UNKNOWN_CUSTOMER_LABEL,
    }))
  return [...selected, ...searchItems.value]
})

// ── Price list search ─────────────────────────────────────────────────────────

const { data: priceLists } = usePromotionPriceLists(() => props.modelValue.hasPriceLists)

// Map price lists to the picker's { value, label } items
const priceListItems = computed(() =>
  (priceLists.value ?? []).map((pl) => ({
    value: pl.id,
    label: pl.name,
  })),
)

// ── Customer helpers ──────────────────────────────────────────────────────────

const selectedCustomers = computed({
  get: () => props.modelValue.customerIds,
  set: (value) => updateField('customerIds', value),
})

// ── Price list helpers ────────────────────────────────────────────────────────

/**
 * Up to about 12 lists show whole as selectable rows; past that the list needs
 * search, so it is a multiple HfCombobox (design-system §Selección sin checkboxes).
 */
const PRICE_LIST_ROWS_MAX = 12
const priceListsAsRows = computed(() => priceListItems.value.length <= PRICE_LIST_ROWS_MAX)

/**
 * The pickers emit the next set in list order; the payload keeps its previous
 * order (kept ids in place, new ones appended), as the click-ordered menu did.
 */
function onPriceListsUpdate(next: readonly string[] | string | null) {
  const picked = Array.isArray(next) ? next : next ? [next] : []
  const current = props.modelValue.priceListIds
  const kept = current.filter((id) => picked.includes(id))
  const added = picked.filter((id) => !current.includes(id))
  updateField('priceListIds', [...kept, ...added])
}

// ── Customer scope helpers ────────────────────────────────────────────────────

/** Once limited, the scope is one of the limiting options («Todos» is the switch off). */
/**
 * Under «Qué clientes» the segments carry short labels so the segmented control
 * fits 390 without truncating «Solo clientes regi…» (T8 D5).
 */
const SHORT_SCOPE_LABELS: Partial<Record<CustomerScope, string>> = {
  [CUSTOMER_SCOPE.REGISTERED_ONLY]: 'Registrados',
  [CUSTOMER_SCOPE.SPECIFIC]: 'Específicos',
}
const limitedScopeOptions = CUSTOMER_SCOPE_OPTIONS.filter(
  (option) => option.value !== CUSTOMER_SCOPE.ALL,
).map((option) => ({ ...option, label: SHORT_SCOPE_LABELS[option.value] ?? option.label }))

function onLimitCustomers(limited: boolean) {
  updateField('customerScope', limited ? CUSTOMER_SCOPE.REGISTERED_ONLY : CUSTOMER_SCOPE.ALL)
}

// ── Day of week helpers ───────────────────────────────────────────────────────

function toggleDay(day: DayOfWeek) {
  const current = props.modelValue.daysOfWeek
  const updated = current.includes(day) ? current.filter((d) => d !== day) : [...current, day]
  updateField('daysOfWeek', updated)
}

/**
 * The chips emit the next set in week order; the payload keeps its previous
 * order (a new day is appended, a removed day leaves in place), so only the
 * toggled day changes.
 */
function onDaysUpdate(next: string[]) {
  const current = props.modelValue.daysOfWeek
  const toggled =
    next.find((day) => !current.includes(day as DayOfWeek)) ??
    current.find((day) => !next.includes(day))
  if (toggled) toggleDay(toggled as DayOfWeek)
}

// ── Date helpers ──────────────────────────────────────────────────────────────

/** Convert ISO string (YYYY-MM-DD) to CalendarDate for UCalendar */
function isoToCalendarDate(iso: string): CalendarDate | undefined {
  if (!iso) return undefined
  try {
    return parseDate(iso)
  } catch {
    return undefined
  }
}

/** Convert CalendarDate to ISO string (YYYY-MM-DD) */
function calendarDateToIso(date: CalendarDate | undefined): string {
  if (!date) return ''
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
}

/** Format CalendarDate for display */
function formatCalendarDate(date: CalendarDate | undefined): string {
  if (!date) return ''
  return new Intl.DateTimeFormat('es-AR', { year: 'numeric', month: 'long', day: 'numeric' }).format(
    new Date(date.year, date.month - 1, date.day),
  )
}

const startDateCalendar = computed({
  get: () => isoToCalendarDate(props.modelValue.startDate),
  set: (value) => updateField('startDate', calendarDateToIso(value)),
})

const endDateCalendar = computed({
  get: () => isoToCalendarDate(props.modelValue.endDate),
  set: (value) => updateField('endDate', calendarDateToIso(value)),
})

const formattedStartDate = computed(() => formatCalendarDate(startDateCalendar.value))
const formattedEndDate = computed(() => formatCalendarDate(endDateCalendar.value))

// ── Expose for testing ────────────────────────────────────────────────────────

defineExpose({ updateField })
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- ── Card 1: Vigencia ──────────────────────────────────────────────── -->
    <HfSectionCard title="Vigencia" data-testid="vigencia-section">
      <div class="promotions-conditions">
        <div class="promotions-condition">
          <HfSwitchRow
            :model-value="modelValue.hasVigencia"
            label="Limitar su uso a ciertas fechas"
            test-id="vigencia-switch"
            @update:model-value="updateField('hasVigencia', $event)"
          />

          <div
            v-if="modelValue.hasVigencia"
            class="promotions-condition__body grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <UFormField label="Fecha de inicio" name="startDate">
              <UPopover :ui="{ content: 'hf-theme hf-ui hf-form-overlay promotions-form-portal' }">
                <UButton
                  :label="formattedStartDate || 'Seleccionar fecha'"
                  icon="i-lucide-calendar"
                  color="neutral"
                  variant="outline"
                  class="w-full justify-start"
                  data-testid="start-date-input"
                />
                <template #content>
                  <UCalendar v-model="startDateCalendar" />
                </template>
              </UPopover>
            </UFormField>

            <UFormField label="Fecha de fin" name="endDate">
              <UPopover :ui="{ content: 'hf-theme hf-ui hf-form-overlay promotions-form-portal' }">
                <UButton
                  :label="formattedEndDate || 'Seleccionar fecha'"
                  icon="i-lucide-calendar"
                  color="neutral"
                  variant="outline"
                  class="w-full justify-start"
                  data-testid="end-date-input"
                />
                <template #content>
                  <UCalendar v-model="endDateCalendar" />
                </template>
              </UPopover>
            </UFormField>
          </div>
        </div>
      </div>
    </HfSectionCard>

    <!-- ── Card 2: Condiciones adicionales ──────────────────────────────── -->
    <HfSectionCard title="Condiciones adicionales" data-testid="conditions-section">
      <div class="promotions-conditions">
        <!-- Customer scope -->
        <div class="promotions-condition">
          <HfSwitchRow
            :model-value="modelValue.customerScope !== CUSTOMER_SCOPE.ALL"
            label="Limitar a ciertos clientes"
            test-id="customers-switch"
            @update:model-value="onLimitCustomers"
          />

          <div
            v-if="modelValue.customerScope !== CUSTOMER_SCOPE.ALL"
            class="promotions-condition__body flex flex-col gap-3"
          >
            <HfSegmented
              :model-value="modelValue.customerScope"
              :items="limitedScopeOptions"
              label="Qué clientes"
              data-testid="customer-scope"
              @update:model-value="updateField('customerScope', $event as CustomerScope)"
            />

            <!-- Specific customer search -->
            <div
              v-if="modelValue.customerScope === CUSTOMER_SCOPE.SPECIFIC"
              data-testid="customer-search-section"
              class="flex flex-col gap-2"
            >
              <!-- Customers stay a USelectMenu: HfCombobox filters a local list and has no
                   server search, and this list is fetched as the user types. -->
              <USelectMenu
                v-model="selectedCustomers"
                v-model:search-term="customerSearchQuery"
                multiple
                ignore-filter
                :items="customerItems"
                value-key="value"
                placeholder="Buscar clientes…"
                :search-input="{ placeholder: 'Escribe para buscar…', icon: 'i-lucide-search' }"
                aria-label="Clientes específicos"
                :ui="{ content: 'hf-theme hf-ui hf-form-overlay promotions-form-portal' }"
              />
            </div>
          </div>
        </div>

        <!-- Price lists -->
        <div class="promotions-condition">
          <HfSwitchRow
            :model-value="modelValue.hasPriceLists"
            label="Limitar a ciertas listas de precio"
            test-id="price-lists-switch"
            @update:model-value="updateField('hasPriceLists', $event)"
          />

          <div
            v-if="modelValue.hasPriceLists"
            data-testid="price-lists-select"
            class="promotions-condition__body flex flex-col gap-2"
          >
            <p v-if="priceListItems.length === 0" class="promotions-condition__hint">
              Cargando listas de precio…
            </p>
            <HfSelectableRows
              v-else-if="priceListsAsRows"
              :model-value="modelValue.priceListIds"
              :items="priceListItems"
              label="Listas de precio"
              @update:model-value="onPriceListsUpdate"
            />
            <HfCombobox
              v-else
              :model-value="modelValue.priceListIds"
              :items="priceListItems"
              multiple
              label="Listas de precio"
              placeholder="Elige listas de precio"
              @update:model-value="onPriceListsUpdate"
            />
          </div>
        </div>

        <!-- Days of week -->
        <div class="promotions-condition">
          <HfSwitchRow
            :model-value="modelValue.hasDaysOfWeek"
            label="Limitar a ciertos días de la semana"
            test-id="days-switch"
            @update:model-value="updateField('hasDaysOfWeek', $event)"
          />

          <div v-if="modelValue.hasDaysOfWeek" class="promotions-condition__body">
            <HfToggleChips
              :model-value="modelValue.daysOfWeek"
              :items="DAY_OPTIONS"
              label="Días de la semana"
              data-testid="days-of-week-section"
              @update:model-value="onDaysUpdate"
            />
          </div>
        </div>
      </div>
    </HfSectionCard>
  </div>
</template>
