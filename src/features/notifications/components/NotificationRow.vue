<script setup lang="ts">
/**
 * NotificationRow — one notice of the panel (design 02-panel-lateral `itemHTML`).
 *
 * The whole row leads to the request (`/chatbot/solicitudes/:requestId`), for a sale notice
 * (SALE_HOLD_REVIEW, BE handoff 24 §5) to the sale (`/pos/ventas/:saleId`), or for a BACKORDER_*
 * notice to the backorder (`/pos/pedidos-reposicion/:backorderId`), for `refund.bot_cancel_pending`
 * to the refunds screen at that refund (`/pos/reembolsos?reembolso=:refundId`); with none it is a button. A plain click emits `open` (the panel marks it read, navigates and closes); a modified
 * click (new tab) lets the browser follow the link and emits `mark` so it still counts as read.
 * `title` and `body` come from the server as plain text and are rendered as text, never HTML.
 * The structured fields (folio, subtype, cause, reason, requestOpen) are optional: a backend that
 * omits them gets the row it always had.
 */
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { NotificationItem } from '../interfaces/notifications.types'
import {
  fullTime,
  notificationAmountText,
  isClosedNotice,
  notificationCauseText,
  notificationMeta,
  notificationReasonLabel,
  notificationRef,
  notificationTargetPath,
  relativeTime,
  saleMovedNoticeParts,
} from '../utils/notification-format'
import { canOpenSaleNotices } from '../composables/useNotificationsAccess'

const props = defineProps<{ item: NotificationItem; now: Date }>()
const emit = defineEmits<{ open: [item: NotificationItem]; mark: [item: NotificationItem] }>()

const meta = computed(() => notificationMeta(props.item.type, props.item.level))
const ref = computed(() => notificationRef(props.item))
const reasonLabel = computed(() => notificationReasonLabel(props.item))
const causeText = computed(() => notificationCauseText(props.item))
// Handoff 74 §9: the amount of a bot cancellation notice, only when the body does not say it.
const amountText = computed(() => notificationAmountText(props.item))
const closed = computed(() => isClosedNotice(props.item))
const path = computed(() => notificationTargetPath(props.item, { canReadSales: canOpenSaleNotices() }))
// ODD move-sale T4 (doc 79 §7.2): the till owner's line of a SALE_MOVED notice, on its own line.
const moved = computed(() => saleMovedNoticeParts(props.item))
const unread = computed(() => props.item.readAt === null)
const when = computed(() => relativeTime(props.item.createdAt, props.now))

function onClick(event: MouseEvent) {
  const modified = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
  if (path.value && modified) {
    emit('mark', props.item)
    return
  }
  if (path.value) event.preventDefault()
  emit('open', props.item)
}
</script>

<template>
  <li class="nt" :class="{ 'is-unread': unread }">
    <component
      :is="path ? 'a' : 'button'"
      class="nt-link"
      :href="path ?? undefined"
      :type="path ? undefined : 'button'"
      @click="onClick"
    >
      <span class="nt-tile" :data-tone="meta.tone" aria-hidden="true">
        <UIcon :name="meta.icon" class="size-5" />
      </span>
      <span class="nt-text">
        <span class="nt-title">
          <span v-if="unread" class="sr-only">Sin leer. </span>{{ item.title }}
        </span>
        <span class="nt-body">{{ moved.body }}</span>
        <span
          v-if="moved.extra"
          data-testid="notification-sale-moved-extra"
          class="nt-extra"
          :data-tone="moved.tone"
        >{{ moved.extra }}</span>
        <span v-if="causeText" data-testid="notification-cause" class="nt-cause">{{ causeText }}</span>
        <span v-if="amountText" data-testid="notification-amount" class="nt-ref hf-figure">{{ amountText }}</span>
        <span v-if="ref" data-testid="notification-ref" class="nt-ref">{{ ref }}</span>
        <span class="nt-chips">
          <StatusBadge
            data-testid="notification-type"
            :label="meta.label"
            :tone="meta.tone"
            aria-prefix="Tipo:"
          />
          <StatusBadge
            v-if="reasonLabel"
            data-testid="notification-reason"
            :label="reasonLabel"
            tone="neutral"
            aria-prefix="Te llegó como:"
          />
          <StatusBadge
            v-if="closed"
            data-testid="notification-closed"
            label="Cerrada"
            tone="neutral"
            aria-prefix="Solicitud:"
          />
        </span>
      </span>
      <span class="nt-meta">
        <time :datetime="item.createdAt" :title="fullTime(item.createdAt)">{{ when }}</time>
        <span v-if="unread" data-testid="unread-dot" class="nt-dot" aria-hidden="true" />
      </span>
    </component>
  </li>
</template>
