/**
 * Presentation helpers of the notifications feature. The contract sends `title` and `body` as
 * text; the label, icon and tone below are derived on the client from `type` (design 02-panel-lateral).
 */
import { BACKORDERS_PATH } from '@/features/POS/backorders/constants'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { SUBTYPE_LABELS } from '@/features/chatbot/requests/utils/requestLabels'
import type {
  NotificationCause,
  NotificationItem,
  NotificationReason,
} from '../interfaces/notifications.types'

export type NotificationTone = 'info' | 'warning' | 'danger' | 'neutral'

export interface NotificationMeta {
  icon: string
  tone: NotificationTone
  /** Text label, so the type never depends on color or icon alone. */
  label: string
}

const TYPE_META: Record<string, NotificationMeta> = {
  REQUEST_CREATED: { icon: 'i-lucide-inbox', tone: 'info', label: 'Nueva' },
  REQUEST_REASSIGNED: { icon: 'i-lucide-arrow-left-right', tone: 'info', label: 'Reasignada a ti' },
  REQUEST_CANCELLED: { icon: 'i-lucide-ban', tone: 'neutral', label: 'Cerrada' },
  REQUEST_CLAIM_REMINDER: { icon: 'i-lucide-clock', tone: 'warning', label: 'Sin tomar' },
  REQUEST_ESCALATION: { icon: 'i-lucide-triangle-alert', tone: 'warning', label: 'Por vencer' },
  REQUEST_OVERDUE: { icon: 'i-lucide-triangle-alert', tone: 'danger', label: 'Vencida' },
  CONVERSATION_CUSTOMER_MESSAGE: { icon: 'i-lucide-message-circle', tone: 'info', label: 'Nuevo mensaje del cliente' },
  CONVERSATION_UNANSWERED: { icon: 'i-lucide-message-circle-warning', tone: 'warning', label: 'Cliente sin respuesta' },
  SALE_HOLD_REVIEW: { icon: 'i-lucide-hourglass', tone: 'warning', label: 'Apartado vencido' },
  // Backorder notices (L11). A pending notice is never danger red; only the undelivered one asks for action.
  BACKORDER_RESERVED: { icon: 'i-lucide-package-check', tone: 'info', label: 'Pedido apartado' },
  BACKORDER_EXPIRED: { icon: 'i-lucide-package-x', tone: 'neutral', label: 'Pedido vencido' },
  BACKORDER_NOTICE_UNDELIVERED: { icon: 'i-lucide-phone-missed', tone: 'warning', label: 'Avisar al cliente' },
  // Handoff 71 §10.4: a shortage asks the source to decide, never danger red.
  TRANSFER_SENT: { icon: 'i-lucide-truck', tone: 'info', label: 'Traspaso por recibir' },
  TRANSFER_RECEIVED_WITH_DIFFERENCES: { icon: 'i-lucide-package-minus', tone: 'warning', label: 'Traspaso con diferencias' },
  // Handoff 72 §9: credit notices ask the staff to act (collect, review), never danger red.
  'credit.overdue': { icon: 'i-lucide-calendar-clock', tone: 'warning', label: 'Deuda vencida' },
  'credit.bot_over_limit': { icon: 'i-lucide-hand-coins', tone: 'warning', label: 'Venta fuera del crédito' },
  // Handoff 74 §9: money owed or a decision waiting; they ask the staff to act, never danger red.
  'refund.bot_cancel_pending': { icon: 'i-lucide-rotate-ccw', tone: 'warning', label: 'Reembolso pendiente' },
  'sale.cancel_approval_pending': { icon: 'i-lucide-shield-question', tone: 'warning', label: 'Aprobación pendiente' },
  'sale.cancel_approval_reminder': { icon: 'i-lucide-alarm-clock', tone: 'warning', label: 'Cancelación sin decidir' },
  // ODD move-sale T3 (doc 79 §7): a sale of this branch was moved to / from another one. Informative.
  SALE_MOVED: { icon: 'i-lucide-arrow-left-right', tone: 'info', label: 'Venta movida' },
  // ODD move-user-customer (doc 80 §3.5, §4.3 step 6): a person or a customer moved between branches.
  // Informative; STAFF_MOVED carries no ids (opens nothing), CUSTOMER_MOVED the customer of this branch.
  STAFF_MOVED: { icon: 'i-lucide-user-round-cog', tone: 'info', label: 'Empleado movido' },
  CUSTOMER_MOVED: { icon: 'i-lucide-arrow-left-right', tone: 'info', label: 'Cliente movido' },
}

