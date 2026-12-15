<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SaleTimelineEvent, SaleTimelineEventType } from '../interfaces/sale.types'
import { SALE_TIMELINE_EVENT_TYPE } from '../constants/sale.constants'
import { formatCentsMXN } from '../utils/currency.utils'
import { paymentMethodDisplayLabel, paymentMethodSubtitleText } from '../utils/paymentMethodMeta'
import { formatPaymentMethod } from '../utils/salePaymentMethod.utils'
import { formatSaleDate } from '../utils/saleDate.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { SaleApprovalEvent } from '../utils/zeroPrice.utils'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const props = defineProps<{
  timeline: SaleTimelineEvent[]
  currentUserId?: string | null
  isPending?: boolean
  onUpdateComment?: (commentId: string, payload: { body: string }) => Promise<unknown>
  onDeleteComment?: (commentId: string) => Promise<unknown>
  /** UX audit 4.3: who authorized a gift or a line without price, merged by time. */
  approvals?: SaleApprovalEvent[]
}>()

const toast = useToast()
const editingCommentId = ref<string | null>(null)
const editingBody = ref('')

const isPending = computed(() => props.isPending ?? false)

// sdd/magic-string-constants slice 3: timeline event type comes from the
// per-module constants file (value-pin tests in __tests__/sale.constants.spec.ts
// lock the spelling). The key list is exhaustive at compile time; a new
// backend event type would force this Record to be extended.

const EVENT_COLORS: Readonly<Record<SaleTimelineEventType, { text: string; bg: string }>> = {
  [SALE_TIMELINE_EVENT_TYPE.SALE_REGISTERED]: { text: 'text-(--hf-action)', bg: 'bg-(--hf-active-soft)' },
  [SALE_TIMELINE_EVENT_TYPE.PAYMENT_RECEIVED]: { text: 'text-(--hf-success)', bg: 'bg-(--hf-surface-muted)' },
  [SALE_TIMELINE_EVENT_TYPE.PRODUCTS_DELIVERED]: { text: 'text-(--hf-action)', bg: 'bg-(--hf-active-soft)' },
  [SALE_TIMELINE_EVENT_TYPE.COMMENT]: { text: 'text-(--hf-muted)', bg: 'bg-(--hf-surface-muted)' },
  // ODD move-sale T4: a move is neutral (like the «Movida» badge), never a success or a warning.
  [SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_OUT]: { text: 'text-(--hf-muted)', bg: 'bg-(--hf-surface-muted)' },
  [SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN]: { text: 'text-(--hf-muted)', bg: 'bg-(--hf-surface-muted)' },
}

type TimelineRow =
  | { kind: 'event'; key: string; at: string; event: SaleTimelineEvent }
  | { kind: 'approval'; key: string; at: string; approval: SaleApprovalEvent }

const isMoveIn = (row: TimelineRow) => row.kind === 'event' && row.event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN

// Newest first; an approval shares the registration time and is listed right after it (stable sort).
// ODD move-sale T4 (doc 79 §7.2): an arrival that shares the registration time happened after it, so in
// a newest-first list it sits above it.
const orderedTimeline = computed<TimelineRow[]>(() =>
  [
    ...props.timeline.map((event): TimelineRow => ({
      kind: 'event',
      key: event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT ? event.commentId : `${event.type}-${event.at}`,
      at: event.at,
      event,
    })),
    ...(props.approvals ?? []).map((approval): TimelineRow => ({ kind: 'approval', key: approval.id, at: approval.at, approval })),
  ].sort((a, b) => b.at.localeCompare(a.at) || Number(isMoveIn(b)) - Number(isMoveIn(a))),
)

/** UX audit 4.3: one short format in the history («3 nov, 20:43»); the full date stays in the tooltip. */
function shortDate(iso: string): string {
  return formatShortDateTime(iso)
}

