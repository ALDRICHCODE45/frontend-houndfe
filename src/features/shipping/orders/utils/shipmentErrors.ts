/**
 * Spanish copy and classification of the label errors (handoff 37 §7). Body:
 * `{ statusCode, error, code, message, details? }` (`error` = `code`); the permission guard sends only
 * `error: "INSUFFICIENT_PERMISSIONS"`. Raw codes never reach the screen.
 *
 * `uncertain` drives the Idempotency-Key rule of a purchase (risk 1): with no response, a 5xx
 * without a definite provider code or `IDEMPOTENCY_KEY_IN_FLIGHT` we cannot know whether a label was
 * bought, so the same attempt (same key, same body) is the only thing that may be sent again.
 *
 * Backend L18: provider rejections are definite — nothing was bought: `502 PROVIDER_ERROR`, the
 * provider 4xx codes (`PROVIDER_VALIDATION`, `PROVIDER_INSUFFICIENT_BALANCE`, …) and `503
 * PROVIDER_NOT_CONNECTED` / `PROVIDER_AUTH_FAILED`. A doubtful outcome always comes as `202
 * PURCHASE_UNKNOWN` (a shipment, never an error), so these never hold the key.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { orderErrorMessage, REQUOTE_CODES } from '@/features/shipping/pos-order/utils/posOrderErrors'
import { calendarDateText, providerLabel } from './orderFormat'
import { labelFormatLabel } from './shipmentFormat'

export interface ShipmentApiError {
  status: number | null
  /** The domain code; `NETWORK` without a response; `SERVER_ERROR` for a 5xx without one. */
  code: string
  details: Record<string, unknown> | null
  uncertain: boolean
}

const DOMAIN_CODE = /^[A-Z][A-Z0-9_]*$/

