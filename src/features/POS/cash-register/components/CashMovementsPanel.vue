<script setup lang="ts">
/**
 * Manual cash movements (cash-in / cash-out) plus the movement history.
 *
 * Two INDEPENDENT gates, per the backend contract:
 *
 *   1. HISTORY (blind window). Pre-submission the backend returns
 *      `movements: []` and discloses no movement metadata, so the history is
 *      never rendered while `blind` is true — even if a stale/malformed payload
 *      still carries movements. This does NOT depend on the session status: the
 *      contract's example A is an OWNER session with `status: OPEN` and
 *      `blind: true`.
 *
 *   2. COMMANDS (ownership + writability). Because example A is still OPEN it is
 *      WRITABLE, so its owner keeps the manual command forms even while blind.
 *      Commands therefore require BOTH a writable session and the caller being
 *      the session's cashier; a non-owner never gets them, and a frozen session
 *      (`COUNTING`+) rejects them server-side (`CASH_SESSION_NOT_WRITABLE`).
 *
 *   3. LAST ENTRY (S9, owner L8). While blind, after a cash in/out the cashier
 *      sees only the confirmation of that last entry — built from the POST
 *      response the view hands in as `lastMovement` — never a list or a total.
 *
 *   4. SALE (handoff 53, CAJA-11). A movement of a sale shows the full folio
 *      (`saleFolio ?? «Venta sin folio»`), linked by `saleId` — never `sourceId`,
 *      which is a payment/settlement id — to `/pos/ventas/:id` only with
 *      `read:Sale` (`canOpenSales`); otherwise plain text. Manual movements and
 *      older payloads without the keys show nothing.
 *
 *   5. MOVED SALES (ODD move-sale T4, doc 79 §7.1, §7.2). SALE_MOVED_OUT / IN rows name the other
 *      branch and its folio («Folio en Norte: A-…»); a correction after the cut (`afterClose: true`) is
 *      marked «Corrección después del corte» and left out of the cash total (the cut's expected cash
 *      is frozen); the session's `postCloseCorrections` show as their own section, never while blind.
 */
import { computed, ref } from 'vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { TableColumn } from '@/core/shared/types/table.types'
import { pesosToCents } from '../utils/cash-input'
import { blindSafeDetail, isCashSessionWritable } from '../composables/cashRules'
import type { CashMovementKind, CashSessionDetail } from '../interfaces/cash.types'
import { CASH_SESSION_STATUS_LABELS } from '../utils/cash-status'
import { saleFolioLabel } from '../closing/closingView'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import CashPostCloseCorrections from '../closing/CashPostCloseCorrections.vue'
import { movementOtherBranchLine, movementTitle, parsePostCloseCorrections } from '../utils/postCloseCorrections'

type CashMovement = CashSessionDetail['movements'][number]

/** The last manual entry recorded from this screen (POST response + its reason). */
export interface CashLastMovement {
  id: string
  kind: 'CASH_IN' | 'CASH_OUT'
  deltaCents: number
  occurredAt: string
  reason: string
}

const props = withDefaults(
  defineProps<{
    detail?: CashSessionDetail | null
    /** Authenticated caller id — ownership of the session is enforced against it. */
    currentUserId?: string | null
    canCashIn?: boolean
    canCashOut?: boolean
    submitting?: boolean
    errorMessage?: string | null
    /** The session detail is loading or failed: the history shows its skeleton or error. */
    loading?: boolean
    error?: boolean
    /** S9: confirmation of the last entry recorded here; never a list. */
    lastMovement?: CashLastMovement | null
    /** `read:Sale`: the sale folio links to `/pos/ventas/:id`. */
    canOpenSales?: boolean
  }>(),
  {
    detail: null,
    currentUserId: null,
    canCashIn: false,
    canCashOut: false,
    submitting: false,
    errorMessage: null,
    loading: false,
    error: false,
    lastMovement: null,
    canOpenSales: false,
  },
)

const emit = defineEmits<{
  submit: [payload: { kind: 'CASH_IN' | 'CASH_OUT'; amountCents: number; reason: string }]
  refresh: []
}>()

