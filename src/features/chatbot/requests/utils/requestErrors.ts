/**
 * Errors of the chatbot request inbox (handoffs 11, 12, 14 §11) → es-MX copy.
 *
 * Switches on status and `code`, never on `message`. `readRequestError` wraps the shared
 * envelope reader and adds what the typed 409s carry beyond it: `current` (so the row can be
 * patched without reloading), `current.zoneImpact` (ZONE_SET_CHANGED) and `intoRequestId`.
 */
import { readApiErrorEnvelope, type ApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { DEDUCTION_INVALID_MESSAGE } from '@/core/shared/refunds/deductions'
import type {
  ChatbotRequestDeniedCode,
  ChatbotSchedulingSlot,
  ChatbotSchedulingSlotsUpdate,
  ChatbotRequestErrorCurrent,
  ChatbotRequestPerson,
  ChatbotRequestStatus,
  ChatbotRequestZoneImpact,
} from '../interfaces/chatbot-request.types'
import { formatAvailableFrom } from './requestLabels'

export interface ChatbotRequestError extends ApiErrorEnvelope {
  /** The request as the server sees it now; `null` when the body carries none. */
  current: ChatbotRequestErrorCurrent | null
  /** Shortcut of `current.zoneImpact`. */
  zoneImpact: ChatbotRequestZoneImpact | null
  /** Target-side `409 VERSION_CONFLICT` of a merge: which side moved. */
  intoRequestId: string | null
  /** `409 SCHEDULED_TOO_EARLY` (handoff 21 §1.2): ISO instant from which the claim is possible. */
  claimableAt?: string | null
  /** `409 SLOT_UNAVAILABLE` (handoff 21 §3): the fresh list to swap into the picker. */
  slotsUpdate?: ChatbotSchedulingSlotsUpdate | null
  /** `422 SHIPPING_CHARGE_OUT_OF_RANGE` (handoff 42 §6): the current shipping cost, the highest charge allowed. */
  costCents?: number | null
  /** `422 EXPECTED_TOTAL_MISMATCH` (handoff 42 §6): the cart's merchandise total now. */
  currentTotalCents?: number | null
  /** `422 DEDUCTIONS_EXCEED_GROSS` (handoff 74 §11): the refund's gross, the highest total of deductions. */
  grossCents?: number | null
  /** `409 SHIPMENT_ACTIVE` of a CANCELLATION approval (doc 74 «Diferencias (T2)» #6: at the root). */
  shipmentId?: string | null
}

const centsOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const stringOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

const STATUSES: ReadonlySet<string> = new Set<ChatbotRequestStatus>([
  'NEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CANCELLED',
])

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readPerson(value: unknown): ChatbotRequestPerson | null {
  const person = asRecord(value)
  if (!person || typeof person.id !== 'string' || typeof person.displayName !== 'string') return null
  return { id: person.id, displayName: person.displayName }
}

function readZoneImpact(value: unknown): ChatbotRequestZoneImpact | null {
  const impact = asRecord(value)
  if (
    !impact ||
    typeof impact.requests !== 'number' ||
    typeof impact.customers !== 'number' ||
    typeof impact.setVersion !== 'number'
  ) {
    return null
  }
  return { requests: impact.requests, customers: impact.customers, setVersion: impact.setVersion }
}

function readCurrent(value: unknown): ChatbotRequestErrorCurrent | null {
  const raw = asRecord(value)
  if (!raw) return null
  const current: ChatbotRequestErrorCurrent = {}
  if (typeof raw.version === 'number') current.version = raw.version
  if (typeof raw.status === 'string' && STATUSES.has(raw.status)) {
    current.status = raw.status as ChatbotRequestStatus
  }
  if (raw.claimedBy === null) current.claimedBy = null
  else {
    const holder = readPerson(raw.claimedBy)
    if (holder) current.claimedBy = holder
  }
  const zoneImpact = readZoneImpact(raw.zoneImpact)
  if (zoneImpact) current.zoneImpact = zoneImpact
  return current
}

/**
 * `fieldErrors: [{path, code}]` of the 400/422 bodies of handoffs 16 and 20 (the shared envelope
 * only reads the validation-pipe shape): `path` → the codes found there.
 */
function readFieldErrorList(value: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  if (!Array.isArray(value)) return out
  for (const entry of value) {
    const item = asRecord(entry)
    if (!item || typeof item.path !== 'string' || item.path === '') continue
    out[item.path] = [...(out[item.path] ?? []), typeof item.code === 'string' ? item.code : 'INVALID']
  }
  return out
}

function readSlot(value: unknown): ChatbotSchedulingSlot | null {
  const slot = asRecord(value)
  if (!slot || typeof slot.startsAt !== 'string' || Number.isNaN(new Date(slot.startsAt).getTime())) return null
  return { startsAt: slot.startsAt, withinWindow: slot.withinWindow !== false, available: true }
}

/** The list a `409 SLOT_UNAVAILABLE` carries; `null` for any other answer. */
function readSlotsUpdate(body: Record<string, unknown> | null): ChatbotSchedulingSlotsUpdate | null {
  if (!body || body.code !== 'SLOT_UNAVAILABLE' || !Array.isArray(body.slots)) return null
  return {
    slots: body.slots.map(readSlot).filter((slot): slot is ChatbotSchedulingSlot => slot !== null),
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : '',
    whatsappWindowClosesAt: typeof body.whatsappWindowClosesAt === 'string' ? body.whatsappWindowClosesAt : null,
  }
}

export function readRequestError(err: unknown): ChatbotRequestError {
  const envelope = readApiErrorEnvelope(err)
  const response = asRecord(asRecord(err)?.response)
  const body = asRecord(response?.data)
  const current = readCurrent(body?.current)
  return {
    ...envelope,
    fieldErrors: { ...readFieldErrorList(body?.fieldErrors), ...envelope.fieldErrors },
    current,
    zoneImpact: current?.zoneImpact ?? null,
    intoRequestId: typeof body?.intoRequestId === 'string' ? body.intoRequestId : null,
    claimableAt: typeof body?.claimableAt === 'string' ? body.claimableAt : null,
    slotsUpdate: readSlotsUpdate(body),
    costCents: centsOrNull(body?.costCents),
    currentTotalCents: centsOrNull(body?.currentTotalCents),
    // Doc 74 «Diferencias (T2)» #6: the inbox envelope `{statusCode, code, message, current}` carries
    // `grossCents` and `shipmentId` at the root; `details` (L3) is read first in case it comes there.
    grossCents: centsOrNull(asRecord(body?.details)?.grossCents ?? body?.grossCents),
    shipmentId: stringOrNull(asRecord(body?.details)?.shipmentId ?? body?.shipmentId),
  }
}

/** `400 VALIDATION_ERROR` on a stored customerKey or cursor: reload the list, never retry the same value. */
export function isStaleCustomerKeyError(err: unknown): boolean {
  const { status, code } = readApiErrorEnvelope(err)
  return status === 400 && code === 'VALIDATION_ERROR'
}

const NETWORK = 'No se pudo conectar. Revisa tu conexión e intenta de nuevo.'

function pluralZone({ requests, customers }: ChatbotRequestZoneImpact): string {
  const r = requests === 1 ? '1 solicitud' : `${requests} solicitudes`
  const c = customers === 1 ? '1 cliente' : `${customers} clientes`
  return `${r} de ${c}`
}

const CODE_COPY: Record<string, string> = {
  VERSION_CONFLICT: 'La solicitud cambió mientras la mirabas. No se aplicó tu acción; revisa y vuelve a intentarlo.',
  REQUEST_CLOSED: 'Esta solicitud ya se cerró. Otra persona la resolvió o el cliente la canceló.',
  CANCEL_NOT_ALLOWED: 'Esta solicitud no se puede cancelar.',
  IDEMPOTENCY_CONFLICT: 'Esta acción no coincide con la que ya se registró. Actualiza la solicitud y revísala antes de decidir.',
  MERGE_NOT_ALLOWED: 'Estas solicitudes no se pueden unir: deben ser del mismo cliente, del mismo tipo y de la misma conversación.',
  NOT_ASSIGNEE: 'Solo quien la atiende puede hacerlo. Para actuar sobre la de otra persona hace falta el permiso de reasignar.',
  INSUFFICIENT_PERMISSIONS: 'No tienes permiso para hacer esto.',
  ACTION_NOT_ALLOWED: 'Esta acción ya no aplica a la solicitud en su estado actual.',
  USER_NOT_ASSIGNABLE: 'Esa persona no puede atender solicitudes en esta sucursal. Elige a otra.',
  CUSTOMER_PHONE_MISMATCH: 'El teléfono de ese cliente no coincide con el de la solicitud.',
  VALIDATION_ERROR: 'Revisa los datos e intenta de nuevo.',
  NOT_FOUND: 'Esta solicitud ya no existe en esta sucursal.',
  COMPLAINT_OUTCOME_REQUIRED: 'Elige cómo terminó la queja para poder finalizar la conversación.',
  SESSION_NOT_ACTIVE: 'La conversación no está activa en este momento. Actualiza y revisa antes de continuar.',
  STALE_EPOCH: 'La conversación cambió mientras la mirabas. Actualiza e intenta de nuevo.',
  WINDOW_CLOSED: 'La ventana de 24 h de WhatsApp está cerrada: no se puede escribir hasta que el cliente responda.',
  WINDOW_OPEN: 'La ventana de 24 h sigue abierta: escribe un mensaje en lugar de enviar la plantilla.',
  TEMPLATE_NOT_CONFIGURED: 'Esta sucursal no tiene plantilla configurada. Pide a un administrador que la agregue en Atención del chatbot.',
  TEMPLATE_ALREADY_SENT: 'Ya se envió una plantilla en esta ventana cerrada. Solo se puede enviar una por ventana.',
  MEDIA_NOT_FOUND: 'No encontramos ese archivo. Súbelo de nuevo.',
  MEDIA_PURGED: 'Ese archivo ya no está disponible: se borró por antigüedad.',
  MEDIA_TYPE_MISMATCH: 'El archivo no coincide con el tipo elegido (imagen o PDF).',
  RANGE_TOO_LARGE: 'El rango de fechas es demasiado amplio: elige un máximo de 92 días.',
  FORBIDDEN: 'No tienes acceso a esta sucursal.',
  UNAUTHORIZED: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  SLOT_UNAVAILABLE: 'Ese horario ya no está disponible. Elige uno de la lista actualizada.',
  RESCHEDULE_NOT_ALLOWED: 'Ya no se puede reagendar: alguien la tomó o la conversación ya empezó.',
  NOT_SCHEDULED: 'Esta solicitud no está agendada.',
  SCHEDULING_DISABLED: 'El agendado está desactivado en esta sucursal.',
  SCHEDULED_TOO_EARLY: 'Todavía no se puede atender: la conversación está agendada.',
  INTERNAL_ERROR: 'Ocurrió un error inesperado. Reintenta: se envía la misma acción.',
  // Shipping codes of the SHIPPING_CHARGE resolve (handoff 42 §5–§6): checked before anything is written.
  SHIPPING_CHARGE_OUT_OF_RANGE: 'El cobro es mayor que el costo actual del envío. Escribe un monto menor.',
  EXPECTED_TOTAL_MISMATCH:
    'Cambiaron los precios del carrito desde que el bot preguntó, así que no se puede aprobar con ese carrito. Recházala: el bot volverá a preguntar.',
  DELIVERY_ZONE_DENIED: 'La zona de entrega de este destino cambió y ya no tiene servicio. Recházala.',
  DELIVERY_ZONE_PENDING: 'La zona de entrega de este destino cambió y está pendiente de validar. Recházala.',
  PRODUCT_NOT_FOUND: 'Uno de los productos del carrito ya no existe. Recházala: el bot volverá a preguntar.',
  CUSTOMER_PHONE_AMBIGUOUS:
    'Hay varios clientes con este teléfono y no se pudo saber de quién es la dirección. Vincula el cliente correcto o recházala.',
  SHIPPING_ADDRESS_NOT_FOUND: 'La dirección guardada del cliente ya no existe. Recházala: el bot volverá a preguntar.',
  SHIPPING_ORIGIN_NOT_CONFIGURED:
    'La sucursal no tiene configurado el origen de los envíos. Pide a un administrador que lo configure en Envíos.',
  PACKAGING_DATA_MISSING:
    'A un producto del carrito le faltan medidas o peso para cotizar el envío. Complétalos en el catálogo o recházala.',
  NO_SHIPPING_BOX_FITS: 'Ninguna caja configurada alcanza para este pedido. Revisa las cajas en Envíos o recházala.',
  SHIPPING_QUOTE_UNAVAILABLE: 'No se pudo cotizar el envío en este momento. Reintenta en unos minutos.',
  // CANCELLATION approvals (handoff 74 §4.2, §11, L2): nothing was written and the request stays open.
  SALE_NOT_CANCELLABLE: 'La venta ya no se puede cancelar. Actualiza la solicitud y recházala para explicarle al cliente.',
  SALE_DELIVERED_CANNOT_CANCEL: 'El pedido ya se entregó: no se puede cancelar. Recházala y explícale al cliente.',
  SHIPMENT_ACTIVE: 'El pedido tiene un envío en curso: no se puede cancelar. Recházala y explícale al cliente.',
  REFUND_DEDUCTION_FORBIDDEN:
    'No tienes permiso para cambiar las deducciones. Aprueba con las deducciones esperadas o pide el permiso «Cambiar las deducciones de un reembolso».',
  REFUND_DEDUCTION_REASON_REQUIRED: 'Escribe el motivo de cada deducción que cambiaste o agregaste.',
  DEDUCTIONS_EXCEED_GROSS: 'Las deducciones no pueden pasar de lo pagado.',
  REFUND_DEDUCTION_INVALID: DEDUCTION_INVALID_MESSAGE,
  // Doc 74 §11 + «Diferencias (T4)» 7: approving with destination STORE_CREDIT. Nothing was written.
  STORE_CREDIT_CUSTOMER_REQUIRED: 'La venta ya no tiene cliente: no se puede abonar a saldo a favor. No se aprobó nada.',
  CONCURRENT_UPDATE_CONFLICT: 'El cliente de la venta cambió en ese momento. No se aprobó nada: vuelve a intentarlo.',
}

/** `422 DEDUCTIONS_EXCEED_GROSS` with the gross the backend sent. */
export function deductionsExceedGrossMessage(grossCents: number | null | undefined): string {
  return typeof grossCents === 'number' && Number.isFinite(grossCents)
    ? `Las deducciones no pueden pasar de lo pagado (${formatCentsMXN(grossCents)}).`
    : CODE_COPY.DEDUCTIONS_EXCEED_GROSS!
}

/** `422 SHIPPING_CHARGE_OUT_OF_RANGE` under the amount: the current cost is the new maximum. */
export function shippingChargeOutOfRangeMessage(costCents: number | null | undefined): string {
  return typeof costCents === 'number' && Number.isFinite(costCents)
    ? `El costo del envío cambió: ahora el cobro puede ser de hasta ${formatCentsMXN(costCents)}.`
    : CODE_COPY.SHIPPING_CHARGE_OUT_OF_RANGE!
}

export interface ErrorCopyOptions {
  /** IANA zone for the times in the copy; defaults to the runtime zone. */
  timeZone?: string
  /** Injected "current" instant (tests); defaults to `new Date()`. */
  now?: Date
}

/** Copy for a command or read failure. Accepts the raw axios error or an already-read one. */
export function requestErrorMessage(err: unknown, options: ErrorCopyOptions = {}): string {
  const error = isReadError(err) ? err : readRequestError(err)
  const { status, code, current, zoneImpact } = error

  if (status === null) return NETWORK

  if (code === 'REQUEST_CLAIMED_BY_OTHER') {
    const holder = current?.claimedBy?.displayName
    return `${holder ?? 'Otra persona'} ya tomó esta solicitud. No se aplicó tu acción.`
  }
  if (code === 'SCHEDULED_TOO_EARLY') {
    const from = formatAvailableFrom(error.claimableAt, options)
    return from ? `Todavía no se puede atender. Disponible desde ${from}.` : CODE_COPY.SCHEDULED_TOO_EARLY!
  }
  if (code === 'ZONE_SET_CHANGED') {
    return zoneImpact
      ? `Cambiaron los clientes de este código postal: ahora resolverías ${pluralZone(zoneImpact)}. Revisa y confirma con los datos nuevos.`
      : 'Cambiaron los clientes de este código postal. Revisa y confirma con los datos nuevos.'
  }
  if (code === 'SHIPPING_CHARGE_OUT_OF_RANGE') return shippingChargeOutOfRangeMessage(error.costCents)
  if (code === 'DEDUCTIONS_EXCEED_GROSS') return deductionsExceedGrossMessage(error.grossCents)
  if (code && CODE_COPY[code]) return CODE_COPY[code]!

  if (status >= 500) return 'No se pudo confirmar la acción. Reintenta: se envía la misma acción.'
  if (status === 401) return CODE_COPY.UNAUTHORIZED!
  if (status === 403) return CODE_COPY.FORBIDDEN!
  if (status === 404) return CODE_COPY.NOT_FOUND!
  return 'No se pudo completar la acción. Intenta de nuevo.'
}

function isReadError(err: unknown): err is ChatbotRequestError {
  const record = asRecord(err)
  return !!record && 'fieldErrors' in record && 'current' in record && 'intoRequestId' in record
}

/**
 * Why an action is missing (`deniedActions[].code`, handoff 14 §14.4): the same codes the command
 * would answer, so the tooltip never disagrees with the server. `assignee` is the row's own.
 */
export function deniedActionReason(
  code: ChatbotRequestDeniedCode,
  assignee?: ChatbotRequestPerson | null,
  options: ErrorCopyOptions & { claimableAt?: string | null } = {},
): string {
  switch (code) {
    case 'INSUFFICIENT_PERMISSIONS':
      return 'No tienes permiso para hacerlo.'
    case 'REQUEST_CLAIMED_BY_OTHER':
      return `La atiende ${assignee?.displayName ?? 'otra persona'}.`
    case 'NOT_ASSIGNEE':
      return 'Solo quien la atiende puede hacerlo.'
    case 'CANCEL_NOT_ALLOWED':
      return 'Esta solicitud no se puede cancelar.'
    case 'SCHEDULED_TOO_EARLY': {
      // «Disponible desde 9:55» / «mañana 9:25»: the local time of `claimableAt`, never a generic reason.
      const from = formatAvailableFrom(options.claimableAt, options)
      return from ? `Disponible desde ${from}` : CODE_COPY.SCHEDULED_TOO_EARLY!
    }
    default:
      return 'No está disponible ahora.'
  }
}
