// Wire contract of handoff 69 (purchase receiving). Unit costs are decimal strings like the order's;
// totals and payment amounts are integer cents owned by the server. Quantities are integers, except a bulk product
// (handoff 73 §10.1): the body takes kg / l (up to 3 decimals) and the answer returns grams with quantityScale.
import type { TaxBasis } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'

export type CostPolicy = 'LAST_COST' | 'WEIGHTED_AVERAGE' | 'KEEP'
// What a person can set: a receipt is paid or owed in full (§3.3, no partial payments).
export type PaymentInputStatus = 'PAID' | 'OWED'
// §3.2: reversing an OWED receipt sets VOID (no supplier debt; amountCents stays as history). Only the server sets it.
export type PaymentStatus = PaymentInputStatus | 'VOID'
export type ReceiptStatus = 'ACTIVE' | 'REVERSED'
export type OverReceiptPolicy = 'BLOCK' | 'ALLOW_WITH_NOTE' | 'ALLOW_WITH_TOLERANCE'

export interface ReceiptUnitCost { amount: string; taxBasis: TaxBasis }
// `quantity` is kg / l (1.25) on a bulk line, a whole number on every other line.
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
export interface ReceiptPaymentInput { status: PaymentInputStatus; dueDate?: string }
// §3.1. Optional keys are omitted when empty; costPolicy absent means the branch default.
export interface CreateReceiptInput {
  orderId: string | null
  supplierId: string
  supplierInvoiceNumber?: string
  // §3.1 / §9.6: optional; the server stamps its own time when absent.
  receivedAt?: string
  note?: string
  costPolicy?: CostPolicy
  payment: ReceiptPaymentInput
  lines: ReceiptLineInput[]
}
export interface ReverseReceiptInput { expectedVersion: number; reason: string }
// §3.3. No partial payments; dueDate only applies to OWED. L2.7: null clears it, omitted keeps it.
// §3.3: a REVERSED receipt answers 409 RECEIPT_ALREADY_REVERSED.
export interface UpdatePaymentInput { expectedVersion: number; status: PaymentInputStatus; dueDate?: string | null }

export interface ReceiptLot { lotId: string; lotNumber: string; expirationDate: string | null; manufactureDate: string | null; quantity: number; quantityDisplay?: string; lotCreated?: boolean }
// §3.1: the line as the server returns it. Its amounts come from the exact cost × quantity, rounded once (§9.11):
// never recompute them from unitCostNetCents.
export interface GoodsReceiptLine {
  id: string
  position?: number
  orderLineId: string | null
  outsideOrder: boolean
  productId: string
  variantId: string | null
  // Frozen at receipt.
  productName: string
  variantName: string | null
  unit: string | null
  // Base units (grams on a bulk line). Handoff 73 §10.1 adds the scale snapshot and the display texts (optional:
  // an older answer omits them).
  receivedQuantity: number
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  receivedQuantityDisplay?: string
  overReceiptQuantityDisplay?: string
  unitCost: ReceiptUnitCost
  unitCostNetCents: number
  costPolicyApplied: CostPolicy
  previousCostNetCents: number | null
  newCostNetCents: number | null
  subtotalCents: number
  taxCents: number
  overReceiptQuantity: number
  overReceiptNote: string | null
  // Services and products without stock control update the cost but move no stock.
  stockApplied: boolean
  lots: ReceiptLot[]
}
export interface ReceiptTotals { subtotalCents: number; taxCents: number; totalCents: number }
// §3.1: amountCents is always totals.totalCents (kept as history when VOID). dueDate is null when VOID.
export interface ReceiptPayment { status: PaymentStatus; dueDate: string | null; amountCents: number }
export interface GoodsReceipt {
  id: string
  folio: string
  status: ReceiptStatus
  version: number
  orderId: string | null
  supplierId: string
  // §9.3: the supplier name frozen at receipt, as a string.
  supplierDisplaySnapshot: string
  supplierInvoiceNumber?: string | null
  receivedAt: string
  note?: string | null
  costPolicy?: CostPolicy | null
  totals: ReceiptTotals
  payment: ReceiptPayment
  lines: GoodsReceiptLine[]
  createdAt?: string
  createdBy?: { displayName: string } | null
  reversedAt?: string | null
  reversedBy?: { displayName: string } | null
  reverseReason?: string | null
  // §3.2: the reversal answer says the cost stayed as the receipt left it.
  costReverted?: boolean
  // §3.2: a PAID receipt that was reversed stays PAID and the supplier owes the refund. Optional: older answers lack it.
  refundDue?: boolean
}
export type GoodsReceiptSummary = Pick<GoodsReceipt, 'id' | 'folio' | 'status' | 'version' | 'orderId' | 'supplierId' | 'supplierDisplaySnapshot' | 'receivedAt' | 'totals' | 'payment'>
  & { supplierInvoiceNumber?: string | null; refundDue?: boolean }
// L2.3: always this shape.
export interface GoodsReceiptPage { items: GoodsReceiptSummary[]; total: number; page: number; limit: number }
export interface GoodsReceiptListInput {
  supplierId?: string
  orderId?: string
  // §7: accepts VOID («Sin adeudo (revertida)»).
  paymentStatus?: PaymentStatus
  status?: ReceiptStatus
  from?: string
  to?: string
  page?: number
  limit?: number
}

// L2.4: PUT sends the read version back as expectedVersion.
export type ReceivingSettingsInput = Omit<ReceivingSettings, 'version'> & { expectedVersion: number }
// L2.6: one entry per stock bucket that cannot give back what the receipt added.
// Handoff 69 §3.2 / §9.13: base units of the product's current scale, with that scale and the display texts (optional:
// an older backend omits them).
export interface StockShortage {
  productId: string; variantId: string | null; lotId: string | null; required: number; available: number
  quantityScale?: number; displayUnit?: BulkDisplayUnit | null; requiredDisplay?: string; availableDisplay?: string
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