// The words of each kind (also kept for the exhaustiveness of CashMovementKind); moved rows read
// through `movementTitle`, which names the other branch when the row carries it.
const MOVEMENT_LABELS: Record<CashMovementKind, string> = {
  CASH_IN: 'Entrada manual',
  CASH_OUT: 'Salida manual',
  SALE_PAYMENT: 'Cobro de venta',
  SALE_CHANGE: 'Cambio de venta',
  REFUND_SETTLEMENT: 'Liquidación de reembolso',
  DRIVER_HANDOVER: 'Efectivo de repartidor',
  // ODD move-sale T3 (doc 79 §6): without `otherBranch` the row does not name it.
  SALE_MOVED_OUT: 'Venta movida a otra sucursal',
  SALE_MOVED_IN: 'Venta movida desde otra sucursal',
}

const right = { class: { th: 'text-right', td: 'text-right' } }
// Totals row (premium tables S5): the count of movements and the CASH movements netted from
// their signed deltaCents (CAJA-10), formatted like the cells.
const columns: TableColumn<CashMovement, unknown>[] = [
  {
    id: 'kind',
    header: 'Tipo',
    enableSorting: false,
    meta: { total: { kind: 'count', label: (n) => `${n} ${n === 1 ? 'movimiento' : 'movimientos'}` } },
  },
  { id: 'time', header: 'Fecha', enableSorting: false },
  { id: 'channel', header: 'Canal', enableSorting: false },
  {
    id: 'amount',
    header: 'Importe',
    enableSorting: false,
    // CAJA-10: card and transfer payments are listed but never added to the cash total.
    meta: {
      ...right,
      total: {
        kind: 'custom',
        // ODD move-sale T4: a correction after the cut never changed the cut's expected cash.
        compute: (rows) =>
          `Efectivo: ${formatCentsMXN(
            rows.reduce((sum, movement) => sum + (movement.method === 'CASH' && movement.afterClose !== true ? movement.deltaCents : 0), 0),
          )}`,
      },
    },
  },
  { id: 'reason', header: 'Motivo', enableSorting: false },
]

// Column layout saved per user in this browser (order, pins, widths, visibility, density).
const layout = useTablePreferences({
  persistKey: 'pos-cash-movements',
  columnIds: columns.map((column) => column.id ?? ''),
})
const { columnOrder, columnPinning, columnSizing, columnVisibility, density } = layout

const emptyState = {
  title: 'Aún no hay movimientos',
  description: 'Las ventas y las entradas o salidas de esta sesión aparecerán aquí.',
}

const movementLabel = (movement: CashMovement) =>
  movement.kind === 'SALE_MOVED_OUT' || movement.kind === 'SALE_MOVED_IN' ? movementTitle(movement) : MOVEMENT_LABELS[movement.kind]
const isAfterClose = (movement: CashMovement) => movement.afterClose === true

/** The sale a movement belongs to, or `null` (manual / unattributed / older backend). */
function movementSale(movement: CashMovement): { id: string | null; label: string } | null {
  const id = movement.saleId?.trim() || null
  if (!id && !movement.saleFolio?.trim()) return null
  return { id, label: saleFolioLabel(movement.saleFolio) }
}
const saleRoute = (saleId: string) => ({ name: 'pos-sale-detail', params: { id: saleId } })

const safeDetail = computed(() => blindSafeDetail(props.detail))
const session = computed(() => safeDetail.value?.session ?? null)
const blind = computed(() => session.value?.blind === true)
const writable = computed(() => isCashSessionWritable(session.value))
const movements = computed(() => [...(safeDetail.value?.movements ?? [])])
// ODD move-sale T4 (doc 79 §7.1): `[]` in the blind window (blindSafeDetail) and on an open till.
const corrections = computed(() => (blind.value ? [] : parsePostCloseCorrections(safeDetail.value?.postCloseCorrections)))
const hasAfterCloseRows = computed(() => movements.value.some(isAfterClose))
/** The history area is a table state of its own while loading, failing or open. */
const showHistory = computed(
  () => props.loading || props.error || (Boolean(safeDetail.value) && !blind.value),
)

