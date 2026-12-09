// Wire contract of handoff 69 (purchase receiving). Unit costs are decimal strings like the order's;
// totals and payment amounts are integer cents owned by the server. Quantities are integers for now.
import type { TaxBasis } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'

export type CostPolicy = 'LAST_COST' | 'WEIGHTED_AVERAGE' | 'KEEP'
export type PaymentStatus = 'PAID' | 'OWED'
export type ReceiptStatus = 'ACTIVE' | 'REVERSED'
export type OverReceiptPolicy = 'BLOCK' | 'ALLOW_WITH_NOTE' | 'ALLOW_WITH_TOLERANCE'

export interface ReceiptUnitCost { amount: string; taxBasis: TaxBasis }
export interface ReceiptLotInput { lotNumber: string; expirationDate: string; manufactureDate?: string; quantity: number }
export interface ReceiptLineInput {
  orderLineId: string | null
  productId: string
  variantId: string | null
  quantity: number
  unitCost: ReceiptUnitCost
  costPolicy?: CostPolicy
  overReceiptNote?: string
  lots?: ReceiptLotInput[]
}
export interface ReceiptPaymentInput { status: PaymentStatus; dueDate?: string }
// §3.1. Optional keys are omitted when empty; costPolicy absent means the branch default.
export interface CreateReceiptInput {
  orderId: string | null
  supplierId: string
  supplierInvoiceNumber?: string
  receivedAt: string
  note?: string
  costPolicy?: CostPolicy
  payment: ReceiptPaymentInput
  lines: ReceiptLineInput[]
}
export interface ReverseReceiptInput { expectedVersion: number; reason: string }
// §3.3. No partial payments; dueDate only applies to OWED.
export interface UpdatePaymentInput { expectedVersion: number; status: PaymentStatus; dueDate?: string | null }

export interface ReceiptLot { lotId?: string; lotNumber: string; expirationDate: string | null; manufactureDate?: string | null; quantity: number | string }
export interface GoodsReceiptLine {
  lineId?: string
  orderLineId: string | null
  outsideOrder?: boolean
  productId: string
  variantId: string | null
  // Display names are not spelled out in the contract; read when present.
  productName?: string | null
  variantName?: string | null
  receivedQuantity: number | string
  unitCostNetCents: number | null
  costPolicyApplied: CostPolicy | null
  previousCostNetCents: number | null
  newCostNetCents: number | null
  overReceiptNote?: string | null
  lots: ReceiptLot[]
}
export interface ReceiptTotals { subtotalCents: number; taxCents: number; totalCents: number }
export interface ReceiptPayment { status: PaymentStatus; dueDate: string | null; amountCents?: number }
export interface GoodsReceipt {
  id: string
  folio: string
  status: ReceiptStatus
  version: number
  orderId: string | null
  supplierId: string
  supplierDisplaySnapshot?: { id: string; displayName: string } | null
  supplierInvoiceNumber?: string | null
  receivedAt: string
  note?: string | null
  costPolicy?: CostPolicy | null
  totals: ReceiptTotals
  payment: ReceiptPayment
  lines: GoodsReceiptLine[]
  createdAt?: string
  reversedAt?: string | null
  reversalReason?: string | null
  // §3.2: the reversal answer says the cost stayed as the receipt left it.
  costReverted?: boolean
}
export type GoodsReceiptSummary = Pick<GoodsReceipt, 'id' | 'folio' | 'status' | 'version' | 'orderId' | 'supplierId' | 'supplierDisplaySnapshot' | 'receivedAt' | 'totals' | 'payment'>
  & { supplierInvoiceNumber?: string | null }
// "Lista paginada" by page and limit; total is read when the server sends it.
export interface GoodsReceiptPage { items: GoodsReceiptSummary[]; total?: number; page?: number; limit?: number }
export interface GoodsReceiptListInput {
  supplierId?: string
  orderId?: string
  paymentStatus?: PaymentStatus
  status?: ReceiptStatus
  from?: string
  to?: string
  page?: number
  limit?: number
}

// §3.4. Defaults by owner decision: "C", 1, ALLOW_WITH_NOTE, LAST_COST.
export interface ReceivingSettings {
  folioPrefix: string
  nextFolioNumber: number
  overReceiptPolicy: OverReceiptPolicy
  overReceiptTolerancePercent: number | null
  defaultCostPolicy: CostPolicy
  version: number
}
