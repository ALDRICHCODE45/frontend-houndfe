/**
 * Errors of `DELETE /customers/:id` (ODD restock-backorder S10, backend L11).
 *
 * The backend refuses with `409 CUSTOMER_HAS_ACTIVE_BACKORDERS` while the customer has a backorder
 * WAITING or RESERVED; the body is `{ statusCode, error, message, timestamp }`. Switches on status
 * and code, never on the server `message`.
 */
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'

export const CUSTOMER_HAS_ACTIVE_BACKORDERS_CODE = 'CUSTOMER_HAS_ACTIVE_BACKORDERS'

export const CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE =
  'No se puede eliminar: este cliente tiene un pedido por reposición en espera o apartado. Cancélalo primero en Pedidos por reposición.'

/** Handoff 49 §1.1 (D14): refused while the customer owes money; nothing changed. */
export const CUSTOMER_HAS_OPEN_DEBT_CODE = 'CUSTOMER_HAS_OPEN_DEBT'

export function isCustomerHasOpenDebtError(error: unknown): boolean {
  const { status, code } = readApiErrorEnvelope(error)
  return status === 409 && code === CUSTOMER_HAS_OPEN_DEBT_CODE
}

export function isCustomerHasActiveBackordersError(error: unknown): boolean {
  const { status, code } = readApiErrorEnvelope(error)
  return status === 409 && code === CUSTOMER_HAS_ACTIVE_BACKORDERS_CODE
}

/**
 * Doc 74 «Diferencias (T4)» 13 (owner §13-16): `409 CUSTOMER_HAS_STORE_CREDIT` with `balanceCents` in
 * `details` (and the root); nothing was deleted. `null` for any other answer.
 */
export const CUSTOMER_HAS_STORE_CREDIT_CODE = 'CUSTOMER_HAS_STORE_CREDIT'

export function customerStoreCreditBlock(error: unknown): { balanceCents: number | null; message: string } | null {
  const { status, code } = readApiErrorEnvelope(error)
  if (status !== 409 || code !== CUSTOMER_HAS_STORE_CREDIT_CODE) return null
  const body = (error as { response?: { data?: Record<string, unknown> } } | null)?.response?.data ?? {}
  const details = body.details && typeof body.details === 'object' ? (body.details as Record<string, unknown>) : {}
  const raw = details.balanceCents ?? body.balanceCents
  const balanceCents = typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null
  // The suggested text of doc 74 «Diferencias (T4)» 13: archiving is always allowed, or the balance
  // goes to $0 (an adjustment or a payout to a transfer on the customer page).
  const balance = balanceCents === null ? '' : ` de ${formatCentsMXN(balanceCents)}`
  return {
    balanceCents,
    message: `El cliente tiene saldo a favor${balance}; no se puede eliminar. Archívalo o deja su saldo en cero.`,
  }
}
