/**
 * ODD move-user-customer T4 (doc 80 §4.4): a customer archived BY A MOVE cannot be assigned to a sale,
 * a quotation or a draft; the server answers 409 CUSTOMER_MOVED (code in `error` or `code`, with
 * `movedTo { tenantId, name }` when it says where). One reader and one sentence for every call site.
 */

export interface CustomerMovedInfo {
  branchName: string | null
}

/** The CUSTOMER_MOVED answer of a rejected request, or null for any other failure. */
export function readCustomerMoved(error: unknown): CustomerMovedInfo | null {
  const data = (error as { response?: { data?: unknown } } | null | undefined)?.response?.data
  if (!data || typeof data !== 'object') return null
  const body = data as { error?: unknown; code?: unknown; movedTo?: unknown }
  if (body.error !== 'CUSTOMER_MOVED' && body.code !== 'CUSTOMER_MOVED') return null
  const movedTo = body.movedTo && typeof body.movedTo === 'object' ? (body.movedTo as Record<string, unknown>) : {}
  const name = movedTo.name ?? movedTo.tenantName
  return { branchName: typeof name === 'string' && name.trim() ? name.trim() : null }
}

/** «Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.» */
export function customerMovedMessage(info: CustomerMovedInfo): string {
  return `Este cliente se movió a ${info.branchName ?? 'otra sucursal'}: ya no se le puede vender aquí. Trabaja con su ficha de allá.`
}