/** Handoff 74 §9: server titles of the bot cancellation notices (the server sends them; kept for tests and fallbacks). */
export const BOT_CANCEL_NOTICE_COPY = {
  'refund.bot_cancel_pending': 'Cliente canceló por WhatsApp',
  'sale.cancel_approval_pending': 'Aprobación de cancelación pendiente',
  'sale.cancel_approval_reminder': 'Cancelación sin decidir',
} as const

/** What `amountCents` means on each bot cancellation notice (§9): the pending refund, or what was paid. */
const AMOUNT_PREFIX: Record<string, string> = {
  'refund.bot_cancel_pending': 'Reembolso pendiente',
  'sale.cancel_approval_pending': 'Pagado',
  'sale.cancel_approval_reminder': 'Pagado',
}

/**
 * «Reembolso pendiente $799.00» / «Pagado $898.00» for a bot cancellation notice (§9). With the
 * server title it reads «Cliente canceló por WhatsApp · reembolso pendiente $799.00». `null` on
 * other types, without an amount, or when the server `body` already shows it (no repeated line).
 */
export function notificationAmountText(
  item: Pick<NotificationItem, 'type'> & { amountCents?: number | null; body?: string | null },
): string | null {
  const prefix = AMOUNT_PREFIX[item.type]
  if (!prefix || item.amountCents == null) return null
  const amount = formatCentsMXN(item.amountCents)
  return (item.body ?? '').includes(amount) ? null : `${prefix} ${amount}`
}

/** Server copy of the BACKORDER_* notices (the server sends it; kept for tests and fallbacks). */
export const BACKORDER_NOTICE_COPY = {
  BACKORDER_RESERVED: {
    title: 'Pedido por reposición apartado',
    description: 'El cliente tiene 24 h para confirmarlo.',
  },
  BACKORDER_EXPIRED: {
    title: 'Pedido por reposición vencido',
    description: 'Las unidades pasaron al siguiente en la fila.',
  },
  BACKORDER_NOTICE_UNDELIVERED: {
    title: 'No se pudo avisar al cliente',
    description: 'Llámale para avisarle de su pedido por reposición.',
  },
} as const

/** BE handoff 24 §5: server copy of SALE_HOLD_REVIEW (the server sends it; kept for tests and fallbacks). */
export const SALE_HOLD_REVIEW_TITLE = 'Apartado vencido: revisa la venta'

/** The reason after «Venta <folio> · » in the SALE_HOLD_REVIEW body. */
export const SALE_HOLD_REVIEW_BODY_REASONS = {
  PARTIAL_PAYMENT: 'Tiene un pago registrado',
  PENDING_RECEIPT: 'Comprobante pendiente de revisar',
} as const

/** Live-conversation notices (handoff 20): the unanswered one names its minutes from `level`. */
const UNANSWERED_LEVELS: Record<number, NotificationMeta> = {
  5: { icon: 'i-lucide-message-circle-warning', tone: 'warning', label: 'Cliente sin respuesta · 5 min' },
  15: { icon: 'i-lucide-message-circle-warning', tone: 'danger', label: 'Cliente sin respuesta · 15 min' },
}

const FALLBACK_META: NotificationMeta = { icon: 'i-lucide-bell', tone: 'neutral', label: 'Aviso' }

/** `level` only matters for CONVERSATION_UNANSWERED; an unknown level keeps the plain label (never a wrong minute count). */
export function notificationMeta(type: string, level?: number | null): NotificationMeta {
  if (type === 'CONVERSATION_UNANSWERED' && level != null && UNANSWERED_LEVELS[level]) return UNANSWERED_LEVELS[level]!
  return TYPE_META[type] ?? FALLBACK_META
}

/** Close-cause texts, exactly as handoff 13 §2 words them (the `title` of each cause). */
const CAUSE_TEXT: Record<NotificationCause, string> = {
  CUSTOMER: 'El cliente canceló la solicitud',
  RESOLVED_BY_OTHER: 'Otra persona resolvió la solicitud',
  CANCELLED_BY_OTHER: 'Otra persona canceló la solicitud',
  SIBLING_RESOLVED: 'Se resolvió junto con otras de su zona',
  MERGED: 'Otra persona la unió con otra solicitud del cliente',
}

