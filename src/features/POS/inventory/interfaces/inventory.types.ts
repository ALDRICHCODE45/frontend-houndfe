// Wire contract of the backend O1 inventory journal (handoff 01). Quantities
// are integers; the stock snapshot and every movement are server-owned.
export type StockBucket = 'PRODUCT_UNTRACKED' | 'LOT' | 'VARIANT'

export interface StockLot {
  id: string
  lotNumber: string
  expirationDate: string | null
  quantity: number
  expired: boolean
  version: number
}
export interface StockVariant {
  id: string
  label: string
  quantity: number
  version: number
}
export interface StockSnapshot {
  product: {
    id: string
    name: string
    useStock: boolean
    quantity: number
    untracked: { quantity: number; version: number }
    sellable: number | null
  }
  lots: StockLot[]
  variants: StockVariant[]
}

// Handoff 69 §5: PURCHASE_RECEIPT / PURCHASE_RECEIPT_REVERSAL, grouped under the receipt id.
// Handoff 71 §8: TRANSFER_OUT / TRANSFER_IN / TRANSFER_OUT_REVERSAL / TRANSFER_SHORTAGE_RETURN, grouped under the transfer id.
export type MovementType = 'OPENING' | 'INITIAL' | 'ADJUSTMENT' | 'SALE' | 'SALE_CANCELLATION' | 'REMOVAL' | 'PURCHASE_RECEIPT' | 'PURCHASE_RECEIPT_REVERSAL'
  | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'TRANSFER_OUT_REVERSAL' | 'TRANSFER_SHORTAGE_RETURN'
export type RemovalCause = 'PRODUCT_DELETED' | 'VARIANT_DELETED' | 'FIRST_VARIANT_ZEROING'
export type AdjustmentReason = 'PHYSICAL_COUNT' | 'DAMAGE' | 'EXPIRED' | 'THEFT_LOSS' | 'DATA_ENTRY_CORRECTION' | 'OTHER'

export interface StockMovement {
  id: string
  type: MovementType
  bucket: StockBucket
  productId: string
  variantId: string | null
  lotId: string | null
  labels: { product: string; variant: string | null; lot: string | null }
  delta: number
  balanceAfter: number
  productBalanceAfter: number
  reason: AdjustmentReason | null
  note: string | null
  removalCause: RemovalCause | null
  group: { type: 'SALE' | 'ADJUSTMENT' | 'PRODUCT' | 'PURCHASE_RECEIPT' | 'TRANSFER'; id: string } | null
  actor: { displayName: string }
  createdAt: string
  /** Handoff 50 §10: the sale of a SALE/SALE_CANCELLATION movement; null otherwise (a replayed adjustment receipt may omit it). */
  saleId?: string | null
  /** The sale's full folio (A-202612-000018); null for non-sale movements or a sale without a readable folio. */
  saleFolio?: string | null
}
export interface MovementPage {
  items: StockMovement[]
  nextCursor: string | null
}
export interface MovementsQuery {
  productId: string
  variantId?: string
  lotId?: string
  cursor?: string
  limit?: number
}

export interface AdjustmentTarget {
  productId: string
  lotId?: string
  variantId?: string
}
export interface AdjustmentInput {
  target: AdjustmentTarget
  expectedVersion: number
  delta: number
  reason: AdjustmentReason
  note?: string
}
export interface AdjustmentResult {
  movement: StockMovement
  stock: StockSnapshot
}

// The bucket the dialog adjusts, as the panel row knows it. Names only: the
// ids travel in the request, never on screen.
export interface AdjustmentDialogTarget {
  productId: string
  productName: string
  lotId?: string
  variantId?: string
  bucketLabel: string
  quantity: number
  version: number
}

export interface KardexFilterOption {
  kind: 'lot' | 'variant'
  id: string
  label: string
}
