import { isAxiosError } from 'axios'
import { ZodError } from 'zod'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { DEDUCTION_INVALID_MESSAGE } from '@/core/shared/refunds/deductions'

/**
 * Refund errors of handoff 74 §11 (plus Log L2) mapped to es-MX copy, for the detail, the CLABE
 * reveal and the deductions and destination PATCHes. Switches on `error`, never on `message`; a
 * server string is never shown. Detail values (`currentVersion`, `grossCents`, `settledCents`,
 * `remainingCents`, `availableCents`) are read under `details` first (L3: always there), then
 * `current`, and the top level of the body only as a fallback.
 */
export type RefundErrorCode =
  | 'REFUND_NOT_FOUND'
  | 'BANK_DETAILS_NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'REFUND_ALREADY_SETTLED'
  | 'CLABE_INVALID'
  | 'DEDUCTIONS_EXCEED_GROSS'
  | 'REFUND_NET_BELOW_SETTLED'
  | 'SETTLEMENT_EXCEEDS_REFUND'
  | 'STORE_CREDIT_INSUFFICIENT'
  | 'STORE_CREDIT_CUSTOMER_REQUIRED'
  | 'STORE_CREDIT_NOT_AVAILABLE'
  | 'REFUND_DEDUCTION_FORBIDDEN'
  | 'REFUND_DEDUCTION_REASON_REQUIRED'
  | 'REFUND_DEDUCTION_INVALID'
  | 'INSUFFICIENT_PERMISSIONS'
  | 'VALIDATION'
  | 'RESPONSE_INVALID'
  | 'NETWORK'
  | 'SERVER'
  | 'UNEXPECTED'

export interface RefundErrorInfo {
  code: RefundErrorCode
  message: string
  /** The refund changed or is gone: refetch it (and the list). */
  refetch: boolean
  /** 400 validation: a short message per property of the body (`holderName`, `clabe`, `reason`…). */
  fieldErrors: Record<string, string>
  currentVersion: number | null
  remainingCents: number | null
}

const REFETCH: ReadonlySet<RefundErrorCode> = new Set([
  'VERSION_CONFLICT',
  'REFUND_ALREADY_SETTLED',
  'REFUND_NOT_FOUND',
  'REFUND_NET_BELOW_SETTLED',
  'SETTLEMENT_EXCEEDS_REFUND',
  'RESPONSE_INVALID',
])

const money = (cents: unknown) => (typeof cents === 'number' ? formatCentsMXN(cents) : null)

const MESSAGES: Record<string, (body: Record<string, unknown>) => string> = {
  REFUND_NOT_FOUND: () => 'No encontramos este reembolso en esta sucursal.',
  BANK_DETAILS_NOT_FOUND: () => 'Este reembolso no tiene una cuenta bancaria registrada.',
  VERSION_CONFLICT: () =>
    'Otra persona cambió este reembolso. Actualizamos los datos; revisa y vuelve a intentar.',
  REFUND_ALREADY_SETTLED: () => 'Este reembolso ya se pagó completo; ya no se puede cambiar.',
  CLABE_INVALID: () => 'La CLABE no es válida; revisa los 18 dígitos.',
  DEDUCTIONS_EXCEED_GROSS: (body) => {
    const gross = money(body.grossCents)
    return gross
      ? `Las deducciones no pueden sumar más que lo pagado (${gross}).`
      : 'Las deducciones no pueden sumar más que lo pagado.'
  },
  REFUND_NET_BELOW_SETTLED: (body) => {
    const settled = money(body.settledCents)
    return settled
      ? `Ya se devolvieron ${settled}; las deducciones no pueden dejar menos que eso.`
      : 'Las deducciones no pueden dejar menos de lo que ya se devolvió.'
  },
  SETTLEMENT_EXCEEDS_REFUND: (body) => {
    const remaining = money(body.remainingCents)
    return remaining
      ? `El monto es mayor que lo pendiente (${remaining}). Revisa el monto.`
      : 'El monto es mayor que lo pendiente. Actualizamos el saldo; revisa el monto.'
  },
  STORE_CREDIT_INSUFFICIENT: (body) => {
    const available = money(body.availableCents)
    return available
      ? `El saldo a favor disponible es ${available}.`
      : 'El saldo a favor no alcanza.'
  },
  STORE_CREDIT_CUSTOMER_REQUIRED: () => 'Para abonar a saldo a favor, la venta necesita un cliente.',
  STORE_CREDIT_NOT_AVAILABLE: () =>
    'El saldo a favor todavía no está disponible. Elige transferencia a la cuenta del cliente.',
  REFUND_DEDUCTION_FORBIDDEN: () => 'No tienes permiso para cambiar las deducciones.',
  REFUND_DEDUCTION_REASON_REQUIRED: () => 'Escribe el motivo de cada deducción que cambies o agregues.',
  // Doc 74 «Diferencias (T2)» #3: MANUAL without an amount ≥ 1 or an invalid percent.
  REFUND_DEDUCTION_INVALID: () => DEDUCTION_INVALID_MESSAGE,
  INSUFFICIENT_PERMISSIONS: () => 'No tienes permiso para hacer este cambio.',
}