/**
 * Why a session no longer takes movements, in its own words: a frozen count is
 * a warning (it is in progress); a declared or closed session is settled.
 */
const closedNote = computed(() => {
  const status = session.value?.status
  if (!status || writable.value) return null
  return {
    text: `La sesión está ${CASH_SESSION_STATUS_LABELS[status].toLowerCase()}: no se pueden registrar movimientos.`,
    warning: status === 'COUNTING',
  }
})

/** Only the session's own cashier may register manual movements. */
const isOwner = computed(
  () => Boolean(props.currentUserId) && session.value?.cashierUserId === props.currentUserId,
)

const timeFormatter = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' })

/** «Salida de $350.00 registrada a las 15:12 · motivo» — the only trace while blind. */
const lastMovementText = computed(() => {
  const last = props.lastMovement
  if (!last) return null
  const word = last.kind === 'CASH_IN' ? 'Entrada' : 'Salida'
  const at = Number.isNaN(Date.parse(last.occurredAt))
    ? ''
    : ` a las ${timeFormatter.format(new Date(last.occurredAt))}`
  return `${word} de ${formatCentsMXN(Math.abs(last.deltaCents))} registrada${at} · ${last.reason}`
})

const amountInput = ref('')
const reasonInput = ref('')
const localError = ref<string | null>(null)

const parsedAmount = computed<number | null>(() => {
  try {
    return pesosToCents(amountInput.value)
  } catch {
    return null
  }
})

function submit(kind: 'CASH_IN' | 'CASH_OUT') {
  if (!writable.value) {
    localError.value = 'La sesión está congelada: no admite movimientos.'
    return
  }
  if (!isOwner.value) {
    localError.value = 'Solo la persona responsable de la sesión registra movimientos.'
    return
  }
  const amountCents = parsedAmount.value
  if (amountCents === null) {
    localError.value = 'Ingresa un importe en pesos con hasta dos decimales.'
    return
  }
  if (amountCents === 0) {
    localError.value = 'El movimiento debe ser mayor a cero.'
    return
  }
  const reason = reasonInput.value.trim()
  if (!reason) {
    localError.value = 'El motivo es obligatorio para un movimiento manual.'
    return
  }
  localError.value = null
  emit('submit', { kind, amountCents, reason })
  amountInput.value = ''
  reasonInput.value = ''
}
</script>