/** 5xx answers that are definite provider failures (L18): nothing was bought. */
const DEFINITE_SERVER_CODES: ReadonlySet<string> = new Set(['PROVIDER_ERROR', 'PROVIDER_NOT_CONNECTED', 'PROVIDER_AUTH_FAILED'])

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function codeOf(value: unknown): string | null {
  return typeof value === 'string' && DOMAIN_CODE.test(value) ? value : null
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export function readShipmentError(error: unknown): ShipmentApiError {
  const response = asRecord(asRecord(error)?.response)
  const status = typeof response?.status === 'number' ? response.status : null
  if (!response || status === null) return { status: null, code: 'NETWORK', details: null, uncertain: true }
  const data = asRecord(response.data)
  const message = data?.message
  const code =
    codeOf(data?.code) ??
    codeOf(data?.error) ??
    (message === 'IDEMPOTENCY_KEY_REQUIRED' || (Array.isArray(message) && message.includes('IDEMPOTENCY_KEY_REQUIRED'))
      ? 'IDEMPOTENCY_KEY_REQUIRED'
      : null) ??
    (status >= 500 ? 'SERVER_ERROR' : status === 403 ? 'INSUFFICIENT_PERMISSIONS' : status === 400 ? 'VALIDATION' : 'UNKNOWN')
  // L28: a framework validation 400 carries no domain code; keep its first message so the
  // cashier never sees a mute error.
  const firstMessage = (Array.isArray(message) ? stringList(message)[0] : typeof message === 'string' ? message : '')?.trim()
  const details = asRecord(data?.details) ?? (code === 'VALIDATION' && firstMessage ? { validation: firstMessage.slice(0, 300) } : null)
  return {
    status,
    code,
    details,
    uncertain: (status >= 500 && !DEFINITE_SERVER_CODES.has(code)) || code === 'IDEMPOTENCY_KEY_IN_FLIGHT',
  }
}

function providerText(details: Record<string, unknown> | null, fallback = 'El proveedor'): string {
  return typeof details?.provider === 'string' ? providerLabel(details.provider) ?? fallback : fallback
}

const ADDRESS_FIELDS: Record<string, string> = {
  street: 'calle',
  zipCode: 'código postal',
  state: 'estado',
  municipality: 'municipio',
  neighborhood: 'colonia',
}
const CARTA_PORTE_FIELDS: Record<string, string> = {
  satProductCode: 'clave de producto SAT',
  satUnitCode: 'clave de unidad SAT',
  packageType: 'tipo de empaque',
}
const INSURANCE_FIELDS: Record<string, string> = {
  commodityId: 'tipo de mercancía',
  commodityDescription: 'tipo de mercancía',
  beneficiary: 'beneficiario',
}

function fieldList(details: Record<string, unknown> | null, names: Record<string, string>): string {
  const labels = stringList(details?.missing).map((field) => names[field] ?? field)
  return [...new Set(labels)].join(', ')
}

function formatsText(details: Record<string, unknown> | null): string {
  const formats = stringList(details?.supported).map(labelFormatLabel)
  return formats.length ? formats.join(' o ') : 'el formato comprado'
}

// ─── Label data limits (EP audit 2026-12-02, handoff 37 §2) ───────────────────────────
//
// `422 CONTACT_PHONE_INVALID { party, field: 'phone' }` and `422 LABEL_FIELD_INVALID { party, field,
// rule, limit? }` are checked before the price check, any shipment row and any provider call: nothing
// is written or bought. They are definite (no held key), so the next «Comprar guía» is a new attempt.

type LabelParty = 'sender' | 'recipient'

function partyOf(details: Record<string, unknown> | null): LabelParty | null {
  return details?.party === 'sender' || details?.party === 'recipient' ? details.party : null
}

/** Spanish noun (with its article) and grammatical gender of each address field. */
const LABEL_FIELDS: Record<string, { noun: string; feminine: boolean }> = {
  phone: { noun: 'teléfono', feminine: false },
  street: { noun: 'calle', feminine: true },
  exteriorNumber: { noun: 'número exterior', feminine: false },
  interiorNumber: { noun: 'número interior', feminine: false },
  neighborhood: { noun: 'colonia', feminine: true },
  postalCode: { noun: 'código postal', feminine: false },
  zipCode: { noun: 'código postal', feminine: false },
}

const PARTY_TEXT: Record<LabelParty, string> = { recipient: 'del cliente', sender: 'del origen' }
const NOTHING_BOUGHT = 'No se compró la guía: corrígelo y vuelve a comprar.'

function labelFieldText(details: Record<string, unknown> | null): string {
  const party = partyOf(details)
  const who = party ? PARTY_TEXT[party] : 'de la dirección'
  const field = typeof details?.field === 'string' ? LABEL_FIELDS[details.field] : undefined
  if (!field) return party ? `Un dato de la dirección ${who} no es válido para la paquetería.` : 'Un dato de la dirección no es válido para la paquetería.'
  const subject = `${field.feminine ? 'La' : 'El'} ${field.noun} ${who}`
  const limit = typeof details?.limit === 'number' && details.limit > 0 ? details.limit : null
  switch (details?.rule) {
    case 'MIN_LENGTH':
      return limit ? `${subject} debe tener al menos ${limit} caracteres.` : `${subject} es demasiado ${field.feminine ? 'corta' : 'corto'}.`
    case 'MAX_LENGTH':
      return `${subject} es demasiado ${field.feminine ? 'larga' : 'largo'}${limit ? ` (máx. ${limit})` : ''}.`
    case 'FORMAT':
      return field.noun === 'código postal' ? `${subject} no es válido (5 dígitos).` : `${subject} no tiene un formato válido.`
    default:
      return `${subject} no es válid${field.feminine ? 'a' : 'o'} para la paquetería.`
  }
}

/**
 * Where the cashier fixes a label data error: `customer` (the customer's address / phone) for the
 * recipient, `origin` (Envíos → Origen) for the sender, `null` for any other error.
 */
export function labelDataFix(code: string, details: Record<string, unknown> | null): 'customer' | 'origin' | null {
  if (code !== 'CONTACT_PHONE_INVALID' && code !== 'LABEL_FIELD_INVALID') return null
  const party = partyOf(details)
  return party === 'recipient' ? 'customer' : party === 'sender' ? 'origin' : null
}

/** Provider texts are capped by the backend at 300 characters; the UI keeps the same bound. */
const PROVIDER_TEXT_MAX = 300
const VERBATIM_CODES: ReadonlySet<string> = new Set(['PROVIDER_ERROR', 'PROVIDER_VALIDATION'])

/**
 * EP audit: `PROVIDER_ERROR` / `PROVIDER_VALIDATION` carry the provider text verbatim in
 * `details.message` (Spanish from Envíos Perros, may be `null`). Shown under the Spanish summary.
 */
export function providerVerbatim(code: string, details: Record<string, unknown> | null): string | null {
  if (!VERBATIM_CODES.has(code)) return null
  const message = typeof details?.message === 'string' ? details.message.trim() : ''
  return message ? message.slice(0, PROVIDER_TEXT_MAX) : null
}

/** 409 SHIPMENT_LABEL_PENDING on reconcile (handoff 37 §4, T9). */
export const LABEL_PENDING_RECONCILE_MESSAGE = 'Skydropx todavía está generando la guía. Se completará sola.'

/**
 * 202 with `pendingReason: LABEL_PENDING` (handoff 37 §2.1.1, T9): bought and paid, the label is
 * generated after the answer. Shown in the purchase dialog and the order block.
 */
export function labelPendingTitle(provider: string | null | undefined): string {
  return `Generando guía en ${providerLabel(provider) ?? 'la paquetería'}…`
}
export const LABEL_PENDING_MESSAGE =
  'Ya está pagada. Se completa sola: revisamos cada pocos minutos y el PDF de la guía aparece aquí en cuanto esté lista. No la vuelvas a generar.'

/** 202 PURCHASE_UNKNOWN (handoff 37 §2.1 / L18), verbatim in the purchase dialog and the order block. */
export const PURCHASE_UNKNOWN_MESSAGE = 'No pudimos confirmar si la guía se generó. No la vuelvas a generar: la estamos verificando.'

/** Definite provider failures where «Reintentar» (a new attempt) makes sense (L18: 4xx / 502). */
const PURCHASE_RETRY_CODES: ReadonlySet<string> = new Set(['PROVIDER_ERROR', 'PROVIDER_VALIDATION', 'PROVIDER_INSUFFICIENT_BALANCE'])
/** Definite failures a retry cannot fix from the POS (server setup): no retry, no buy button. */
const PURCHASE_STOP_CODES: ReadonlySet<string> = new Set(['PROVIDER_NOT_CONNECTED', 'PROVIDER_AUTH_FAILED', 'PRODUCTION_PURCHASE_BLOCKED'])

/**
 * What the purchase dialog offers after a definite error: `retry` relabels «Comprar guía» as
 * «Reintentar» (a new attempt with a fresh key, see useLabelPurchase), `stop` hides it, `null`
 * keeps the form as is. Uncertain results use the same-key retry instead.
 */
export function purchaseRetryOffer(code: string): 'retry' | 'stop' | null {
  if (PURCHASE_RETRY_CODES.has(code)) return 'retry'
  if (PURCHASE_STOP_CODES.has(code)) return 'stop'
  return null
}

const UNCERTAIN_PURCHASE = 'No supimos si se compró la guía. Revisa tu conexión y usa «Reintentar»: no se comprará dos veces.'

const PURCHASE_MESSAGES: Record<string, string> = {
  PRODUCTION_PURCHASE_BLOCKED: 'Este ambiente no puede comprar guías reales.',
  SHIPMENT_ALREADY_ACTIVE: 'Este pedido ya tiene una guía (o una compra en curso). Actualizamos la información.',
  ORDER_NOT_CARRIER: 'Este pedido no es por paquetería: no lleva guía.',
  SALE_NOT_CONFIRMED: 'La guía se genera cuando el pedido ya está cobrado.',
  SALE_NOT_FOUND: 'No encontramos este pedido. Actualizamos la información.',
  SHIPPING_SELECTION_REQUIRED: 'El pedido no tiene tarifa elegida. Usa «Cambiar tarifa» para elegir una.',
  SHIPPING_ORIGIN_NOT_CONFIGURED: 'Falta configurar el origen de envíos (Envíos → Origen).',
  PICKUP_REQUIRED_AT_PURCHASE:
    'Este servicio («Económica con Recolección») pide agendar la recolección al comprar y todavía no se puede desde el punto de venta. Elige otra tarifa con «Cambiar tarifa».',
  SHIPPING_OPTION_UNAVAILABLE: 'La paquetería ya no ofrece esta tarifa. Usa «Cambiar tarifa» para elegir otra; el cobro al cliente no cambia.',
  SHIPPING_SELECTION_CHANGED: 'La tarifa del pedido cambió mientras comprabas. Actualizamos el pedido: revisa la tarifa y vuelve a comprar.',
  IDEMPOTENCY_KEY_IN_FLIGHT: 'Todavía estamos procesando la compra. Espera un momento y usa «Reintentar».',
  IDEMPOTENCY_KEY_CONFLICT: 'Esa compra ya se envió con otros datos. Cierra y vuelve a abrir «Generar guía».',
  IDEMPOTENCY_KEY_REQUIRED: 'No pudimos enviar la compra. Intenta de nuevo.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede generar guías.',
  FORBIDDEN: 'Tu rol no puede generar guías.',
  NETWORK: UNCERTAIN_PURCHASE,
  SERVER_ERROR: UNCERTAIN_PURCHASE,
}

export function purchaseErrorMessage(code: string, details: Record<string, unknown> | null): string {
  switch (code) {
    case 'ORDER_BALANCE_DUE': {
      const open = typeof details?.openDebtCents === 'number' ? details.openDebtCents : null
      return open === null
        ? 'Aún hay saldo por cobrar. Cóbralo completo para generar la guía.'
        : `Aún falta cobrar ${formatCentsMXN(open)}. Cobra el saldo completo para generar la guía.`
    }
    case 'CARTA_PORTE_REQUIRED': {
      const fields = fieldList(details, CARTA_PORTE_FIELDS)
      return fields ? `Falta la Carta Porte: ${fields}.` : 'Faltan claves de la Carta Porte.'
    }
    case 'INSURANCE_DETAILS_REQUIRED': {
      const fields = fieldList(details, INSURANCE_FIELDS)
      return fields ? `Faltan datos del seguro: ${fields}.` : 'Faltan datos del seguro.'
    }
    case 'INSURANCE_RFC_REQUIRED':
      return details?.beneficiary === 'recipient'
        ? 'El seguro a nombre del cliente necesita el RFC del cliente. Agrégalo en su ficha o elige a la tienda como beneficiaria.'
        : 'El seguro a nombre de la tienda necesita el RFC de la tienda (Envíos → Origen).'
    case 'INSURANCE_NOT_AVAILABLE':
      return `${providerText(details)} no permite el seguro en esta tarifa desde el punto de venta.`
    case 'CONTACT_EMAIL_REQUIRED':
      return 'Falta el correo de contacto de la tienda. Agrégalo en Envíos → Origen y vuelve a intentar. No se cobró nada al proveedor.'
    case 'SHIPPING_ADDRESS_INCOMPLETE': {
      const fields = fieldList(details, ADDRESS_FIELDS)
      return fields ? `A la dirección de envío le falta: ${fields}.` : 'La dirección de envío está incompleta.'
    }
    case 'LABEL_FORMAT_NOT_SUPPORTED':
      return `${providerText(details, 'Esta paquetería')} solo acepta ${formatsText(details)} para esta guía.`
    case 'PROVIDER_INSUFFICIENT_BALANCE':
      return `No hay saldo suficiente en el saldo de ${providerText(details, 'la paquetería')}. Recarga la cuenta y vuelve a intentar.`
    case 'CONTACT_PHONE_INVALID': {
      const party = partyOf(details)
      const who = party ? PARTY_TEXT[party] : 'de contacto'
      return `El teléfono ${who} debe tener 10 dígitos. ${NOTHING_BOUGHT}`
    }
    case 'LABEL_FIELD_INVALID':
      return `${labelFieldText(details)} ${NOTHING_BOUGHT}`
    // The provider text (providerVerbatim) is shown under this summary, never inside it.
    case 'PROVIDER_VALIDATION':
      return `${providerText(details)} rechazó los datos de la guía. Revisa la dirección y el contacto.`
    case 'PROVIDER_ERROR':
      return `${providerText(details)} respondió con un error. No se compró la guía: usa «Reintentar».`
    case 'PROVIDER_NOT_CONNECTED':
      return `${providerText(details)} no está conectado. Revisa Envíos → Proveedores.`
    case 'PROVIDER_AUTH_FAILED':
      return `${providerText(details)} rechazó las credenciales del servidor. Avisa al administrador.`
    default:
      if (code === 'VALIDATION' && typeof details?.validation === 'string') {
        return `El servidor rechazó los datos de la guía: ${details.validation}. No se compró nada.`
      }
      return PURCHASE_MESSAGES[code] ?? 'No se pudo generar la guía. Intenta de nuevo.'
  }
}

const LABEL_MESSAGES: Record<string, string> = {
  LABEL_NOT_AVAILABLE: 'La guía todavía no está disponible para descargar.',
  POLICY_NOT_AVAILABLE: 'La póliza del seguro todavía no está disponible.',
  SHIPMENT_NOT_FOUND: 'No encontramos esta guía. Actualiza el pedido.',
  PROVIDER_ERROR: 'La paquetería no entregó el PDF. Intenta de nuevo.',
  PROVIDER_NOT_CONNECTED: 'La paquetería no está conectada. Revisa Envíos → Proveedores.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede descargar guías.',
  NETWORK: 'No se pudo descargar. Revisa tu conexión e intenta de nuevo.',
  SERVER_ERROR: 'No se pudo descargar. Intenta de nuevo.',
}

export function labelErrorMessage(code: string, details: Record<string, unknown> | null): string {
  if (code === 'LABEL_FORMAT_NOT_SUPPORTED') return `Esta guía solo se puede imprimir en ${formatsText(details)}.`
  return LABEL_MESSAGES[code] ?? 'No se pudo descargar el PDF. Intenta de nuevo.'
}

const RECONCILE_MESSAGES: Record<string, string> = {
  SHIPMENT_NOT_UNKNOWN: 'Esta compra ya no está pendiente de conciliar. Actualizamos el pedido.',
  // T9 (handoff 37 §4): Skydropx bought it and is still generating the label; it resolves alone.
  SHIPMENT_LABEL_PENDING: LABEL_PENDING_RECONCILE_MESSAGE,
  RECONCILE_REASON_REQUIRED: 'El motivo lleva de 3 a 200 caracteres.',
  TRACKING_NUMBER_REQUIRED: 'Escribe el número de guía (3 a 64 letras, números o guiones).',
  SHIPMENT_NOT_FOUND: 'No encontramos esta guía. Actualizamos el pedido.',
  INSUFFICIENT_PERMISSIONS: 'Solo un gerente puede conciliar guías.',
  FORBIDDEN: 'Solo un gerente puede conciliar guías.',
  PROVIDER_ERROR: 'La paquetería no respondió. Intenta de nuevo o resuelve a mano.',
  PROVIDER_NOT_CONNECTED: 'La paquetería no está conectada. Resuelve a mano después de revisar su panel.',
  NETWORK: 'No se pudo conciliar. Revisa tu conexión e intenta de nuevo.',
  SERVER_ERROR: 'No se pudo conciliar. Intenta de nuevo.',
}

export function reconcileErrorMessage(code: string, _details: Record<string, unknown> | null): string {
  return RECONCILE_MESSAGES[code] ?? 'No se pudo conciliar. Intenta de nuevo.'
}

/** Re-quote / re-selection on a charged order (§2.6): the new codes, then the draft catalog. */
export function reselectErrorMessage(error: Pick<ShipmentApiError, 'status' | 'code' | 'details'>): string {
  switch (error.code) {
    case 'DELIVERY_METHOD_LOCKED':
      return 'Este pedido es solo paquetería: no se puede cambiar a reparto propio.'
    case 'INSURANCE_CHARGE_LOCKED':
      return error.details?.insuranceChargedToCustomer === true
        ? 'El cliente pagó el seguro: la nueva tarifa debe llevar seguro cobrado al cliente.'
        : 'No se puede cobrar seguro al cliente en un pedido ya cobrado: el seguro solo puede absorberlo la tienda.'
    case 'SHIPMENT_ALREADY_ACTIVE':
      return 'Este pedido ya tiene una guía (o una compra en curso): no se puede cambiar la tarifa.'
    case 'INSUFFICIENT_PERMISSIONS':
    case 'FORBIDDEN':
      return 'Necesitas el permiso de generar guías para cambiar la tarifa.'
    case 'SALE_NOT_FOUND':
      return 'No encontramos este pedido.'
    case 'NETWORK':
    case 'SERVER_ERROR':
      return 'No se pudo completar. Revisa tu conexión e intenta de nuevo.'
    case 'SHIPPING_QUOTE_NOT_FOUND':
    case 'SHIPPING_QUOTE_EXPIRED':
    case 'SHIPPING_QUOTE_STALE':
      return 'La cotización venció o cambió. Volvimos a cotizar: elige la tarifa de nuevo.'
    default:
      return orderErrorMessage({ status: error.status, code: error.code, details: error.details, aborted: false }, 'selection')
  }
}

export function reselectNeedsRequote(code: string): boolean {
  return REQUOTE_CODES.has(code)
}

// ─── «Cancelar guía» (handoff 39 §1, §9) ────────────────────────────────────────────

function providerMessage(details: Record<string, unknown> | null): string | null {
  return typeof details?.message === 'string' && details.message.trim() ? details.message.trim() : null
}

const UNCERTAIN_CANCEL = 'No supimos si la cancelación llegó a la paquetería. Revisa tu conexión y usa «Reintentar»: no se cancelará dos veces.'

const CANCEL_MESSAGES: Record<string, string> = {
  CANCEL_REASON_REQUIRED: 'El motivo lleva de 3 a 200 caracteres.',
  SHIPMENT_CANCEL_IN_PROGRESS: 'Ya hay una cancelación en curso para esta guía. Actualizamos el pedido.',
  IDEMPOTENCY_KEY_IN_FLIGHT: 'Todavía estamos procesando la cancelación. Espera un momento y usa «Reintentar».',
  IDEMPOTENCY_KEY_CONFLICT: 'Esa cancelación ya se envió con otro motivo. Actualizamos el pedido.',
  IDEMPOTENCY_KEY_REQUIRED: 'No pudimos enviar la cancelación. Intenta de nuevo.',
  PRODUCTION_PURCHASE_BLOCKED: 'Este ambiente no puede cancelar guías reales.',
  SHIPMENT_NOT_FOUND: 'No encontramos esta guía. Actualizamos el pedido.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede cancelar guías.',
  FORBIDDEN: 'Tu rol no puede cancelar guías.',
  NETWORK: UNCERTAIN_CANCEL,
  SERVER_ERROR: UNCERTAIN_CANCEL,
}

/** Answers after which sending again cannot help: the dialog hides «Cancelar guía». */
const CANCEL_STOP_CODES: ReadonlySet<string> = new Set([
  'SHIPMENT_NOT_CANCELLABLE',
  'SHIPMENT_CANCEL_IN_PROGRESS',
  'IDEMPOTENCY_KEY_CONFLICT',
  'PRODUCTION_PURCHASE_BLOCKED',
  'PROVIDER_NOT_CONNECTED',
  'PROVIDER_AUTH_FAILED',
  'SHIPMENT_NOT_FOUND',
  'INSUFFICIENT_PERMISSIONS',
  'FORBIDDEN',
])

export function cancelErrorStops(code: string): boolean {
  return CANCEL_STOP_CODES.has(code)
}

/** `provider` = the shipment provider (the 409 does not carry it). */
export function cancelErrorMessage(code: string, details: Record<string, unknown> | null, provider: string | null): string {
  const name = providerLabel(provider) ?? 'La paquetería'
  const message = providerMessage(details)
  switch (code) {
    case 'SHIPMENT_NOT_CANCELLABLE':
      switch (details?.reason) {
        case 'IN_TRANSIT':
          return `La paquetería ya tiene el paquete (recolectado o en camino): la guía ya no se puede cancelar.${message ? ` ${name}: ${message}` : ''}`
        case 'PROVIDER_REFUSED':
          return message ? `${name} rechazó la cancelación: ${message}` : `${name} rechazó la cancelación.`
        case 'CANCELLATIONS_DISABLED':
          return `La cuenta de ${name} no tiene habilitadas las cancelaciones. Actívalas en su panel o pide ayuda a la paquetería.`
        case 'CANCEL_WINDOW_EXPIRED': {
          // EP audit: `cancellableUntil` = the last Mexico City calendar day it could be cancelled.
          const until = dateText(details?.cancellableUntil)
          return until
            ? `Ya pasó el plazo para cancelar esta guía (hasta ${until}).`
            : `Ya pasó el plazo para cancelar esta guía: ${name} solo permite cancelar dentro de los 3 días siguientes a la guía.`
        }
        case 'NOT_PURCHASED':
          return 'Esta guía no está comprada (compra en curso, incierta o fallida): no hay nada que cancelar. Actualizamos el pedido.'
        case 'ALREADY_CANCELLED':
          return 'Esta guía ya estaba cancelada. Actualizamos el pedido.'
        default:
          return 'La guía no se puede cancelar en su estado actual. Actualizamos el pedido.'
      }
    case 'PROVIDER_ERROR':
      return `${providerText(details, name)} respondió con un error. No se canceló la guía: puedes intentarlo de nuevo con «Cancelar guía».`
    case 'PROVIDER_NOT_CONNECTED':
      return `${providerText(details, name)} no está conectado. Revisa Envíos → Proveedores.`
    case 'PROVIDER_AUTH_FAILED':
      return `${providerText(details, name)} rechazó las credenciales del servidor. Avisa al administrador.`
    default:
      return CANCEL_MESSAGES[code] ?? 'No se pudo cancelar la guía. Intenta de nuevo.'
  }
}

// ─── «Pedir recolección» (handoff 39 §2, §9) ───────────────────────────────────────────

const UNCERTAIN_PICKUP = 'No supimos si la solicitud llegó a la paquetería. Revisa tu conexión y usa «Reintentar»: no se pedirá dos veces.'

const PICKUP_MESSAGES: Record<string, string> = {
  IDEMPOTENCY_KEY_IN_FLIGHT: 'Todavía estamos procesando la solicitud. Espera un momento y usa «Reintentar».',
  IDEMPOTENCY_KEY_CONFLICT: 'Esa solicitud ya se envió con otros datos. Actualizamos el pedido.',
  IDEMPOTENCY_KEY_REQUIRED: 'No pudimos enviar la solicitud. Intenta de nuevo.',
  PRODUCTION_PURCHASE_BLOCKED: 'Este ambiente no puede pedir recolecciones reales.',
  SHIPMENT_NOT_FOUND: 'No encontramos esta guía. Actualizamos el pedido.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede pedir recolecciones.',
  FORBIDDEN: 'Tu rol no puede pedir recolecciones.',
  NETWORK: UNCERTAIN_PICKUP,
  SERVER_ERROR: UNCERTAIN_PICKUP,
}

const PICKUP_STOP_CODES: ReadonlySet<string> = new Set([
  'PICKUP_NOT_AVAILABLE',
  'PICKUP_ALREADY_REQUESTED',
  'SHIPMENT_NOT_ACTIVE',
  'IDEMPOTENCY_KEY_CONFLICT',
  'PRODUCTION_PURCHASE_BLOCKED',
  'PROVIDER_NOT_CONNECTED',
  'PROVIDER_AUTH_FAILED',
  'SHIPMENT_NOT_FOUND',
  'INSUFFICIENT_PERMISSIONS',
  'FORBIDDEN',
])

export function pickupErrorStops(code: string): boolean {
  return PICKUP_STOP_CODES.has(code)
}

function dateText(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? calendarDateText(value) : null
}

export function pickupErrorMessage(code: string, details: Record<string, unknown> | null, provider: string | null): string {
  const name = providerLabel(provider) ?? 'La paquetería'
  const message = providerMessage(details)
  const suffix = message ? ` ${name}: ${message}` : ''
  switch (code) {
    case 'PICKUP_NOT_AVAILABLE': {
      const service = [details?.carrier, details?.service].filter((part): part is string => typeof part === 'string' && !!part).join(' ') || 'Este servicio'
      return `${service} no ofrece recolección desde el punto de venta. Lleva el paquete a una sucursal de la paquetería.${suffix}`
    }
    case 'PICKUP_DATE_OUT_OF_RANGE': {
      const from = dateText(details?.earliestDate)
      const to = dateText(details?.latestDate)
      const range = from && to ? ` Elige una fecha del ${from} al ${to}.` : from ? ` Elige una fecha desde el ${from}.` : ''
      return `La paquetería no recoge en esa fecha u horario.${range}${suffix}`
    }
    case 'PICKUP_ALREADY_REQUESTED': {
      const date = dateText(details?.pickupDate)
      return `Esta guía ya tiene una recolección pedida${date ? ` para el ${date}` : ''}. Actualizamos el pedido.${suffix}`
    }
    case 'SHIPMENT_NOT_ACTIVE':
      return details?.status === 'CANCEL_REQUESTED'
        ? 'La guía tiene una cancelación en curso: no se puede pedir recolección.'
        : 'La guía ya no está activa para pedir recolección. Actualizamos el pedido.'
    // The provider text (providerVerbatim) is shown under this summary.
    case 'PROVIDER_VALIDATION':
      return `${providerText(details, name)} rechazó la solicitud.`
    case 'PROVIDER_ERROR':
      return `${providerText(details, name)} respondió con un error. No se pidió la recolección: puedes intentarlo de nuevo con «Pedir recolección».`
    case 'PROVIDER_NOT_CONNECTED':
      return `${providerText(details, name)} no está conectado. Revisa Envíos → Proveedores.`
    case 'PROVIDER_AUTH_FAILED':
      return `${providerText(details, name)} rechazó las credenciales del servidor. Avisa al administrador.`
    default:
      return PICKUP_MESSAGES[code] ?? 'No se pudo pedir la recolección. Intenta de nuevo.'
  }
}

// ─── «Actualizar rastreo» (handoff 38 §2) ───────────────────────────────────────

/** Not bought yet: nothing to ask the carrier. Any other status in the 409 is final or cancelling. */
const NOT_BOUGHT: ReadonlySet<string> = new Set(['PURCHASING', 'PURCHASE_UNKNOWN', 'FAILED'])

const TRACKING_MESSAGES: Record<string, string> = {
  SHIPMENT_NOT_FOUND: 'No encontramos esta guía. Actualizamos el pedido.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede consultar el rastreo.',
  FORBIDDEN: 'Tu rol no puede consultar el rastreo.',
  NETWORK: 'No se pudo actualizar el rastreo. Revisa tu conexión e intenta de nuevo.',
}

export function trackingRefreshErrorMessage(code: string, details: Record<string, unknown> | null): string {
  switch (code) {
    case 'SHIPMENT_NOT_TRACKABLE': {
      const status = typeof details?.status === 'string' ? details.status : null
      if (!status) return 'Esta guía no se puede rastrear ahora. Actualizamos el pedido.'
      if (status === 'CANCEL_REQUESTED') return 'Esta guía tiene una cancelación en curso: no se consulta el rastreo. Actualizamos el pedido.'
      return NOT_BOUGHT.has(status)
        ? 'Esta guía todavía no está comprada: no hay rastreo que consultar. Actualizamos el pedido.'
        : 'Esta guía ya terminó su recorrido: no hay más rastreo que consultar. Actualizamos el pedido.'
    }
    case 'TRACKING_UNAVAILABLE': {
      const provider = providerText(details, 'la paquetería')
      return details?.reason === 'PRODUCTION_BLOCKED_IN_NON_PRODUCTION'
        ? `El rastreo de ${provider} no está disponible en este ambiente de pruebas: apunta a la cuenta real de la paquetería.`
        : `El rastreo de ${provider} no está disponible por ahora. Intenta más tarde.`
    }
    case 'PROVIDER_ERROR':
      return `${providerText(details, 'La paquetería')} no respondió. Intenta de nuevo en un minuto.`
    case 'PROVIDER_NOT_CONNECTED':
      return `${providerText(details, 'La paquetería')} no está conectado. Revisa Envíos → Proveedores.`
    default:
      return TRACKING_MESSAGES[code] ?? 'No se pudo actualizar el rastreo. Intenta de nuevo.'
  }
}
