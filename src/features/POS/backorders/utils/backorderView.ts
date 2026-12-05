/**
 * Display helpers for «Pedidos por reposición» (ODD restock-backorder S1, S3, S4). Pure: they
 * word what the API sent and never feed a display value back into a request. Never an id, never red
 * for a pending state.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { StatusBadgeTone } from '@/core/shared/utils/badge.utils'
import type { BackorderStaff, BackorderStatus } from '../interfaces/backorder.types'

/** Tabs in the owner's order (S1); `label` is the plural used by the tab, `badge` the singular. */
export const BACKORDER_TABS: ReadonlyArray<{ status: BackorderStatus; label: string; badge: string }> = [
  { status: 'WAITING', label: 'En espera', badge: 'En espera' },
  { status: 'RESERVED', label: 'Apartados', badge: 'Apartado' },
  { status: 'CONFIRMED', label: 'Confirmados', badge: 'Confirmado' },
  { status: 'EXPIRED', label: 'Vencidos', badge: 'Vencido' },
  { status: 'CANCELLED', label: 'Cancelados', badge: 'Cancelado' },
]

const STATUSES: ReadonlySet<string> = new Set(BACKORDER_TABS.map((tab) => tab.status))

export function isBackorderStatus(value: unknown): value is BackorderStatus {
  return typeof value === 'string' && STATUSES.has(value)
}

export function backorderStatusLabel(status: BackorderStatus): string {
  return BACKORDER_TABS.find((tab) => tab.status === status)?.badge ?? status
}

/** Pending (WAITING, RESERVED) is informational/warning, never danger (design system). */
export function backorderStatusTone(status: BackorderStatus): StatusBadgeTone {
  switch (status) {
    case 'WAITING':
      return 'info'
    case 'RESERVED':
      return 'warning'
    case 'CONFIRMED':
      return 'success'
    default:
      return 'neutral'
  }
}

/** Cancel only for WAITING / RESERVED (S5); the permission is checked by the caller. */
export function canCancelBackorder(backorder: Pick<BackorderStaff, 'status'>): boolean {
  return backorder.status === 'WAITING' || backorder.status === 'RESERVED'
}

export interface BackorderPriceView {
  /** The price to show: the final one once reserved, else the reference (scheduling) price. */
  final: string
  /** Muted notes under it: «Precio al agendar» while nothing is reserved, else the comparison. */
  notes: string[]
  /** `finalPriceCents` is set (the order has been reserved at least once). */
  reserved: boolean
}

/**
 * Current and final price are `null` until reservation (contract §2), so a WAITING order shows the
 * reference price as «Precio al agendar» (never $0.00, never «Vigente»). Once final is known, the
 * reference and current prices are listed only when they differ from it.
 */
export function backorderPrice(
  backorder: Pick<BackorderStaff, 'referencePriceCents' | 'currentPriceCents' | 'finalPriceCents'>,
): BackorderPriceView {
  if (backorder.finalPriceCents === null || backorder.finalPriceCents === undefined) {
    return {
      final: formatCentsMXN(backorder.referencePriceCents),
      notes: ['Precio al agendar'],
      reserved: false,
    }
  }
  const notes: string[] = []
  if (backorder.referencePriceCents !== backorder.finalPriceCents) {
    notes.push(`Al agendar ${formatCentsMXN(backorder.referencePriceCents)}`)
  }
  if (backorder.currentPriceCents != null && backorder.currentPriceCents !== backorder.finalPriceCents) {
    notes.push(`Vigente ${formatCentsMXN(backorder.currentPriceCents)}`)
  }
  return { final: formatCentsMXN(backorder.finalPriceCents), notes, reserved: true }
}

/** Route of the chatbot request behind the order, or `null` when it has none. */
export function chatbotRequestPath(backorder: Pick<BackorderStaff, 'chatbotRequestId'>): string | null {
  return backorder.chatbotRequestId ? `/chatbot/solicitudes/${backorder.chatbotRequestId}` : null
}

export function productLabel(
  backorder: Pick<BackorderStaff, 'productName' | 'variantName'>,
): { name: string; variant: string | null } {
  return { name: backorder.productName, variant: backorder.variantName?.trim() || null }
}

export interface BackorderStatusInfo {
  lines: string[]
  /** A warning word (amber, never red). */
  warning: string | null
  link: { label: string; to: string } | null
}

const times = (count: number) => (count === 1 ? '1 vez' : `${count} veces`)

function cancelledWho(backorder: BackorderStaff): string {
  if (backorder.cancelledByKind === 'CUSTOMER') return 'el cliente'
  if (backorder.cancelledByKind === 'STAFF') return backorder.cancelledBy?.name?.trim() || 'el equipo'
  return backorder.cancelledBy?.name?.trim() || 'alguien del equipo'
}

/** The per-status cell of the list (S1) and the lead line of the detail. */
export function backorderStatusInfo(backorder: BackorderStaff, now?: Date): BackorderStatusInfo {
  const info: BackorderStatusInfo = { lines: [], warning: null, link: null }
  switch (backorder.status) {
    case 'WAITING':
      if (backorder.queuePosition !== null) info.lines.push(`#${backorder.queuePosition} en la fila`)
      if (backorder.passedOverCount > 0) info.warning = `Se lo saltaron ${times(backorder.passedOverCount)}`
      break
    case 'RESERVED':
      if (backorder.reservedUntil) {
        info.lines.push(`Apartado hasta ${formatShortDateTime(backorder.reservedUntil, { now })}`)
      }
      break
    case 'CONFIRMED':
      if (backorder.saleId) info.link = { label: 'Ver venta', to: `/pos/ventas/${backorder.saleId}` }
      break
    case 'EXPIRED':
      if (backorder.expiredAt) info.lines.push(`Venció el ${formatShortDateTime(backorder.expiredAt, { now })}`)
      break
    case 'CANCELLED':
      info.lines.push(`Canceló ${cancelledWho(backorder)}`)
      if (backorder.cancelReason?.trim()) info.lines.push(backorder.cancelReason.trim())
      break
  }
  return info
}