<template>
  <section class="cash-list-section" data-testid="cash-movements">
    <header class="cash-list-header">
      <h2 class="cash-list-title">Movimientos de efectivo</h2>
    </header>

    <p
      v-if="!showHistory && !safeDetail"
      class="text-sm text-muted"
      data-testid="cash-movements-empty-detail"
    >
      Selecciona una sesión para ver sus movimientos.
    </p>

    <template v-else>
      <!-- S9: the only trace of a blind entry is its own confirmation. -->
      <p
        v-if="lastMovementText"
        class="cash-status-note"
        role="status"
        data-testid="cash-movement-last"
      >
        <UIcon name="i-lucide-check" class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ lastMovementText }}</span>
      </p>
      <!-- HISTORY: hidden in the blind window, independent of the status. -->
      <div
        v-if="!showHistory && blind"
        class="cash-callout"
        data-testid="cash-movements-history-hidden"
      >
        <UIcon name="i-lucide-eye-off" class="cash-callout-icon" aria-hidden="true" />
        <p>
          <strong>Conteo ciego</strong><br />
          <span class="cash-meta-wrap"
            >Durante tu turno no ves ventas, lo esperado ni la lista de movimientos. Se muestran al
            enviar tu declaración. Lo que registres aquí sí cuenta para lo esperado.</span
          >
        </p>
      </div>
      <div
        v-else-if="showHistory"
        data-testid="cash-movements-table"
        role="region"
        aria-label="Historial de movimientos de la sesión"
      >
        <AppDataTable
          v-model:column-order="columnOrder"
          v-model:column-pinning="columnPinning"
          v-model:column-sizing="columnSizing"
          v-model:column-visibility="columnVisibility"
          v-model:density="density"
          :persist-layout="true"
          :show-toolbar="false"
          :columns="columns"
          :data="movements"
          :loading="loading"
          :error="error"
          error-message="No se pudieron cargar los movimientos"
          :empty-state="emptyState"
          display-mode="auto"
          mobile-render="cards"
          class="hf-data-table cash-table-surface"
          @refresh="emit('refresh')"
          @reset-columns="layout.reset"
        >
          <template #kind-cell="{ row }">
            <span
              class="hf-row-primary cash-row-link"
              :data-testid="`cash-movement-${row.original.id}`"
              >{{ movementLabel(row.original) }}</span
            >
            <span
              v-if="movementSale(row.original)"
              class="movement-sale hf-row-secondary"
              :data-testid="`cash-movement-sale-${row.original.id}`"
            >
              <RouterLink
                v-if="canOpenSales && movementSale(row.original)?.id"
                :to="saleRoute(movementSale(row.original)!.id!)"
                class="movement-sale-link"
                :aria-label="`Ver venta ${movementSale(row.original)!.label}`"
                >{{ movementSale(row.original)!.label }}</RouterLink
              >
              <template v-else>{{ movementSale(row.original)!.label }}</template>
            </span>
            <span
              v-if="movementOtherBranchLine(row.original)"
              class="hf-row-secondary movement-other"
              :data-testid="`cash-movement-other-${row.original.id}`"
              >{{ movementOtherBranchLine(row.original) }}</span
            >
            <StatusBadge
              v-if="isAfterClose(row.original)"
              class="movement-after-close"
              label="Corrección después del corte"
              tone="info"
              aria-prefix="Movimiento:"
              :data-testid="`cash-movement-after-close-${row.original.id}`"
            />
          </template>
          <template #time-cell="{ row }">
            <time
              class="cash-meta"
              :datetime="row.original.occurredAt"
              :data-testid="`cash-movement-time-${row.original.id}`"
              >{{ formatShortDateTime(row.original.occurredAt) }}</time
            >
          </template>
          <template #channel-cell="{ row }">
            <span class="cash-meta cash-cell-wrap">{{ row.original.channelLabel }}</span>
          </template>
          <template #amount-cell="{ row }">
            <span class="hf-figure">{{ formatCentsMXN(row.original.deltaCents) }}</span>
          </template>
          <template #reason-cell="{ row }">
            <span class="movement-history-reason">{{ row.original.reason ?? '—' }}</span>
          </template>

          <template #mobile-card="{ row }">
            <article class="cash-card" :data-testid="`cash-movement-card-${row.id}`">
              <div class="cash-card-heading">
                <span
                  class="hf-row-primary cash-row-link"
                  :class="{ 'movement-title-wrap': movementOtherBranchLine(row) || isAfterClose(row) || row.kind === 'SALE_MOVED_OUT' || row.kind === 'SALE_MOVED_IN' }"
                  >{{ movementLabel(row) }}</span
                >
                <span class="hf-figure font-semibold text-highlighted">{{
                  formatCentsMXN(row.deltaCents)
                }}</span>
              </div>
              <span
                v-if="movementSale(row)"
                class="movement-sale hf-row-secondary"
                :data-testid="`cash-movement-sale-${row.id}`"
              >
                <RouterLink
                  v-if="canOpenSales && movementSale(row)?.id"
                  :to="saleRoute(movementSale(row)!.id!)"
                  class="movement-sale-link"
                  :aria-label="`Ver venta ${movementSale(row)!.label}`"
                  >{{ movementSale(row)!.label }}</RouterLink
                >
                <template v-else>{{ movementSale(row)!.label }}</template>
              </span>
              <span v-if="movementOtherBranchLine(row)" class="hf-row-secondary movement-other">{{
                movementOtherBranchLine(row)
              }}</span>
              <StatusBadge
                v-if="isAfterClose(row)"
                class="movement-after-close"
                label="Corrección después del corte"
                tone="info"
                aria-prefix="Movimiento:"
              />
              <span v-if="row.reason" class="hf-row-secondary movement-history-reason">{{
                row.reason
              }}</span>
              <div class="cash-card-footer">
                <span>{{ row.channelLabel }}</span>
                <time :datetime="row.occurredAt">{{ formatShortDateTime(row.occurredAt) }}</time>
              </div>
            </article>
          </template>
        </AppDataTable>
        <p
          v-if="!loading && !error && movements.length === 0"
          class="sr-only"
          data-testid="cash-movements-empty"
        >
          Todavía no hay movimientos en esta sesión.
        </p>
        <p v-if="hasAfterCloseRows" class="cash-note movement-after-close-note" data-testid="cash-movements-after-close-note">
          El total no incluye las correcciones después del corte.
        </p>
      </div>

      <CashPostCloseCorrections
        v-if="showHistory && !blind && corrections.length > 0"
        class="movement-corrections"
        :corrections="corrections"
        :can-open-sales="canOpenSales"
      />

      <!-- COMMANDS: writable AND owned by the caller; nothing while the detail is unknown. -->
      <p
        v-if="closedNote"
        class="cash-note"
        :class="{ 'cash-note--warning': closedNote.warning }"
        data-testid="cash-movements-frozen"
      >
        {{ closedNote.text }}
      </p>

      <p v-else-if="session && !isOwner" class="cash-note" data-testid="cash-movements-owner-denied">
        Esta sesión pertenece a otra persona: solo su responsable registra movimientos manuales.
      </p>

      <form
        v-else-if="session && (canCashIn || canCashOut)"
        class="flex flex-col gap-4"
        data-testid="cash-movement-form"
        @submit.prevent
      >
        <!-- CAJA-22: stacked, so «Motivo» gets the full width of the column. -->
        <div class="cash-form-content flex flex-col gap-3">
          <UFormField label="Importe" class="max-w-xs">
            <UInput
              v-model="amountInput"
              inputmode="decimal"
              class="cash-money-input w-full"
              placeholder="25.00"
              data-testid="cash-movement-amount"
            >
              <template #leading><span aria-hidden="true">$</span></template>
              <template #trailing><span class="cash-meta" aria-hidden="true">MXN</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Motivo">
            <UInput
              v-model="reasonInput"
              class="w-full"
              placeholder="Compra de bolsas"
              data-testid="cash-movement-reason"
            />
          </UFormField>
        </div>

        <p v-if="localError" class="text-sm text-error" data-testid="cash-movement-local-error">
          {{ localError }}
        </p>
        <p v-if="errorMessage" class="text-sm text-error" data-testid="cash-movement-error">
          {{ errorMessage }}
        </p>

        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="canCashIn"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-arrow-down-left"
            class="min-h-11"
            :disabled="submitting"
            data-testid="cash-in-submit"
            @click="submit('CASH_IN')"
          >
            Registrar entrada
          </UButton>
          <UButton
            v-if="canCashOut"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-arrow-up-right"
            class="min-h-11"
            :disabled="submitting"
            data-testid="cash-out-submit"
            @click="submit('CASH_OUT')"
          >
            Registrar salida
          </UButton>
        </div>
      </form>

      <p v-else-if="session" class="text-xs text-muted" data-testid="cash-movements-forbidden">
        No tienes permiso para registrar movimientos manuales.
      </p>
    </template>
  </section>
</template>

<style scoped>
.movement-sale {
  display: block;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.movement-sale-link {
  min-height: 24px;
  color: var(--hf-heading);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.movement-sale-link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: 4px;
}
/* A moved row names the other branch: on a phone card the title wraps instead of cutting the branch. */
.cash-card .movement-title-wrap {
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
.movement-other {
  display: block;
  overflow-wrap: anywhere;
}
.movement-after-close {
  margin-top: 4px;
}
.movement-after-close-note {
  margin-top: 8px;
}
.movement-corrections {
  margin-top: 16px;
}
.movement-history-reason {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
</style>
