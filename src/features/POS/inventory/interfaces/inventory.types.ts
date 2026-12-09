// Wire contract of the backend O1 inventory journal (handoff 01). Quantities
// are integers; the stock snapshot and every movement are server-owned.
import type { ReservedBreakdown } from '@/features/POS/products/utils/stockReading'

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
    untracked: { quantity: number; version: number }
    sellable: number | null
    /** Handoff 70 §6: physical = available (`quantity`) + reserved; absent on older responses. */
    stockOnHand?: number
    reserved?: ReservedBreakdown
  }
  lots: StockLot[]
  variants: StockVariant[]
}

// Handoff 70 §7: SALE_RESERVE (− out of available, a deferred sale holds it) and SALE_RELEASE (+ back
// to available, on delivery or cancellation), both in the SALE group with saleId / saleFolio.
export type MovementType =
  | 'OPENING' | 'INITIAL' | 'ADJUSTMENT' | 'SALE' | 'SALE_CANCELLATION' | 'REMOVAL' | 'SALE_RESERVE' | 'SALE_RELEASE'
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
  group: { type: 'SALE' | 'ADJUSTMENT' | 'PRODUCT'; id: string } | null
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
