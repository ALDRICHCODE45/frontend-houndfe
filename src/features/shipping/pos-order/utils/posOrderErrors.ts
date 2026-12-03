/**
 * Spanish copy for the «Pasar a pedido» errors (handoff 35 §7, contract §10.5).
 * Body: `{ statusCode, error, code, message, details? }` (`error` = `code`); the
 * permission guard sends only `error: "INSUFFICIENT_PERMISSIONS"`. Raw codes
 * never reach the screen.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import type { PackagingMissingItem, UnavailableProvider } from '../interfaces/pos-order.types'

export interface OrderApiError {
  status: number | null
  /** `code`, else `error` when it is a SCREAMING_SNAKE code; `null` otherwise. */
  code: string | null
  details: Record<string, unknown> | null
  /** The request was cancelled by a newer one (never shown). */
  aborted: boolean
}

/** Where the error came from: the same 403 guard reads differently on the charge route. */
export type OrderErrorContext = 'fulfillment' | 'quote' | 'selection' | 'charge'

const DOMAIN_CODE = /^[A-Z][A-Z0-9_]*$/

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function codeOf(value: unknown): string | null {
  return typeof value === 'string' && DOMAIN_CODE.test(value) ? value : null
}

export function readOrderError(err: unknown): OrderApiError {
  const record = asRecord(err)
  const aborted = record?.name === 'CanceledError' || record?.code === 'ERR_CANCELED' || record?.name === 'AbortError'
  const response = asRecord(record?.response)
  const data = asRecord(response?.data)
  const status = typeof response?.status === 'number' ? response.status : typeof data?.statusCode === 'number' ? data.statusCode : null
  return {
    status,
    code: codeOf(data?.code) ?? codeOf(data?.error),
    details: asRecord(data?.details),
    aborted,
  }
}

const ADDRESS_FIELDS: Record<string, string> = {
  zipCode: 'código postal',
  state: 'estado',
  municipality: 'municipio',
  neighborhood: 'colonia',
  street: 'calle',
}

const PACKAGING_FIELDS: Record<string, string> = {
  weight: 'peso',
  length: 'largo',
  width: 'ancho',
  height: 'alto',
}

const ZONE_LABELS: Record<string, string> = {
  CARRIER_ONLY: 'solo paquetería',
  DENIED: 'sin entrega propia',
  PENDING: 'sin zona configurada',
}

export function packagingFieldsText(missing: readonly string[]): string {
  return missing.map((field) => PACKAGING_FIELDS[field] ?? field).join(', ')
}

export function packagingMissingItems(error: OrderApiError | null): PackagingMissingItem[] {
  const items = error?.details?.items
  return Array.isArray(items) ? (items as PackagingMissingItem[]) : []
}

