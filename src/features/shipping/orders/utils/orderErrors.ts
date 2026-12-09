/**
 * Spanish copy for the «Entregar pedido» errors (handoff 36 §2, §8). Body:
 * `{ statusCode, error, code, message, details? }` (`error` = `code`). Raw codes never reach the
 * screen. `NETWORK` covers no response and 5xx: an uncertain result whose key is kept for a retry.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'

export interface OrderApiError {
  status: number | null
  code: string
  details: Record<string, unknown> | null
}

const DOMAIN_CODE = /^[A-Z][A-Z0-9_]*$/

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function codeOf(value: unknown): string | null {
  return typeof value === 'string' && DOMAIN_CODE.test(value) ? value : null
}

export function readOrderApiError(error: unknown): OrderApiError {
  const response = asRecord(asRecord(error)?.response)
  const status = typeof response?.status === 'number' ? response.status : null
  if (!response || status === null || status >= 500) return { status, code: 'NETWORK', details: null }
  const data = asRecord(response.data)
  const message = data?.message
  const code =
    codeOf(data?.code) ??
    codeOf(data?.error) ??
    (message === 'IDEMPOTENCY_KEY_REQUIRED' || (Array.isArray(message) && message.includes('IDEMPOTENCY_KEY_REQUIRED'))
      ? 'IDEMPOTENCY_KEY_REQUIRED'
      : null) ??
    (status === 403 ? 'FORBIDDEN' : 'UNKNOWN')
  return { status, code, details: asRecord(data?.details) }
}

/** Uncertain results: the same attempt (same key, same body) may be retried. */
const KEEPS_ATTEMPT: ReadonlySet<string> = new Set(['NETWORK', 'IDEMPOTENCY_KEY_IN_FLIGHT'])

export function handoverKeepsAttempt(code: string): boolean {
  return KEEPS_ATTEMPT.has(code)
}

/** Results after which the dialog no longer describes the order: it closes and the data reloads. */
const CLOSES: ReadonlySet<string> = new Set([
  'HANDOVER_NOT_ALLOWED',
  'SALE_NOT_FOUND',
  'FORBIDDEN',
  'INSUFFICIENT_PERMISSIONS',
  'NO_OUTSTANDING_DEBT',
  'SALE_NOT_CONFIRMABLE_FOR_PAYMENT',
])

export function handoverCloses(code: string): boolean {
  return CLOSES.has(code)
}

/** Results that change what the screen shows (balance, state): reload the sale and the lists. */
const RELOADS: ReadonlySet<string> = new Set([
  'ORDER_BALANCE_DUE',
  // Handoff 70 §8.4: the shortage may have changed under the user (another sale, a re-reservation).
  'SALE_STOCK_SHORTAGE',
  'HANDOVER_NOT_ALLOWED',
  'SALE_NOT_FOUND',
  'PAYMENT_EXCEEDS_DEBT',
  'NO_OUTSTANDING_DEBT',
  'SALE_NOT_CONFIRMABLE_FOR_PAYMENT',
])

export function handoverReloads(code: string): boolean {
  return RELOADS.has(code)
}

const MESSAGES: Record<string, string> = {
  HANDOVER_NOT_ALLOWED:
    'Este pedido ya no se puede entregar: ya se entregó, se canceló o no es para recoger en tienda. Actualizamos la información.',
  SALE_NOT_FOUND: 'No encontramos este pedido. Actualizamos la lista.',
  PAYMENT_EXCEEDS_DEBT: 'El monto supera el saldo actual. Revisa el saldo y vuelve a intentar.',
  NO_OUTSTANDING_DEBT: 'El pedido ya no tiene saldo pendiente. Actualizamos la información.',
  SALE_NOT_CONFIRMABLE_FOR_PAYMENT: 'Este pedido ya no acepta pagos. Actualizamos la información.',
  PAYMENT_METHOD_NOT_SUPPORTED: 'Ese método de pago no se puede usar aquí. Elige otro.',
  PAYMENT_AMOUNT_INVALID: 'El monto del pago no es válido. Revisa el saldo y vuelve a intentar.',
  CASH_SESSION_NOT_FOUND: 'No encontramos tu caja abierta. Revisa tu caja y vuelve a intentar.',
  CASH_SESSION_NOT_WRITABLE: 'Tu caja ya no acepta movimientos. Abre una caja para cobrar en efectivo.',
  IDEMPOTENCY_KEY_REQUIRED: 'No pudimos enviar la solicitud. Intenta de nuevo.',
  IDEMPOTENCY_KEY_CONFLICT: 'Esa solicitud ya se usó con otros datos. Vuelve a intentarlo.',
  IDEMPOTENCY_KEY_IN_FLIGHT: 'Todavía estamos procesando la entrega. Espera un momento e intenta de nuevo.',
  FORBIDDEN: 'Tu rol no puede entregar pedidos.',
  INSUFFICIENT_PERMISSIONS: 'Tu rol no puede entregar pedidos.',
  NETWORK: 'No supimos si se entregó. Revisa tu conexión e intenta de nuevo: no se cobrará dos veces.',
}

export function handoverErrorMessage(code: string, details: Record<string, unknown> | null = null): string {
  if (code === 'ORDER_BALANCE_DUE') {
    const open = typeof details?.openDebtCents === 'number' ? details.openDebtCents : null
    return open === null
      ? 'Aún hay saldo por cobrar. Cóbralo para entregar el pedido.'
      : `Aún falta cobrar ${formatCentsMXN(open)} para entregar el pedido.`
  }
  return MESSAGES[code] ?? 'No se pudo entregar el pedido. Intenta de nuevo.'
}
