<script setup lang="ts">
/**
 * CashSaleSessionPicker — explicit Caja↔charge binding control (T6 / S3).
 *
 * Presentational only: it renders the eligible own/OPEN rows the parent hands it
 * and emits the explicit selection/page changes upward. Every rule (identity
 * scoping, own/OPEN/tenant filtering, paging, eligibility) lives in the single
 * `useCashSaleSession` instance owned by `PaymentModal`, so the picker can never
 * hold a second, disagreeing view of the same selection.
 *
 * Selecting a session is the ONLY way a charge becomes bound; clearing it
 * restores the legacy unbound charge. There is no automatic assignment of the
 * first, sole or previous session.
 *
 * Each till reads as its register name and opening time («Caja Principal · abierta 9:12»),
 * never as a raw session id. `allowUnbound: false` (the debt payment, where every cash payment
 * needs a till) drops every «sin caja / sin vincular» choice and copy.
 */
import { computed } from 'vue'
import type { CashSession } from '@/features/POS/cash-register/interfaces/cash.types'
import { cashSessionLabel } from '../utils/cashSessionLabel.utils'

const props = withDefaults(defineProps<{
  /** The eligible rows of the CURRENT page (own + OPEN + current tenant). */
  sessions: CashSession[]
  /** The explicit selection held by the parent, or `null` when unbound. */
  selectedId: string | null
  /** Whether the selection is revalidated against the current rows. */
  isSelectionEligible: boolean
  isFetching: boolean
  isError: boolean
  page: number
  pageCount: number
  /** The unfiltered total (all statuses) — never claimed as a filtered total. */
  total: number
  /**
   * Optional teleport boundary marker forwarded to the installed Select's
   * `ui.content`. Absent by default, so the listbox keeps its native defaults.
   */
  portalClass?: string
  /** Register names by id, to name each till. Unknown registers read «Caja». */
  registerNames?: Record<string, string>
  /** Whether charging without a till is a choice (POS charge: yes; debt payment: no). */
  allowUnbound?: boolean
  /** Injected clock (tests). */
  now?: () => Date
}>(), {
  portalClass: undefined,
  registerNames: () => ({}),
  allowUnbound: true,
  now: () => new Date(),
})

const emit = defineEmits<{
  'update:selectedId': [id: string | null]
  'update:page': [page: number]
}>()

const selectValue = computed<string>({
  get: () => props.selectedId ?? '',
  set: (value) => {
    emit('update:selectedId', typeof value === 'string' && value !== '' ? value : null)
  },
})

function labelOf(session: CashSession): string {
  return cashSessionLabel(session, props.registerNames, props.now())
}

const selectItems = computed(() =>
  props.sessions.map((session) => ({ label: labelOf(session), value: session.id })),
)

/** A chosen id that the current rows cannot revalidate: warn, never fall back. */
const isStaleSelection = computed(() => props.selectedId !== null && !props.isSelectionEligible)

/** The chosen till by name; one the rows no longer carry reads as «La caja elegida». */
const staleName = computed(() => {
  const session = props.sessions.find((row) => row.id === props.selectedId)
  return session ? `La caja elegida (${labelOf(session)})` : 'La caja elegida'
})

function clear() {
  emit('update:selectedId', null)
}
</script>

<template>
  <section data-testid="cash-session-binding" class="space-y-2 sales-pos-cash-session">
    <UFormField label="Sesión de caja">
      <div class="space-y-2">
        <USelect
          :model-value="selectValue"
          data-testid="cash-session-select"
          class="w-full"
          :items="selectItems"
          :disabled="isFetching"
          :ui="portalClass ? { content: portalClass } : undefined"
          :placeholder="allowUnbound ? 'Sin caja' : 'Elige una caja'"
          @update:model-value="selectValue = $event"
        />

        <p v-if="isFetching" class="text-xs text-muted" data-testid="cash-session-loading">
          Cargando sesiones de caja…
        </p>
        <p v-else-if="isError" class="text-xs text-error" data-testid="cash-session-error">
          <template v-if="allowUnbound">No se pudieron cargar las sesiones de caja. Reintenta o cobra sin vincular.</template>
          <template v-else>No se pudieron cargar tus cajas abiertas.</template>
        </p>
        <p
          v-else-if="sessions.length === 0"
          class="text-xs text-muted"
          data-testid="cash-session-empty"
        >
          No hay sesiones de caja abiertas propias para vincular.
        </p>

        <p v-if="isStaleSelection" class="text-xs text-warning" data-testid="cash-session-stale">
          {{ staleName }} ya no está disponible. {{ allowUnbound ? 'Elige otra o cobra sin vincular.' : 'Elige otra.' }}
        </p>

        <UButton
          v-if="allowUnbound && selectedId !== null"
          data-testid="cash-session-clear"
          type="button"
          color="neutral"
          variant="ghost"
          size="xs"
          @click="clear"
        >
          Cobrar sin vincular a caja
        </UButton>
      </div>
    </UFormField>

    <div v-if="pageCount > 1" class="flex items-center justify-between gap-2 text-xs text-muted">
      <UButton
        data-testid="cash-session-prev-page"
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        :disabled="page <= 1 || isFetching"
        @click="emit('update:page', page - 1)"
      >
        Anterior
      </UButton>
      <span data-testid="cash-session-page">
        Página {{ page }} de {{ pageCount }} · {{ total }} sesiones
      </span>
      <UButton
        data-testid="cash-session-next-page"
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        :disabled="page >= pageCount || isFetching"
        @click="emit('update:page', page + 1)"
      >
        Siguiente
      </UButton>
    </div>
  </section>
</template>
