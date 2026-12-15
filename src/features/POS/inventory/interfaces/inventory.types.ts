// Wire contract of the backend O1 inventory journal (handoff 01). Quantities
// are integers; the stock snapshot and every movement are server-owned.
import type { ReservedBreakdown } from '@/features/POS/products/utils/stockReading'

export type StockBucket = 'PRODUCT_UNTRACKED' | 'LOT' | 'VARIANT'

export interface StockLot {
  id: string
  lotNumber: string
  expirationDate: string | null
  quantity: number
  /** Handoff 73 §5: «7.000» on a bulk product. */
  quantityDisplay?: string
  expired: boolean
  version: number
}
export interface StockVariant {
  id: string
  label: string
  quantity: number
  /** Handoff 73 §5: «3.000» on a bulk product. */
  quantityDisplay?: string
  stockOnHandDisplay?: string
  reservedTotalDisplay?: string
  version: number
  /** Handoff 70 §6: physical units and every reserved unit; absent on older responses. */
  stockOnHand?: number
  reserved?: ReservedBreakdown
}
export interface StockSnapshot {
  product: {
    id: string
    name: string
    useStock: boolean
    quantity: number
    untracked: { quantity: number; version: number; quantityDisplay?: string }
    sellable: number | null
    /** Handoff 73 §5: bulk reading fields; absent on a normal product's older responses. */
    soldInBulk?: boolean
    quantityScale?: number
    displayUnit?: 'kg' | 'l' | null
    quantityDisplay?: string
    sellableDisplay?: string
    stockOnHandDisplay?: string
    reservedTotalDisplay?: string
    /** Handoff 70 §6: physical = available (`quantity`) + reserved; absent on older responses. */
    stockOnHand?: number
    reserved?: ReservedBreakdown
  }
  lots: StockLot[]
  variants: StockVariant[]
}

// Handoff 69 §5: PURCHASE_RECEIPT / PURCHASE_RECEIPT_REVERSAL, grouped under the receipt id.
// Handoff 71 §8: TRANSFER_OUT / TRANSFER_IN / TRANSFER_OUT_REVERSAL / TRANSFER_SHORTAGE_RETURN, grouped under the transfer id.
// Handoff 70 §7: SALE_RESERVE (− out of available, a deferred sale holds it) and SALE_RELEASE (+ back
// to available, on delivery or cancellation), both in the SALE group with saleId / saleFolio.
// Handoff 73 §3.2: UNIT_CONVERSION (PRODUCT group) when a product becomes bulk or goes back to units.
export type MovementType =
  | 'OPENING' | 'INITIAL' | 'ADJUSTMENT' | 'SALE' | 'SALE_CANCELLATION' | 'REMOVAL' | 'PURCHASE_RECEIPT' | 'PURCHASE_RECEIPT_REVERSAL'
  | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'TRANSFER_OUT_REVERSAL' | 'TRANSFER_SHORTAGE_RETURN'
  | 'SALE_RESERVE' | 'SALE_RELEASE'
  | 'UNIT_CONVERSION'
  // ODD move-sale T3 (doc 79 §5): the stock of a sale moved to another branch, back at the origin and
  // out at the destination (SALE group, with `move`).
  | 'SALE_MOVE_RETURN' | 'SALE_MOVE_SALE'
export type RemovalCause = 'PRODUCT_DELETED' | 'VARIANT_DELETED' | 'FIRST_VARIANT_ZEROING'
export type AdjustmentReason = 'PHYSICAL_COUNT' | 'DAMAGE' | 'EXPIRED' | 'THEFT_LOSS' | 'DATA_ENTRY_CORRECTION' | 'OTHER'

export interface StockMovementMove {
  originTenantId: string
  originBranchName: string | null
  originFolio: string | null
  targetTenantId: string
  targetBranchName: string | null
  targetFolio: string | null
}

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
  /** ODD move-sale T3 (doc 79 §5, §11): both ends of the move of this row; only on SALE_MOVE_* rows. */
  move?: StockMovementMove
  /** Handoff 73 §3.2: the product's scale when written (1000 = grams of a bulk product). Absent before the field. */
  quantityScale?: number
  /** Handoff 73 §3.2: balance texts by the movement's own scale («4.600» / «9»). */
  balanceAfterDisplay?: string
  productBalanceAfterDisplay?: string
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
  /** Base units (grams / ml on a bulk product). Validated locally; not sent when `deltaKg` is. */
  delta: number
  /** Handoff 73 §10.3: signed kg / l text with up to 3 decimals («-0.400»). Bulk products only. */
  deltaKg?: string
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
  /** Handoff 73 §1, §7: a bulk bucket is adjusted in base unit (grams / ml); `quantityDisplay` is its kg text. */
  bulk?: { baseUnit: 'g' | 'ml'; displayUnit: 'kg' | 'l'; quantityDisplay?: string }
  /** Handoff 70 §6: units of this bucket held as reserved; a physical count adds them to `quantity`. */
  reserved?: number
  /** Reserved units of a product with lots: not split by lot, so the count cannot include them. */
  unattributedReserved?: number
}

export interface KardexFilterOption {
  kind: 'lot' | 'variant'
  id: string
  label: string
}