/** Only the two notices that are about the 80 % / overdue clock carry a reason (13 §3). */
const REASON_TYPES = new Set(['REQUEST_ESCALATION', 'REQUEST_OVERDUE'])

const REASON_LABEL: Record<NotificationReason, string> = {
  ASSIGNEE: 'Tuya',
  ESCALATION: 'Por escalamiento',
}

/**
 * «S-000118 · Pregunta del bot»: folio and subtype label, whichever the notice has. The folio is
 * left out when the server body already shows it, so the row does not repeat it.
 */
export function notificationRef(
  item: Pick<NotificationItem, 'folio' | 'subtype'> & { body?: string | null },
): string | null {
  const subtype = item.subtype ? (SUBTYPE_LABELS as Record<string, string | undefined>)[item.subtype] : undefined
  const folio = item.folio && !(item.body ?? '').includes(item.folio) ? item.folio : null
  const parts = [folio, subtype ?? null].filter((part): part is string => part !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** «Tuya» / «Por escalamiento»; `null` off the 80 % / overdue types, without a reason, or for an unknown one. */
export function notificationReasonLabel(item: Pick<NotificationItem, 'type' | 'reason'>): string | null {
  if (!item.reason || !REASON_TYPES.has(item.type)) return null
  return REASON_LABEL[item.reason] ?? null
}

/**
 * Close cause of a REQUEST_CANCELLED notice. `null` when there is none, the cause is not one this
 * client knows, or the server `title` already says it (no repeated line).
 */
export function notificationCauseText(
  item: Pick<NotificationItem, 'type' | 'cause' | 'title'>,
): string | null {
  if (item.type !== 'REQUEST_CANCELLED' || !item.cause) return null
  const text = CAUSE_TEXT[item.cause]
  return text && text !== item.title ? text : null
}

/**
 * The linked request is closed. A cancelled notice already says «Cerrada» by type, so it gets no
 * second tag.
 */
export function isClosedNotice(item: Pick<NotificationItem, 'type' | 'requestOpen'>): boolean {
  return item.requestOpen === false && item.type !== 'REQUEST_CANCELLED'
}

/** The backend count is unbounded per branch: the «99+» cap is the client's. */
export function countLabel(count: number): string {
  return count > 99 ? '99+' : String(count)
}

export function bellLabel(count: number, stale: boolean): string {
  const base =
    count <= 0
      ? 'Notificaciones, sin avisos nuevos'
      : count > 99
        ? 'Notificaciones, más de 99 sin leer'
        : `Notificaciones, ${count} sin leer`
  return stale ? `${base} (no se pudo actualizar)` : base
}

/** Where a notice leads; `null` for a notice that is not about a request. */
export function notificationDetailPath(requestId: string | null): string | null {
  return requestId ? `/chatbot/solicitudes/${encodeURIComponent(requestId)}` : null
}

/** Sale detail of a sale notice (BE handoff 24 §5); `null` without a sale. */
export function notificationSalePath(saleId: string | null | undefined): string | null {
  return saleId ? `/pos/ventas/${encodeURIComponent(saleId)}` : null
}

/** Backorder detail of a BACKORDER_* notice (ODD restock-backorder S8); `null` without a backorder. */
export function notificationBackorderPath(backorderId: string | null | undefined): string | null {
  return backorderId ? `${BACKORDERS_PATH}/${encodeURIComponent(backorderId)}` : null
}

/** Transfer detail of a TRANSFER_* notice (handoff 71 §10.4); `null` without a transfer. */
export function notificationTransferPath(transferId: string | null | undefined): string | null {
  return transferId ? `/inventory/transfers?traspaso=${encodeURIComponent(transferId)}` : null
}

/** Refunds screen at one refund (handoff 74 §9, `refund.bot_cancel_pending`); `null` without a refund. */
export function notificationRefundPath(refundId: string | null | undefined): string | null {
  return refundId ? `/pos/reembolsos?reembolso=${encodeURIComponent(refundId)}` : null
}

/** Notices about a request that also carry the sale (handoff 74 §9): the request wins. */
const REQUEST_FIRST_TYPES = new Set(['sale.cancel_approval_pending', 'sale.cancel_approval_reminder'])

/** Customer page of a credit notice (handoff 72 §9.1); `null` without a customer. */
export function notificationCustomerPath(customerId: string | null | undefined): string | null {
  return customerId ? `/pos/customers/${encodeURIComponent(customerId)}` : null
}

/**
 * Where any notice leads. A `sale.cancel_approval_*` notice opens its request (`requestId`) and a
 * refund notice the refund (`refundId`), both before the sale they also carry (handoff 74 §9).
 * Every other notice keeps its order: the transfer when it carries `transferId`, else the backorder
 * (`backorderId`), else the sale (`saleId`, SALE_HOLD_REVIEW, credit.bot_over_limit), else the
 * customer (`customerId`, credit.overdue), else its request.
 */
export function notificationTargetPath(
  item: Pick<NotificationItem, 'requestId'> &
    Partial<Pick<NotificationItem, 'type' | 'saleId' | 'backorderId' | 'transferId' | 'customerId' | 'refundId'>>,
  options: { canReadSales?: boolean } = {},
): string | null {
  // ODD move-sale T4 (doc 79 §7.2): a SALE_MOVED notice may reach a till owner who cannot read sales;
  // then it leads nowhere (never to a page that refuses them). Every other notice is unchanged.
  if (item.type === 'SALE_MOVED' && options.canReadSales === false) return null
  const requestFirst = item.type && REQUEST_FIRST_TYPES.has(item.type) ? notificationDetailPath(item.requestId) : null
  return (
    requestFirst ??
    notificationRefundPath(item.refundId) ??
    notificationTransferPath(item.transferId) ??
    notificationBackorderPath(item.backorderId) ??
    notificationSalePath(item.saleId) ??
    notificationCustomerPath(item.customerId) ??
    notificationDetailPath(item.requestId)
  )
}

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const pad = (value: number) => String(value).padStart(2, '0')
const clock = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** Whole calendar days from `now` to `date` in the runtime zone (negative = past). */
function dayDiff(date: Date, now: Date): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000)
}

