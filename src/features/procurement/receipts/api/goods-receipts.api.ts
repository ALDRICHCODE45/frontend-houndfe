import { http } from '@/core/shared/api/http'
import type {
  CreateReceiptInput, GoodsReceipt, GoodsReceiptListInput, GoodsReceiptPage, ReceiptLineInput, ReceivingSettings, ReceivingSettingsInput,
  ReverseReceiptInput, UpdatePaymentInput,
} from '../interfaces/goods-receipt.types'

const base = '/procurement/goods-receipts'
const path = (id: string) => base + '/' + encodeURIComponent(id)
const headers = (key: string) => ({ 'Idempotency-Key': key })

// Closed bodies, as for purchase orders: rebuilt from the contract's keys so view state never reaches the wire,
// and optional keys are omitted instead of sent empty.
function closedLine(line: ReceiptLineInput): ReceiptLineInput {
  const body: ReceiptLineInput = {
    orderLineId: line.orderLineId, productId: line.productId, variantId: line.variantId, quantity: line.quantity,
    unitCost: { amount: line.unitCost.amount, taxBasis: line.unitCost.taxBasis },
  }
  if (line.costPolicy) body.costPolicy = line.costPolicy
  if (line.overReceiptNote) body.overReceiptNote = line.overReceiptNote
  if (line.lots) body.lots = line.lots.map(lot => ({
    lotNumber: lot.lotNumber, expirationDate: lot.expirationDate,
    ...(lot.manufactureDate ? { manufactureDate: lot.manufactureDate } : {}), quantity: lot.quantity,
  }))
  return body
}
export function closedReceipt(input: CreateReceiptInput): CreateReceiptInput {
  const body: Partial<CreateReceiptInput> = { orderId: input.orderId, supplierId: input.supplierId }
  if (input.supplierInvoiceNumber) body.supplierInvoiceNumber = input.supplierInvoiceNumber
  if (input.receivedAt) body.receivedAt = input.receivedAt
  if (input.note) body.note = input.note
  if (input.costPolicy) body.costPolicy = input.costPolicy
  body.payment = { status: input.payment.status, ...(input.payment.status === 'OWED' && input.payment.dueDate ? { dueDate: input.payment.dueDate } : {}) }
  body.lines = input.lines.map(closedLine)
  return body as CreateReceiptInput
}

// Commands receive the immutable attempt's key and signal from their owner.
export const goodsReceiptsApi = {
  async list(input: GoodsReceiptListInput, signal?: AbortSignal): Promise<GoodsReceiptPage> {
    const { supplierId, orderId, paymentStatus, status, from, to, page, limit } = input
    const response = await http.get<GoodsReceiptPage>(base, { params: { supplierId, orderId, paymentStatus, status, from, to, page, limit }, signal })
    return response.data
  },
  async get(id: string, signal?: AbortSignal): Promise<GoodsReceipt> {
    const response = await http.get<GoodsReceipt>(path(id), { signal })
    return response.data
  },
  async create(input: CreateReceiptInput, key: string, signal?: AbortSignal): Promise<GoodsReceipt> {
    const response = await http.post<GoodsReceipt>(base, closedReceipt(input), { headers: headers(key), signal })
    return response.data
  },
  async reverse(id: string, input: ReverseReceiptInput, key: string, signal?: AbortSignal): Promise<GoodsReceipt> {
    const response = await http.post<GoodsReceipt>(path(id) + '/reverse',
      { expectedVersion: input.expectedVersion, reason: input.reason }, { headers: headers(key), signal })
    return response.data
  },
  async updatePayment(id: string, input: UpdatePaymentInput, key: string, signal?: AbortSignal): Promise<GoodsReceipt> {
    const body: UpdatePaymentInput = { expectedVersion: input.expectedVersion, status: input.status }
    // L2.7: a string sets it, null clears it, absent keeps it; a paid receipt has none to send.
    if (input.status === 'OWED' && input.dueDate !== undefined) body.dueDate = input.dueDate
    const response = await http.patch<GoodsReceipt>(path(id) + '/payment', body, { headers: headers(key), signal })
    return response.data
  },
}

export const receivingSettingsApi = {
  async get(signal?: AbortSignal): Promise<ReceivingSettings> {
    const response = await http.get<ReceivingSettings>('/procurement/receiving-settings', { signal })
    return response.data
  },
  // L2.4: GET answers `version`; PUT takes it back as `expectedVersion` (409 VERSION_CONFLICT when stale).
  async update(input: ReceivingSettings, key: string, signal?: AbortSignal): Promise<ReceivingSettings> {
    const { folioPrefix, nextFolioNumber, overReceiptPolicy, overReceiptTolerancePercent, defaultCostPolicy, version } = input
    const response = await http.put<ReceivingSettings>('/procurement/receiving-settings',
      { folioPrefix, nextFolioNumber, overReceiptPolicy, overReceiptTolerancePercent, defaultCostPolicy, expectedVersion: version } satisfies ReceivingSettingsInput,
      { headers: headers(key), signal })
    return response.data
  },
}
