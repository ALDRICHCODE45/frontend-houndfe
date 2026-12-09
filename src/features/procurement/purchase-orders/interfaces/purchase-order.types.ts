// Wire contract agreed with backend for O3b draft orders. Quantities and
// amounts are canonical decimal strings owned by the server; never reformat.
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
export type TaxBasis = 'INCLUDES_TAX' | 'EXCLUDES_TAX'
// Handoff 69 §2: CONFIRMED → PARTIALLY_RECEIVED → RECEIVED, or CLOSED (closed with shortfall).
export type PurchaseOrderStatus = 'DRAFT' | 'CONFIRMED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'CANCELLED'
interface InformedUnitCost {
  amount: string | null
  currency: string | null
  unit: string | null
  taxBasis: TaxBasis | null
}
export interface OrderLine {
  lineId: string
  productId: string | null
  variantId: string | null
  orderedQuantity: string | null
  informedUnitCost: InformedUnitCost | null
  // Handoff 69 §2, detail responses only (decimal strings like orderedQuantity); never sent back.
  receivedQuantity?: string | null
  pendingQuantity?: string | null
  closedQuantity?: string | null
  // L2.1: always on detail lines from the receiving backend; drives lot capture on receipts.
  useLotsAndExpirations?: boolean
  // Handoff 69 §2 / §9.13 (73 §10.1): read live from the product on every response that returns the order; never
  // sent back. Optional: an older backend omits them (the receipt then looks the product up).
  soldInBulk?: boolean
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
}
export interface OrderInput {
  supplierId: string | null
  note: string | null
  location: { detail: string | null }
  lines: OrderLine[]
}
export interface ValidationIssue {
  path: string
  code: string
}
// Server-computed checklist summary, additive: absent on responses from a backend that predates it. Never recomputed here.
export interface IssueSummary { cost: number; quantity: number; reference: number; order: string[] }
export interface PurchaseOrder extends OrderInput {
  id: string
  version: number
  status: PurchaseOrderStatus
  createdAt: string
  updatedAt: string
  supplierDisplaySnapshot: { id: string; displayName: string; status: 'ACTIVE' | 'ARCHIVED' } | null
    lineDisplaySnapshots: Array<{ lineId: string; productName: string | null; variantName: string | null; unit: string | null }>
  lineSubtotals: Array<{ lineId: string; subtotal: { amount: string; currency: string; taxBasis: TaxBasis } | null }>
  locationSnapshot: { tenantId: string; tenantName: string; detail: string | null }
  validation: { issues: ValidationIssue[] }
  issueSummary?: IssueSummary
  checklistItemCount?: number
  // O3c: opaque confirmation expectations, sent back verbatim; never computed here.
  supplierCurrentVersion: number | null
  referenceToken: string | null
  canConfirm: boolean
  confirmedAt: string | null
  confirmedBy: { displayName: string } | null
  cancelledAt: string | null
  // Handoff 69: when the order was closed with shortfall.
  closedAt?: string | null
  closedBy?: { displayName: string } | null
  closeReason?: string | null
  cancelledBy: { displayName: string } | null
}
export interface ConfirmOrderInput {
  expectedVersion: number
  expectedSupplierVersion: number | null
  expectedReferenceToken: string | null
}
// Handoff 69 §2: POST /:id/close, from CONFIRMED or PARTIALLY_RECEIVED; what is pending is cancelled.
// §9.1: without lineIds the whole order closes; with them only those lines (the order closes when nothing is left pending).
export interface CloseOrderInput {
  expectedVersion: number
  reason: string
  lineIds?: readonly string[]
}
export interface SaveDraftInput {
  expectedVersion: number
  order: OrderInput
}
export interface PurchaseOrderListInput {
  search?: string
  supplierId?: string
  status?: PurchaseOrderStatus
  cursor?: string
  limit?: number
}
// One server-computed total per tax basis (EXCLUDES_TAX first); the client never sums or converts them.
export interface OrderTotal { amount: string; currency: 'MXN'; taxBasis: TaxBasis }
// Lightweight list row; the full document is read only through GET /:id.
export interface PurchaseOrderSummary {
  id: string
  version: number
  status: PurchaseOrderStatus
  supplierDisplaySnapshot: PurchaseOrder['supplierDisplaySnapshot']
  lineCount: number
  issueCount: number
  issueSummary?: IssueSummary
  // Items the issue checklist shows; the list marker reads it as «N avisos».
  checklistItemCount?: number
  note: string | null
  locationDetail: string | null
  // null when any line lacks a subtotal or there are no lines; 2 entries when the tax bases are mixed.
  totals: OrderTotal[] | null
  createdAt: string
  updatedAt: string
}
export interface PurchaseOrderPage {
  items: PurchaseOrderSummary[]
  nextCursor: string | null
}
// D29 / COMPRAS-07: POST /:id/send-email answer. Sends are not stored on the order.
export interface OrderEmailReceipt { orderId: string; sentTo: string[]; sentAt: string }
// D30 / COMPRAS-22: GET /current-cost answer.
export interface CurrentCostResponse {
  productId: string
  variantId: string | null
  currentUnitCost: { amount: string; currency: string; unit: string | null; taxBasis: TaxBasis } | null
}