/** Short label of a row: «hace 7 min», «08:30», «ayer 17:02», «lun 9 nov». Runtime time zone. */
export function relativeTime(iso: string, now: Date): string {
  const date = new Date(iso)
  const diff = dayDiff(date, now)
  if (diff === 0) {
    const minutes = Math.round((now.getTime() - date.getTime()) / 60_000)
    if (minutes < 1) return 'ahora'
    return minutes < 60 ? `hace ${minutes} min` : clock(date)
  }
  if (diff === -1) return `ayer ${clock(date)}`
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`
}

/** Full date for the `title` tooltip of the time: «mar 10 nov, 17:02». */
export function fullTime(iso: string): string {
  const date = new Date(iso)
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}, ${clock(date)}`
}

export interface NotificationGroup {
  key: 'today' | 'before'
  label: 'Hoy' | 'Antes'
  items: NotificationItem[]
}

/** «Hoy» and «Antes» (design groups), in the given order; empty groups are dropped. */
export function groupByDay(items: NotificationItem[], now: Date): NotificationGroup[] {
  const today = items.filter((item) => dayDiff(new Date(item.createdAt), now) === 0)
  const before = items.filter((item) => dayDiff(new Date(item.createdAt), now) !== 0)
  const groups: NotificationGroup[] = [
    { key: 'today', label: 'Hoy', items: today },
    { key: 'before', label: 'Antes', items: before },
  ]
  return groups.filter((group) => group.items.length > 0)
}

/**
 * ODD move-sale T4 (doc 79 §7.2): the SALE_MOVED body ends, for the owner of the till the money left,
 * with « · El dinero salió de tu caja.» or the post-close correction sentence. That line goes on its own
 * (the correction one in the warning ink); the rest keeps the server's words. Other notices: untouched.
 */
const TILL_OWNER_LINE = ' · El dinero salió de tu caja'

export function saleMovedNoticeParts(item: Pick<NotificationItem, 'type' | 'body'>): {
  body: string
  extra: string | null
  tone: 'warning' | 'neutral'
} {
  const body = item.body ?? ''
  const at = item.type === 'SALE_MOVED' ? body.indexOf(TILL_OWNER_LINE) : -1
  if (at < 0) return { body, extra: null, tone: 'neutral' }
  const extra = body.slice(at + 3)
  return { body: body.slice(0, at), extra, tone: extra.includes('corrección posterior al corte') ? 'warning' : 'neutral' }
}