function eventLabel(event: SaleTimelineEvent): string {
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_REGISTERED) return 'Venta registrada'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.PRODUCTS_DELIVERED) return 'Entrega de productos'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT) return 'Comentario'
  // ODD move-sale T4 (doc 79 §7.2): where it went / came from, with the other folio.
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_OUT)
    return `Movió la venta a ${event.to?.branchName ?? 'otra sucursal'}${event.to?.folio ? ` · ahora ${event.to.folio}` : ''}`
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN)
    return `Llegó movida desde ${event.from?.branchName ?? 'otra sucursal'}${event.from?.folio ? ` · era ${event.from.folio}` : ''}`
  // A type this screen does not know yet is never read as a payment.
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.PAYMENT_RECEIVED) return 'Actividad de la venta'

  // custom-payment-methods S5B (REQ-CAT-005): the PAYMENT_RECEIVED label
  // prefers the catalog snapshot name; the legacy `formatPaymentMethod` label
  // stays the fallback so legacy events render byte-identically.
  return `Cobro de ${formatCentsMXN(event.amountCents)} en ${paymentMethodDisplayLabel(event, formatPaymentMethod(event.method)).label}`
}

// custom-payment-methods S5B (REQ-CAT-006): trimmed-or-null sub-line, only for
// PAYMENT_RECEIVED events (the only variant that carries the snapshot fields).
function paymentSubtitle(event: SaleTimelineEvent): string | null {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.PAYMENT_RECEIVED) return null
  return paymentMethodSubtitleText(event)
}

function actorLabel(event: SaleTimelineEvent): string | null {
  if (event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT) return event.actor.name
  // ODD move-sale T4: who moved it travels in `by` (a null name is never invented).
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_OUT || event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN)
    return event.by?.name ? `por ${event.by.name}` : null
  return event.actor?.name ?? null
}

function eventIcon(event: SaleTimelineEvent): string {
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_REGISTERED) return 'i-lucide-plus-circle'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.PAYMENT_RECEIVED) return 'i-lucide-circle-dollar-sign'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.PRODUCTS_DELIVERED) return 'i-lucide-shopping-cart'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT) return 'i-lucide-message-circle'
  if (event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_OUT || event.type === SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN)
    return 'i-lucide-arrow-left-right'
  return 'i-lucide-circle'
}

function eventIconColor(event: SaleTimelineEvent): string {
  const colors = EVENT_COLORS[event.type] ?? { text: 'text-(--hf-muted)', bg: 'bg-(--hf-surface-muted)' }
  return `${colors.text} ${colors.bg}`
}

/** ODD move-sale T4: the reason of a move, as the history says it. */
function moveReason(event: SaleTimelineEvent): string | null {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_OUT && event.type !== SALE_TIMELINE_EVENT_TYPE.SALE_MOVED_IN) return null
  return event.reason ? `Motivo: ${event.reason}` : null
}

function canManageComment(event: SaleTimelineEvent): boolean {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.COMMENT) return false
  return event.actor.id === props.currentUserId
}

function startEdit(event: SaleTimelineEvent) {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.COMMENT) return
  editingCommentId.value = event.commentId
  editingBody.value = event.body
}

function cancelEdit() {
  editingCommentId.value = null
  editingBody.value = ''
}

async function saveEdit(commentId: string) {
  if (!props.onUpdateComment) return
  try {
    await props.onUpdateComment(commentId, { body: editingBody.value })
    cancelEdit()
  } catch {
    toast.add({ title: 'Error', description: 'No se pudo actualizar el comentario', color: 'error' })
  }
}

async function saveEditForEvent(event: SaleTimelineEvent) {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.COMMENT) return
  await saveEdit(event.commentId)
}

async function deleteComment(commentId: string) {
  if (!props.onDeleteComment) return
  try {
    await props.onDeleteComment(commentId)
  } catch {
    toast.add({ title: 'Error', description: 'No se pudo eliminar el comentario', color: 'error' })
  }
}

async function deleteCommentForEvent(event: SaleTimelineEvent) {
  if (event.type !== SALE_TIMELINE_EVENT_TYPE.COMMENT) return
  await deleteComment(event.commentId)
}

</script>

