/**
 * ODD move-user-customer T4 (doc 80 §4.4 @ backend 7cef17cf): a customer archived BY A MOVE cannot be
 * assigned to a sale, a quotation or a draft, nor charged on a draft that already had it. The server
 * answers `409 { statusCode, error: "CUSTOMER_MOVED", message, movedTo: { tenantId, name, customerId },
 * timestamp }` — the domain code is in `error` (`code` is for eligibility/preview blockers only).
 * One reader and one sentence for every call site.
 */

export interface CustomerMovedInfo {
  branchName: string | null
  tenantId: string | null
  /** The customer's record in the destination («Ver en Norte»). */
  customerId: string | null
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** The CUSTOMER_MOVED answer of a rejected request, or null for any other failure. */
export function readCustomerMoved(error: unknown): CustomerMovedInfo | null {
  const data = (error as { response?: { data?: unknown } } | null | undefined)?.response?.data
  if (!data || typeof data !== 'object') return null
  const body = data as { error?: unknown; movedTo?: unknown }
  if (body.error !== 'CUSTOMER_MOVED') return null
  const movedTo = body.movedTo && typeof body.movedTo === 'object' ? (body.movedTo as Record<string, unknown>) : {}
  return { branchName: text(movedTo.name), tenantId: text(movedTo.tenantId), customerId: text(movedTo.customerId) }
}

/** «Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.» */
export function customerMovedMessage(info: Pick<CustomerMovedInfo, 'branchName'>): string {
  return `Este cliente se movió a ${info.branchName ?? 'otra sucursal'}: ya no se le puede vender aquí. Trabaja con su ficha de allá.`
}
