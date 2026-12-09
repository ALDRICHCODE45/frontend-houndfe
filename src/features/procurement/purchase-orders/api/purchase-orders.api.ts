import { http } from '@/core/shared/api/http'
import type {
  CloseOrderInput, ConfirmOrderInput, CurrentCostResponse, OrderEmailReceipt, OrderInput, OrderLine, PurchaseOrder, PurchaseOrderListInput, PurchaseOrderPage, SaveDraftInput,
} from '../interfaces/purchase-order.types'
import type { CatalogCost } from './purchase-order-products.api'

const base = '/procurement/purchase-orders'
const path = (id: string) => base + '/' + encodeURIComponent(id)

// The backend rejects unknown fields, so every body is rebuilt from the
// contract's own keys; injected view state never reaches the wire.
function closedLine(line: OrderLine): OrderLine {
  const cost = line.informedUnitCost
  return {
    lineId: line.lineId, productId: line.productId, variantId: line.variantId, orderedQuantity: line.orderedQuantity,
    informedUnitCost: cost && { amount: cost.amount, currency: cost.currency, unit: cost.unit, taxBasis: cost.taxBasis },
  }
}
function closedOrderInput(input: OrderInput): OrderInput {
  return {
    supplierId: input.supplierId, note: input.note, location: { detail: input.location.detail },
    lines: input.lines.map(closedLine),
  }
}

// Commands receive the immutable attempt's key and signal from their owner.
export const purchaseOrdersApi = {
  async list(input: PurchaseOrderListInput, signal?: AbortSignal): Promise<PurchaseOrderPage> {
    const { supplierId, search, cursor, limit, status } = input
    const response = await http.get<PurchaseOrderPage>(base, { params: { supplierId, search, cursor, limit, status }, signal })
    return response.data
  },
  async get(id: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.get<PurchaseOrder>(path(id), { signal })
    return response.data
  },
  async create(input: OrderInput, key: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.post<PurchaseOrder>(base, closedOrderInput(input), {
      headers: { 'Idempotency-Key': key }, signal,
    })
    return response.data
  },
  async saveDraft(id: string, input: SaveDraftInput, key: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.put<PurchaseOrder>(path(id) + '/draft',
      { expectedVersion: input.expectedVersion, order: closedOrderInput(input.order) },
      { headers: { 'Idempotency-Key': key }, signal })
    return response.data
  },
  async delete(id: string, input: { expectedVersion: number }, key: string, signal?: AbortSignal): Promise<void> {
    await http.delete(path(id), {
      data: { expectedVersion: input.expectedVersion }, headers: { 'Idempotency-Key': key }, signal,
    })
  },
  async confirm(id: string, input: ConfirmOrderInput, key: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.post<PurchaseOrder>(path(id) + '/confirm', {
      expectedVersion: input.expectedVersion, expectedSupplierVersion: input.expectedSupplierVersion,
      expectedReferenceToken: input.expectedReferenceToken,
    }, { headers: { 'Idempotency-Key': key }, signal })
    return response.data
  },
  // D29 / COMPRAS-07: CONFIRMED orders only. The PDF needs the session, so it is read as a blob, never linked.
  async pdf(id: string, signal?: AbortSignal): Promise<{ blob: Blob; contentDisposition: string | null }> {
    const response = await http.get<Blob>(path(id) + '/pdf', { responseType: 'blob', signal })
    const header = (response.headers as Record<string, unknown> | undefined)?.['content-disposition']
    return { blob: response.data, contentDisposition: typeof header === 'string' ? header : null }
  },
  // No idempotency key: every call sends one email, so the caller asks first and disables while sending.
  async sendEmail(id: string, signal?: AbortSignal): Promise<OrderEmailReceipt> {
    const response = await http.post<OrderEmailReceipt>(path(id) + '/send-email', {}, { signal })
    return response.data
  },
  // D30 / COMPRAS-22: the catalog's current unit cost as a line would carry it; null when the catalog has none.
  async currentCost(productId: string, variantId: string | null, signal?: AbortSignal): Promise<CatalogCost | null> {
    const params: Record<string, string> = { productId }
    if (variantId) params.variantId = variantId
    const response = await http.get<CurrentCostResponse>(base + '/current-cost', { params, signal })
    const cost = response.data.currentUnitCost
    return cost ? { amount: cost.amount, taxBasis: cost.taxBasis } : null
  },
  // Handoff 69 §2: close with shortfall.
  async close(id: string, input: CloseOrderInput, key: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.post<PurchaseOrder>(path(id) + '/close',
      { expectedVersion: input.expectedVersion, reason: input.reason, ...(input.lineIds?.length ? { lineIds: [...input.lineIds] } : {}) },
      { headers: { 'Idempotency-Key': key }, signal })
    return response.data
  },
  async cancel(id: string, input: { expectedVersion: number }, key: string, signal?: AbortSignal): Promise<PurchaseOrder> {
    const response = await http.post<PurchaseOrder>(path(id) + '/cancel',
      { expectedVersion: input.expectedVersion }, { headers: { 'Idempotency-Key': key }, signal })
    return response.data
  },
}