export function unavailableFromError(error: OrderApiError | null): UnavailableProvider[] {
  const list = error?.details?.unavailableProviders
  return Array.isArray(list) ? (list as UnavailableProvider[]) : []
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

const GENERIC = 'No pudimos completar la operación. Intenta de nuevo.'

/** Handoff 41 §4.1: `400 SHIPPING_CHARGE_PRESET_INVALID { field, rule }`. */
const PRESET_ERRORS: Record<string, string> = {
  'body:EXCLUSIVE': 'Usa un atajo o un monto a cobrar, no los dos.',
  'body:REQUIRED': 'Elige un atajo o escribe el monto a cobrar.',
  'preset:REQUIRED': 'Ese atajo no existe. Elige otro.',
  'preset:OUT_OF_RANGE': 'Ese atajo no existe. Elige otro.',
  'value:REQUIRED': 'Escribe el valor del atajo.',
  'value:NEGATIVE': 'El valor no puede ser negativo.',
  'value:OUT_OF_RANGE': `El valor está fuera de rango: el porcentaje va de 1 a 100 y el monto de apoyo, de ${formatCentsMXN(0)} a ${formatCentsMXN(100_000_000)}.`,
  'value:NOT_ALLOWED': '«Envío gratis» y «Volver al predeterminado» no llevan valor.',
}

function presetErrorText(field: unknown, rule: unknown): string {
  return PRESET_ERRORS[`${String(field)}:${String(rule)}`] ?? 'Revisa el ajuste: el atajo o su valor no son válidos.'
}

export function orderErrorMessage(error: OrderApiError, context: OrderErrorContext = 'fulfillment'): string {
  const details = error.details ?? {}
  switch (error.code) {
    case 'INSUFFICIENT_PERMISSIONS':
      return context === 'charge' ? 'Necesitas el permiso de ajustar cobro de envío.' : 'No tienes permiso para editar ventas.'
    case 'SALE_UPDATE_FORBIDDEN':
      return 'Esta venta es de otro cajero: solo quien la abrió o un gerente puede cambiar su entrega.'
    case 'FORBIDDEN':
      return context === 'charge' ? 'Necesitas el permiso de ajustar cobro de envío.' : 'Solo un gerente puede cambiar el paquete.'
    case 'SALE_NOT_FOUND':
      return 'Esta venta ya no existe. Recarga las ventas.'
    case 'SALE_NOT_DRAFT':
      return context === 'charge'
        ? 'Esta venta ya se cobró: el cobro de envío solo se ajusta en un borrador.'
        : 'Esta venta ya no es un borrador: no se puede cambiar su entrega.'
    case 'SHIPPING_CHARGE_PRESET_INVALID':
      return presetErrorText(details.field, details.rule)
    case 'CUSTOMER_REQUIRED_FOR_ORDER':
      return 'Asigna un cliente para pasar la venta a pedido.'
    case 'SHIPPING_ADDRESS_REQUIRED':
      return 'El cliente no tiene dirección. Agrégale una (Cambiar cliente → dirección) o elige recoger en tienda.'
    case 'CUSTOMER_ADDRESS_NOT_FOUND':
      return 'Esa dirección ya no existe en el cliente. Elige otra.'
    case 'DELIVERY_METHOD_NOT_ALLOWED': {
      const zone = typeof details.zoneStatus === 'string' ? ZONE_LABELS[details.zoneStatus] ?? 'sin reparto propio' : 'sin reparto propio'
      return `La dirección está en una zona sin reparto propio (${zone}). Elige paquetería o recoger en tienda.`
    }
    case 'FULFILLMENT_REQUIRED':
      return 'Elige paquetería o reparto propio para cotizar el envío.'
    case 'ADJUSTMENT_REASON_REQUIRED':
      return 'El motivo lleva de 3 a 200 caracteres.'
    case 'SALE_HAS_NO_ITEMS':
      return 'Agrega productos a la venta para cotizar el envío.'
    case 'SHIPPING_ADDRESS_INCOMPLETE': {
      const missing = stringList(details.missing).map((field) => ADDRESS_FIELDS[field] ?? field)
      return missing.length ? `A la dirección le falta: ${missing.join(', ')}.` : 'La dirección está incompleta.'
    }
    case 'PACKAGING_DATA_MISSING': {
      const items = packagingMissingItems(error)
      if (!items.length) return 'Faltan datos de empaque en algunos productos.'
      return `Faltan datos de empaque: ${items.map((item) => `«${item.name}» (${packagingFieldsText(item.missing)})`).join('; ')}.`
    }
    case 'NO_SHIPPING_BOX_FITS':
      return 'Ninguna caja configurada alcanza para estos productos. Un gerente puede capturar el paquete a mano.'
    case 'SHIPPING_ORIGIN_NOT_CONFIGURED':
      return 'Falta configurar el origen de envíos (Envíos → Origen).'
    case 'SHIPPING_QUOTE_UNAVAILABLE':
      return 'Ningún proveedor respondió.'
    case 'SHIPPING_QUOTE_NOT_FOUND':
    case 'SHIPPING_QUOTE_EXPIRED':
    case 'SHIPPING_QUOTE_STALE':
      return 'La cotización cambió. Volvimos a cotizar.'
    case 'SHIPPING_OPTION_NOT_FOUND':
      return 'Esa tarifa ya no está en la cotización. Elige otra.'
    case 'DECLARED_VALUE_REQUIRED':
      return 'Escribe el valor declarado para poder asegurar el envío.'
    case 'INSURANCE_NOT_AVAILABLE':
      return `${typeof details.provider === 'string' ? providerName(details.provider) : 'El proveedor'} no permite asegurar esta tarifa desde el punto de venta.`
    case 'SHIPPING_CHARGE_INVALID':
      return `El cobro debe ser de ${formatCentsMXN(0)} o más.`
    case 'SHIPPING_SELECTION_REQUIRED':
      return 'Elige una tarifa antes de ajustar el cobro.'
    default:
      if (error.status === 403) {
        return context === 'charge' ? 'Necesitas el permiso de ajustar cobro de envío.' : 'No tienes permiso para editar ventas.'
      }
      return GENERIC
  }
}

const UNAVAILABLE: Record<string, string> = {
  PROVIDER_NOT_CONNECTED: 'No está conectado. Revisa Envíos → Proveedores.',
  PROVIDER_TIMEOUT: 'No respondió a tiempo.',
  PROVIDER_ERROR: 'Respondió con un error.',
  PRODUCTION_BLOCKED_IN_NON_PRODUCTION: 'Usa la cuenta de producción y este servidor es de pruebas: no se cotiza con ella.',
  NO_RATES: 'No ofreció tarifas para este envío.',
}

/** Bold lead of an unavailable provider row: «Envíos Perros no devolvió tarifas» / «Skydropx no disponible». */
export function unavailableProviderTitle(entry: UnavailableProvider): string {
  const name = providerName(entry.provider)
  return entry.reason === 'NO_RATES' ? `${name} no devolvió tarifas` : `${name} no disponible`
}

const MAX_REJECTIONS = 5

/**
 * NO_RATES rejections as «{service}: {message}» with the provider's message
 * verbatim. Identical messages collapse into one line (their services joined),
 * at most 5 lines; malformed entries are skipped.
 */
export function noRatesRejections(entry: UnavailableProvider): string[] {
  if (entry.reason !== 'NO_RATES') return []
  const list = asRecord(entry.details)?.rejections
  if (!Array.isArray(list)) return []
  const byMessage = new Map<string, string[]>()
  for (const item of list) {
    const record = asRecord(item)
    const message = typeof record?.message === 'string' ? record.message.trim() : ''
    if (!message) continue
    const service = typeof record?.service === 'string' ? record.service.trim() : ''
    const services = byMessage.get(message) ?? []
    if (service && !services.includes(service)) services.push(service)
    byMessage.set(message, services)
  }
  return Array.from(byMessage, ([message, services]) => (services.length ? `${services.join(', ')}: ${message}` : message)).slice(
    0,
    MAX_REJECTIONS,
  )
}

const PROVIDER_TEXT_MAX = 300

/**
 * EP audit (handoff 35 §3): an unavailable provider may carry `details: { status, message }` with
 * the provider's text verbatim (e.g. an Envíos Perros 422). Shown under the Spanish summary.
 * NO_RATES lists its rejections instead.
 */
export function unavailableProviderMessage(entry: UnavailableProvider): string | null {
  if (entry.reason === 'NO_RATES') return null
  const message = asRecord(entry.details)?.message
  const text = typeof message === 'string' ? message.trim() : ''
  return text ? text.slice(0, PROVIDER_TEXT_MAX) : null
}

export function unavailableProviderText(entry: UnavailableProvider): string {
  if (entry.reason === 'NEIGHBORHOOD_NOT_RECOGNIZED') {
    return entry.neighborhood ? `No reconoce la colonia «${entry.neighborhood}».` : 'No reconoce la colonia de la dirección.'
  }
  return UNAVAILABLE[entry.reason] ?? 'No está disponible por ahora.'
}

/** Codes after which the current quote is no longer usable: quote again. */
export const REQUOTE_CODES = new Set(['SHIPPING_QUOTE_STALE', 'SHIPPING_QUOTE_EXPIRED', 'SHIPPING_QUOTE_NOT_FOUND'])

// ── Order charge (handoff 36 §1, §8) ─────────────────────────────────────────

/** Order charge codes after which the order quotes again and a rate is selected again. */
export const ORDER_CHARGE_REQUOTE_CODES: ReadonlySet<string> = new Set([
  'SHIPPING_SELECTION_REQUIRED',
  'SHIPPING_QUOTE_EXPIRED',
  'SHIPPING_QUOTE_STALE',
])

const STALE_PARTS: Record<string, { one: string; many: string }> = {
  LINES: { one: 'cambiaron los productos', many: 'los productos' },
  DESTINATION: { one: 'cambió la dirección', many: 'la dirección' },
  PACKAGE: { one: 'cambió el paquete', many: 'el paquete' },
}

function staleChangeText(changed: string[]): string | null {
  const known = changed.filter((part) => STALE_PARTS[part])
  if (known.length === 0) return null
  if (known.length === 1) return STALE_PARTS[known[0]!]!.one
  const names = known.map((part) => STALE_PARTS[part]!.many)
  return `cambiaron ${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/**
 * Spanish copy of the errors only an ORDER charge answers (DELIVERY_FLAG_CONFLICT,
 * CUSTOMER_REQUIRED_FOR_ORDER, SHIPPING_SELECTION_REQUIRED, SHIPPING_QUOTE_EXPIRED,
 * SHIPPING_QUOTE_STALE, TOTAL_OUT_OF_RANGE); `null` for every other code, which
 * keeps the counter charge handling (payment, stock, promotions…).
 */
export function orderChargeErrorMessage(error: OrderApiError): string | null {
  switch (error.code) {
    case 'DELIVERY_FLAG_CONFLICT':
      return 'Un pedido no se marca como «Entrega a domicilio»: quita esa opción y cobra de nuevo.'
    case 'CUSTOMER_REQUIRED_FOR_ORDER':
      return 'El pedido necesita un cliente. Asigna uno y cobra de nuevo.'
    case 'SHIPPING_SELECTION_REQUIRED':
      return 'Falta elegir la tarifa de envío. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.'
    case 'SHIPPING_QUOTE_EXPIRED':
      return 'La cotización venció. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.'
    case 'SHIPPING_QUOTE_STALE': {
      const what = staleChangeText(stringList(error.details?.changed))
      return `La cotización ya no coincide con el pedido${what ? ` (${what})` : ''}. Volvimos a cotizar: elige la tarifa de nuevo.`
    }
    case 'TOTAL_OUT_OF_RANGE':
      return 'El total del pedido (productos + envío) pasa del máximo permitido. Revisa las cantidades o el cobro de envío.'
    default:
      return null
  }
}
