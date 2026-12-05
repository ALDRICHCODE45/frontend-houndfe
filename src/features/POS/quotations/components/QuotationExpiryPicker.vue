<script setup lang="ts">
/**
 * `QuotationExpiryPicker.vue` — S6 / REQ-QTN-008 / REQ-UI-006 (T-UI-17/18/19).
 *
 * Wraps the project's `DateFieldPopover` (used across sales, employees,
 * and products) so the quotation expiry field matches the visual language
 * of the rest of the app. In read-only mode the component degrades to a
 * pure text label.
 *
 * Phase 3 added shortcut chips below the date input — "7 días", "15 días",
 * "30 días", "Sin expiración" — so the cashier can apply common presets
 * with one click instead of opening the calendar. The chips mirror the
 * Coco reference (`docs/redesign/quotations-detail-comparison.md` §1.5).
 *
 * Contract:
 *   - Props ↓
 *       expiresAt: ISO timestamp string or null
 *       readonly:  hides the picker + clear button + shortcut chips
 *   - Events ↑
 *       update:expiresAt: [isoString | null] — the END of the picked business
 *       day in America/Mexico_City (COT-04), never midnight UTC.
 *
 * Testids (Phase 3 additions):
 *   - chip container: expiry-chips
 *   - day chips:      expiry-chip-7 | expiry-chip-15 | expiry-chip-30
 *   - clear chip:     expiry-chip-none
 *   - active state:   data-active="true|false" on each chip
 */
import { computed } from 'vue'
import DateFieldPopover from '@/features/POS/sales/components/DateFieldPopover.vue'
import {
  expiryCalendarDay,
  mexicoCityDayInDays,
  mexicoCityEndOfDayIso,
} from '../utils/quotationExpiry.utils'

const props = withDefaults(
  defineProps<{
    expiresAt: string | null
    readonly?: boolean
    /**
     * Optional teleport boundary marker forwarded to the installed date
     * popover. Absent by default, so existing consumers keep their original
     * presentation and behavior.
     */
    portalClass?: string
  }>(),
  { readonly: false },
)

const emit = defineEmits<{
  'update:expiresAt': [value: string | null]
}>()

// COT-04: the date field works with the Mexico City business day; the API
// stores the instant that day ends (23:59:59.999 local), so the editor, the
// PDF and the real expiry name the same day.
const dateIso = computed<string | null>(() => expiryCalendarDay(props.expiresAt))

function handleDateUpdate(value: string | null): void {
  if (!value) {
    emit('update:expiresAt', null)
    return
  }
  const iso = mexicoCityEndOfDayIso(value)
  if (iso) emit('update:expiresAt', iso)
}

const displayFormatter = new Intl.DateTimeFormat('es-MX', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
})

const displayLabel = computed<string>(() => {
  const day = expiryCalendarDay(props.expiresAt)
  if (!day) return 'Sin expiración'
  // The calendar day is formatted at UTC noon so no zone can shift it.
  return displayFormatter.format(new Date(`${day}T12:00:00.000Z`))
})

// ── T-UI-17/18/19 — shortcut chips (REQ-UI-006) ─────────────────────────────
// Each day chip sets «today in Mexico City + N days», through the end of that
// day. "Sin expiración" emits `null`. A chip is active when the stored expiry
// falls on its day.

interface ShortcutChip {
  id: '7' | '15' | '30' | 'none'
  label: string
}

const DAY_CHIPS: readonly ShortcutChip[] = [
  { id: '7', label: '7 días' },
  { id: '15', label: '15 días' },
  { id: '30', label: '30 días' },
  { id: 'none', label: 'Sin expiración' },
]

const activeChipId = computed<string | null>(() => {
  const day = expiryCalendarDay(props.expiresAt)
  if (!day) return 'none'
  for (const days of [7, 15, 30] as const) {
    if (mexicoCityDayInDays(days) === day) return String(days)
  }
  return null
})

function isChipActive(id: ShortcutChip['id']): boolean {
  return activeChipId.value === id
}

function handleChipClick(chip: ShortcutChip): void {
  if (chip.id === 'none') {
    emit('update:expiresAt', null)
    return
  }
  const iso = mexicoCityEndOfDayIso(mexicoCityDayInDays(Number(chip.id)))
  if (iso) emit('update:expiresAt', iso)
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="quotation-expiry-picker">
    <p class="text-sm font-medium text-muted">Expira</p>

    <p v-if="readonly" class="text-sm font-medium text-highlighted" data-testid="expiry-display">
      {{ displayLabel }}
    </p>

    <div v-else class="flex flex-col gap-3" data-testid="expiry-editable">
      <div class="flex flex-wrap items-center gap-3">
        <DateFieldPopover
          :model-value="dateIso"
          :disabled="readonly"
          placeholder="Elige una fecha"
          testid="expiry-date-field"
          :portal-class="portalClass"
          @update:model-value="handleDateUpdate"
        />
        <button
          v-if="props.expiresAt"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-default px-3 py-2 text-sm font-medium hover:bg-elevated"
          data-testid="expiry-clear-button"
          @click="emit('update:expiresAt', null)"
        >
          <UIcon name="i-lucide-x" class="h-4 w-4" />
          Quitar expiración
        </button>
      </div>

      <!-- T-UI-17/18/19 — shortcut chips. Inactive = white outlined pill;
           active = action-tinted background with action text. The
           data-active attribute drives the visual state via Tailwind
           arbitrary-value utilities. -->
      <div class="flex flex-wrap items-center gap-2" data-testid="expiry-chips">
        <button
          v-for="chip in DAY_CHIPS"
          :key="chip.id"
          type="button"
          class="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors"
          :class="
            isChipActive(chip.id)
              ? 'border-[var(--hf-action)] bg-[var(--hf-active-soft)] text-[var(--hf-action)]'
              : 'border-default bg-default text-muted hover:bg-elevated'
          "
          :data-testid="`expiry-chip-${chip.id}`"
          :data-active="isChipActive(chip.id) ? 'true' : 'false'"
          @click="handleChipClick(chip)"
        >
          {{ chip.label }}
        </button>
      </div>
    </div>
  </div>
</template>
