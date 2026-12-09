/**
 * managerApproval — pure helpers of the manager approval step (handoff 44 §4, T4h1).
 *
 * Security (risk item 2): nothing here logs, stores or formats a PIN. `withApproval` builds the
 * one request body that carries it, and `scrubApprovalRequest` blanks it once the request ends
 * (the body object may be kept by a mutation cache, and the axios error keeps the serialized
 * request in `config.data`).
 */
import type {
  ApprovalError,
  ApprovalErrorCode,
  ApprovalRequiredDetails,
  ApproverOption,
  ManagerApproval,
  ManualPriceKind,
} from '../../interfaces/approval.types'
import { formatCentsMXN } from '../../utils/currency.utils'

const APPROVAL_CODES: readonly ApprovalErrorCode[] = [
  'APPROVAL_REQUIRED',
  'APPROVAL_REASON_REQUIRED',
  'APPROVAL_NOT_ALLOWED',
  'APPROVAL_PIN_NOT_SET',
  'APPROVAL_PIN_INVALID',
  'APPROVAL_PIN_LOCKED',
]

export const REASON_MIN = 3
export const REASON_MAX = 200
const PIN_PATTERN = /^\d{4,6}$/

type Envelope = Record<string, unknown>

function responseOf(error: unknown): { status: number; data: Envelope } | null {
  if (!error || typeof error !== 'object') return null
  const response = (error as { response?: { status?: unknown; data?: unknown } }).response
  if (!response || typeof response.status !== 'number') return null
  const data = response.data
  if (!data || typeof data !== 'object') return null
  return { status: response.status, data: data as Envelope }
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function readDetails(data: Envelope): ApprovalRequiredDetails | null {
  const { requestedReductionPercent, thresholdPercent, referencePriceCents, kind, itemId, itemIds } = data
  if (!finite(requestedReductionPercent) || !finite(thresholdPercent) || !finite(referencePriceCents)) return null
  if (kind !== 'PRICE_OVERRIDE' && kind !== 'DISCOUNT') return null
  const details: ApprovalRequiredDetails = { requestedReductionPercent, thresholdPercent, referencePriceCents, kind }
  if (typeof itemId === 'string') details.itemId = itemId
  if (Array.isArray(itemIds)) details.itemIds = itemIds.filter((id): id is string => typeof id === 'string')
  return details
}

/** A `422` approval error of the manual price routes, or `null` for anything else. */
export function readApprovalError(error: unknown): ApprovalError | null {
  const response = responseOf(error)
  if (!response || response.status !== 422) return null
  const code = response.data.error
  if (typeof code !== 'string' || !(APPROVAL_CODES as readonly string[]).includes(code)) return null
  switch (code as ApprovalErrorCode) {
    case 'APPROVAL_REQUIRED': {
      const details = readDetails(response.data)
      return details ? { code: 'APPROVAL_REQUIRED', details } : null
    }
    case 'APPROVAL_PIN_INVALID': {
      const remaining = response.data.remainingAttempts
      return { code: 'APPROVAL_PIN_INVALID', remainingAttempts: finite(remaining) ? remaining : null }
    }
    case 'APPROVAL_PIN_LOCKED': {
      const unlockAt = response.data.unlockAt
      return { code: 'APPROVAL_PIN_LOCKED', unlockAt: typeof unlockAt === 'string' ? unlockAt : null }
    }
    default:
      return { code: code as 'APPROVAL_REASON_REQUIRED' | 'APPROVAL_NOT_ALLOWED' | 'APPROVAL_PIN_NOT_SET' }
  }
}

/** Handoff 72 §14: which approval of a charge a PIN failure is about. */
export type ApprovalTarget = 'ZERO_TOTAL' | 'RESERVED_STOCK' | 'CREDIT_LIMIT' | 'LINE'

const PIN_FAILURE_CODES = new Set(['APPROVAL_NOT_ALLOWED', 'APPROVAL_PIN_NOT_SET', 'APPROVAL_PIN_INVALID', 'APPROVAL_PIN_LOCKED'])
const TARGETS: readonly ApprovalTarget[] = ['ZERO_TOTAL', 'RESERVED_STOCK', 'CREDIT_LIMIT', 'LINE']

/**
 * The `approvalTarget` of a charge PIN failure (handoff 72 §14, also 70/67/44), with every line that
 * shares the failing approver + PIN (`lineIds`, plus `lineId`) for `LINE`. `null` when absent: the
 * manual price and gift routes carry one approval and never send it.
 */
export function readApprovalTarget(error: unknown): { target: ApprovalTarget; lineIds: string[] } | null {
  const response = responseOf(error)
  if (!response || response.status !== 422) return null
  const { error: code, approvalTarget, lineId, lineIds } = response.data
  if (typeof code !== 'string' || !PIN_FAILURE_CODES.has(code)) return null
  if (typeof approvalTarget !== 'string' || !(TARGETS as readonly string[]).includes(approvalTarget)) return null
  const ids = new Set<string>()
  if (approvalTarget === 'LINE') {
    if (typeof lineId === 'string') ids.add(lineId)
    if (Array.isArray(lineIds)) for (const id of lineIds) if (typeof id === 'string') ids.add(id)
  }
  return { target: approvalTarget as ApprovalTarget, lineIds: [...ids] }
}

/** The numbers of a `422 APPROVAL_REQUIRED`, or `null`. */
export function readApprovalRequired(error: unknown): ApprovalRequiredDetails | null {
  const parsed = readApprovalError(error)
  return parsed?.code === 'APPROVAL_REQUIRED' ? parsed.details : null
}

/** True for the errors the approval dialog explains inline (callers should not toast them). */
export function isApprovalFlowError(error: unknown): boolean {
  return readApprovalError(error) !== null
}

// ── Formatting ─────────────────────────────────────────────────────────────

const TIME = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })

/** «16:45» today, «6 dic, 09:05» another day. */
export function formatLockTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  const time = TIME.format(date)
  return sameDay ? time : `${DAY.format(date).replace('.', '')}, ${time}`
}

export function isLockedNow(lockedUntil: string | null | undefined, now: Date = new Date()): boolean {
  if (!lockedUntil) return false
  const until = new Date(lockedUntil).getTime()
  return Number.isFinite(until) && until > now.getTime()
}

function formatPercent(value: number): string {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} %`
}

const KIND_LABELS: Record<ManualPriceKind, string> = {
  PRICE_OVERRIDE: 'Precio manual',
  DISCOUNT: 'Descuento',
}

export interface ApprovalRequestSummary {
  kindLabel: string
  reduction: string
  threshold: string
  reference: string
  linesNote: string | null
}

export function describeApprovalRequest(details: ApprovalRequiredDetails): ApprovalRequestSummary {
  const count = details.itemIds?.length ?? 0
  return {
    kindLabel: KIND_LABELS[details.kind],
    reduction: formatPercent(details.requestedReductionPercent),
    threshold: formatPercent(details.thresholdPercent),
    reference: formatCentsMXN(details.referencePriceCents),
    linesNote: count > 1 ? `${count} productos pasan el límite; se muestra el de mayor baja.` : null,
  }
}

export interface ApprovalMessageContext {
  approverName?: string
  now?: Date
  /** Handoff 70 §8.2 / 72 §5.2: what is being approved (the NOT_ALLOWED text names it). */
  purpose?: 'PRICE_OVERRIDE' | 'RESERVED_STOCK' | 'CREDIT_LIMIT'
}

/** Spanish inline message for an approval error (never mentions the PIN digits). */
export function approvalErrorMessage(error: ApprovalError, context: ApprovalMessageContext = {}): string {
  const who = context.approverName?.trim() || 'Esta persona'
  switch (error.code) {
    case 'APPROVAL_PIN_INVALID': {
      // Live audit M7: the message names whose PIN was wrong when it is known.
      const name = context.approverName?.trim()
      const base = name ? `PIN incorrecto de ${name}.` : 'PIN incorrecto.'
      const left = error.remainingAttempts
      if (!left || left < 1) return base
      return left === 1
        ? `${base} Queda 1 intento antes de que se bloquee 15 minutos.`
        : `${base} Quedan ${left} intentos antes de que se bloquee 15 minutos.`
    }
    case 'APPROVAL_PIN_LOCKED': {
      const owner = context.approverName?.trim() ? `El PIN de ${context.approverName.trim()}` : 'El PIN de esta persona'
      const time = error.unlockAt ? formatLockTime(error.unlockAt, context.now) : ''
      const until = time ? ` hasta ${/^\d/.test(time) ? 'las ' : 'el '}${time}` : ''
      return `${owner} está bloqueado${until} por intentos fallidos. Puede desbloquearlo ahora creando un PIN nuevo en Mi perfil.`
    }
    case 'APPROVAL_PIN_NOT_SET':
      return `${who} todavía no tiene PIN. Puede crearlo en Mi perfil, o elige a otra persona.`
    case 'APPROVAL_NOT_ALLOWED':
      if (context.purpose === 'RESERVED_STOCK') {
        return `${who} no puede autorizar la venta de stock apartado en esta sucursal. Elige a otra persona.`
      }
      if (context.purpose === 'CREDIT_LIMIT') {
        return `${who} no puede autorizar ventas a crédito sobre el límite en esta sucursal. Elige a otra persona.`
      }
      return `${who} no puede autorizar precios en esta sucursal. Elige a otra persona.`
    case 'APPROVAL_REASON_REQUIRED':
      return `Escribe el motivo del cambio (de ${REASON_MIN} a ${REASON_MAX} caracteres).`
    case 'APPROVAL_REQUIRED':
      return 'Este cambio necesita la autorización de un gerente.'
  }
}

export const APPROVAL_GENERIC_ERROR = 'No se pudo aplicar el cambio. Revisa tu conexión e intenta de nuevo.'

/**
 * Thrown by a dialog's `send` when the caller already knows what to say inline (e.g. a PIN error
 * whose owner the backend does not name). The dialog shows `message` as is, keeps open and marks no
 * approver. It never carries the original request (risk item 2).
 */
export class ApprovalDialogError extends Error {
  /** Optional way out shown under the message; running it closes the dialog. */
  readonly action?: { label: string; run: () => void }

  constructor(message: string, action?: { label: string; run: () => void }) {
    super(message)
    this.name = 'ApprovalDialogError'
    this.action = action
  }
}

// ── Body and validation ────────────────────────────────────────────────────

export function normalizeReason(text: string): string {
  return text.trim()
}

export function isValidReason(text: string): boolean {
  const length = normalizeReason(text).length
  return length >= REASON_MIN && length <= REASON_MAX
}

export function isValidPin(pin: string): boolean {
  return PIN_PATTERN.test(pin)
}

export function sanitizePinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6)
}

/**
 * The re-send body: the SAME original body plus the top-level `reason` and `approval`
 * (handoff 44 §4 «UI flow» step 3). A fresh object; the original is never mutated.
 */
export function withApproval<T extends object>(
  original: T,
  reason: string,
  approval: ManagerApproval,
): T & { reason: string; approval: ManagerApproval } {
  return {
    ...original,
    reason: normalizeReason(reason),
    approval: { approverUserId: approval.approverUserId, pin: approval.pin },
  }
}

/**
 * The reserved-stock re-send (handoff 70 §8.2): the SAME charge body plus `reservedStockApproval`.
 * A fresh object; the original is never mutated.
 */
export function withReservedStockApproval<T extends object>(
  original: T,
  approval: ManagerApproval,
): T & { reservedStockApproval: ManagerApproval } {
  return { ...original, reservedStockApproval: { approverUserId: approval.approverUserId, pin: approval.pin } }
}

/**
 * The credit re-send (handoff 72 §5.2): the SAME charge body plus `creditApproval`. A fresh object;
 * the original is never mutated.
 */
export function withCreditApproval<T extends object>(
  original: T,
  approval: ManagerApproval,
): T & { creditApproval: ManagerApproval } {
  return { ...original, creditApproval: { approverUserId: approval.approverUserId, pin: approval.pin } }
}

/** Blank the PIN of a sent body and drop the serialized request kept by an axios error. */
export function scrubApprovalRequest(
  body:
    | { approval?: ManagerApproval; reservedStockApproval?: ManagerApproval; creditApproval?: ManagerApproval }
    | null
    | undefined,
  error?: unknown,
): void {
  if (body?.approval) body.approval.pin = ''
  if (body?.reservedStockApproval) body.reservedStockApproval.pin = ''
  if (body?.creditApproval) body.creditApproval.pin = ''
  if (error && typeof error === 'object') {
    const config = (error as { config?: { data?: unknown } }).config
    if (config && 'data' in config) config.data = undefined
  }
}

// ── Approvers ──────────────────────────────────────────────────────────────

export function approverAvailability(
  option: ApproverOption,
  now: Date = new Date(),
): { selectable: boolean; note: string | null } {
  if (option.hasPin === false) return { selectable: false, note: 'Sin PIN' }
  if (option.lockedUntil && isLockedNow(option.lockedUntil, now)) {
    return { selectable: false, note: `Bloqueado hasta ${formatLockTime(option.lockedUntil, now)}` }
  }
  return { selectable: true, note: null }
}