export interface BackorderTimelineEntry {
  key:
    | 'scheduledAt'
    | 'estimatedAt'
    | 'reservedAt'
    | 'reminderAt'
    | 'reservedUntil'
    | 'confirmedAt'
    | 'expiredAt'
    | 'cancelledAt'
  label: string
  at: string
  text: string
}

const TIMELINE: ReadonlyArray<[BackorderTimelineEntry['key'], string]> = [
  ['scheduledAt', 'Agendado'],
  ['estimatedAt', 'Llegada estimada'],
  ['reservedAt', 'Apartado'],
  ['reminderAt', 'Recordatorio al cliente'],
  ['reservedUntil', 'Vence el apartado'],
  ['confirmedAt', 'Confirmado'],
  ['expiredAt', 'Venció'],
  ['cancelledAt', 'Cancelado'],
]

/** The dates the order has, oldest first (ties keep the lifecycle order above). */
export function backorderTimeline(backorder: BackorderStaff, now?: Date): BackorderTimelineEntry[] {
  return TIMELINE.flatMap(([key, label]) => {
    const at = backorder[key]
    return at ? [{ key, label, at, text: formatShortDateTime(at, { now }) }] : []
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/** What the cancel dialog tells the person; RESERVED units pass to the next customer in line (S5). */
export function backorderCancelCopy(status: BackorderStatus): string {
  return status === 'RESERVED'
    ? 'Las unidades apartadas pasan al siguiente cliente en la fila. Esta acción no se puede deshacer.'
    : 'El cliente sale de la fila de espera. Esta acción no se puede deshacer.'
}

/** Empty state of each tab (nothing matched no filter, so the tab really has no orders). */
export const BACKORDER_EMPTY_COPY: Record<BackorderStatus, { title: string; description: string }> = {
  WAITING: {
    title: 'No hay pedidos en espera',
    description: 'Cuando un cliente agende un producto sin existencia, aparecerá aquí.',
  },
  RESERVED: {
    title: 'No hay pedidos apartados',
    description: 'Al llegar stock, las unidades se apartan por orden de agendado.',
  },
  CONFIRMED: {
    title: 'Todavía no hay pedidos confirmados',
    description: 'Aquí verás los pedidos que el cliente ya pagó, con su venta.',
  },
  EXPIRED: {
    title: 'No hay pedidos vencidos',
    description: 'Un apartado vence si el cliente no confirma en 24 horas.',
  },
  CANCELLED: {
    title: 'No hay pedidos cancelados',
    description: 'Aquí verás los pedidos que canceló el cliente o el equipo.',
  },
}

/**
 * D20 / COT-26 (owner: «Alerta en la bandeja y en el pedido»): a WAITING order
 * whose estimated arrival already passed is flagged in the list and the detail.
 * The API's `etaOverdue` only turns true after a re-estimate was answered and
 * passed too: `Atrasado` keeps that stronger case. `Llegada vencida` covers the
 * first lapse and follows the API's `arrivalOverdue` (handoff 56 §10); an older
 * API without it is checked locally against `estimatedAt`. Amber, never red.
 */
export function backorderEtaAlert(
  backorder: Pick<BackorderStaff, 'status' | 'estimatedAt' | 'etaOverdue' | 'arrivalOverdue'>,
  now: Date = new Date(),
): 'Atrasado' | 'Llegada vencida' | null {
  if (backorder.etaOverdue) return 'Atrasado'
  return isArrivalOverdue(backorder, now) ? 'Llegada vencida' : null
}

const DAY_MS = 24 * 60 * 60 * 1000

function isArrivalOverdue(
  backorder: Pick<BackorderStaff, 'status' | 'estimatedAt' | 'arrivalOverdue'>,
  now: Date,
): boolean {
  if (typeof backorder.arrivalOverdue === 'boolean') return backorder.arrivalOverdue
  if (backorder.status !== 'WAITING' || !backorder.estimatedAt) return false
  const at = Date.parse(backorder.estimatedAt)
  return !Number.isNaN(at) && at < now.getTime()
}

/**
 * D20 (handoff 56 §10): whole days since the estimated arrival passed, or `null`
 * when it is not overdue. Uses the API's `arrivalOverdueDays`; an older API is
 * counted locally from `estimatedAt`.
 */
export function backorderOverdueDays(
  backorder: Pick<BackorderStaff, 'status' | 'estimatedAt' | 'arrivalOverdue' | 'arrivalOverdueDays'>,
  now: Date = new Date(),
): number | null {
  if (!isArrivalOverdue(backorder, now)) return null
  if (typeof backorder.arrivalOverdueDays === 'number') return backorder.arrivalOverdueDays
  const at = Date.parse(backorder.estimatedAt ?? '')
  return Number.isNaN(at) ? null : Math.floor((now.getTime() - at) / DAY_MS)
}

/**
 * COT-26: the customer's phone grouped for reading (`+52 55 0000 0911`). A
 * 10-digit Mexican number (with or without +52) is grouped 2-4-4; anything
 * else is shown as stored, never guessed.
 */
export function formatBackorderPhone(phone: string): string {
  const compact = phone.replace(/[\s\-().]/g, '')
  const match = /^(\+52)?(\d{10})$/.exec(compact)
  if (!match) return phone
  const digits = match[2]!
  const national = `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`
  return match[1] ? `${match[1]} ${national}` : national
}