const VALIDATION_MESSAGE = 'Revisa los datos marcados e intenta de nuevo.'
const NETWORK_MESSAGE = 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.'
const SERVER_MESSAGE = 'El servidor no pudo completar la operación. Intenta de nuevo en unos minutos.'
const UNEXPECTED_MESSAGE = 'No pudimos guardar el cambio. Recarga la página e intenta de nuevo.'
const RESPONSE_MESSAGE = 'Guardamos el cambio, pero no pudimos leer la respuesta. Actualizamos los datos.'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** The body with its detail values flattened; `details` wins (L3), then `current`, then the top level. */
function flatBody(error: unknown): Record<string, unknown> {
  const body = asRecord(asRecord(asRecord(error)?.response)?.data) ?? {}
  return { ...body, ...asRecord(body.current), ...asRecord(body.details) }
}

function info(
  code: RefundErrorCode,
  message: string,
  body: Record<string, unknown> = {},
  fieldErrors: Record<string, string> = {},
): RefundErrorInfo {
  return {
    code,
    message,
    refetch: REFETCH.has(code),
    fieldErrors,
    currentVersion: typeof body.currentVersion === 'number' ? body.currentVersion : null,
    remainingCents: typeof body.remainingCents === 'number' ? body.remainingCents : null,
  }
}

export function mapRefundError(error: unknown): RefundErrorInfo {
  if (error instanceof ZodError) return info('RESPONSE_INVALID', RESPONSE_MESSAGE)
  if (!isAxiosError(error) && !asRecord(asRecord(error)?.response)) return info('NETWORK', NETWORK_MESSAGE)

  const envelope = readApiErrorEnvelope(error)
  const body = flatBody(error)
  const code = envelope.code

  if (code && MESSAGES[code]) return info(code as RefundErrorCode, MESSAGES[code]!(body), body)
  if (envelope.status === 403) {
    return info('INSUFFICIENT_PERMISSIONS', MESSAGES.INSUFFICIENT_PERMISSIONS!(body), body)
  }
  if (envelope.status === 400) {
    const fields = Object.keys(envelope.fieldErrors)
    if (fields.length > 0) {
      const fieldErrors = Object.fromEntries(fields.map((field) => [field, 'Revisa este dato.']))
      return info('VALIDATION', VALIDATION_MESSAGE, body, fieldErrors)
    }
    return info('UNEXPECTED', UNEXPECTED_MESSAGE, body)
  }
  if (envelope.status === 404) return info('REFUND_NOT_FOUND', MESSAGES.REFUND_NOT_FOUND!(body), body)
  // A 5xx is the server's fault; «No pudimos conectar» stays for answers that never came (F6).
  if (typeof envelope.status === 'number' && envelope.status >= 500) return info('SERVER', SERVER_MESSAGE, body)
  if (typeof envelope.status === 'number') return info('UNEXPECTED', UNEXPECTED_MESSAGE, body)
  return info('NETWORK', NETWORK_MESSAGE, body)
}

/**
 * The phase fallback of §12: before backend T3, `GET /sales/refunds` (and `/:id`) do not exist,
 * so Nest answers a route 404, or `GET /sales/:id` catches `refunds` as an id (404 of the sale, or
 * a 400 of its id pipe). A refund-domain answer, another status, a network failure or a bad
 * payload is not that.
 */
export function isRefundsEndpointMissing(error: unknown): boolean {
  if (error instanceof ZodError) return false
  const envelope = readApiErrorEnvelope(error)
  if (envelope.status === 404) return envelope.code !== 'REFUND_NOT_FOUND'
  if (envelope.status === 400) return envelope.code === null && Object.keys(envelope.fieldErrors).length === 0
  return false
}