<template>
  <div class="space-y-4">
    <div
      v-for="(row, index) in orderedTimeline"
      :key="row.key"
      :data-testid="row.kind === 'approval' ? 'timeline-approval' : 'timeline-event'"
      class="flex items-start gap-3 relative"
    >
      <!-- Vertical connector line (except for last event) -->
      <div
        v-if="index < orderedTimeline.length - 1"
        class="absolute left-5 top-10 bottom-0 w-px bg-(--hf-border)"
      />

      <!-- An authorization (system «Línea de atribución»): shield, never the success tone. -->
      <template v-if="row.kind === 'approval'">
        <div class="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center relative text-(--hf-muted) bg-(--hf-surface-muted)">
          <UIcon :name="row.approval.kind === 'gift' ? 'i-lucide-gift' : row.approval.kind === 'move' ? 'i-lucide-arrow-left-right' : 'i-lucide-shield-check'" class="size-5" />
        </div>
        <div class="flex-1 min-w-0">
          <p class="font-medium text-(--hf-heading)">{{ row.approval.label }}</p>
          <div class="flex flex-wrap items-center justify-between gap-x-3">
            <p class="text-sm text-(--hf-muted)">{{ row.approval.kind === 'move' && row.approval.actor ? `por ${row.approval.actor}` : row.approval.actor }}</p>
            <UTooltip :text="formatSaleDate(row.at)" :ui="{ content: 'hf-theme hf-ui sales-detail-portal' }">
              <p class="text-sm text-(--hf-muted) tabular-nums" data-testid="timeline-date">{{ shortDate(row.at) }}</p>
            </UTooltip>
          </div>
          <p v-if="row.approval.reason" class="mt-1 text-sm text-(--hf-ink) break-words">{{ row.approval.reason }}</p>
        </div>
      </template>

      <template v-else>
      <!-- Icon container -->
      <div
        class="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center relative"
        :data-testid="`timeline-event-icon-${row.event.type}`"
        :class="eventIconColor(row.event)"
      >
        <UIcon :name="eventIcon(row.event)" class="size-5" data-testid="timeline-icon" />
      </div>
      <div class="flex-1 min-w-0">
        <p class="font-medium text-(--hf-heading)">{{ eventLabel(row.event) }}</p>
        <p
          v-if="paymentSubtitle(row.event)"
          class="text-sm text-(--hf-muted)"
          data-testid="timeline-payment-subtitle"
        >
          {{ paymentSubtitle(row.event) }}
        </p>
        <div class="flex flex-wrap items-center justify-between gap-x-3">
          <p v-if="actorLabel(row.event)" class="text-sm text-(--hf-muted)" data-testid="timeline-actor">
            {{ actorLabel(row.event) }}
          </p>
          <UTooltip
            :text="formatSaleDate(row.event.at)"
            :ui="{ content: 'hf-theme hf-ui sales-detail-portal' }"
          >
            <p class="text-sm text-(--hf-muted) tabular-nums" data-testid="timeline-date">{{ shortDate(row.event.at) }}</p>
          </UTooltip>
        </div>

        <p v-if="moveReason(row.event)" class="mt-1 text-sm text-(--hf-ink) break-words" data-testid="timeline-move-reason">{{ moveReason(row.event) }}</p>

        <p v-if="row.event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT" class="mt-2 text-sm text-(--hf-ink)" data-testid="timeline-comment-body">
          {{ row.event.body }}
        </p>

        <div
          v-if="row.event.type === SALE_TIMELINE_EVENT_TYPE.COMMENT && editingCommentId === row.event.commentId"
          class="mt-2 space-y-2"
          data-testid="comment-edit-form"
        >
          <UTextarea v-model="editingBody" data-testid="comment-edit-textarea" />
          <div class="flex gap-2">
            <UButton variant="ghost" size="xs" class="min-h-(--hf-control-height) md:min-h-8" data-testid="comment-edit-cancel" @click="cancelEdit">Cancelar</UButton>
            <UButton size="xs" class="min-h-(--hf-control-height) md:min-h-8" :disabled="isPending || editingBody.trim().length === 0" data-testid="comment-edit-save" @click="saveEditForEvent(row.event)">
              Guardar
            </UButton>
          </div>
        </div>
        <div v-else-if="canManageComment(row.event)" class="mt-1 flex gap-2">
          <UButton variant="link" color="neutral" size="xs" class="min-h-(--hf-control-height) md:min-h-8" data-testid="comment-edit-trigger" @click="startEdit(row.event)">Editar</UButton>
          <UButton variant="link" color="neutral" size="xs" class="min-h-(--hf-control-height) md:min-h-8" data-testid="comment-delete-trigger" @click="deleteCommentForEvent(row.event)">Eliminar</UButton>
        </div>
      </div>
      </template>
    </div>
  </div>
</template>
