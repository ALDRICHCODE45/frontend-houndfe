/**
 * Branch transfers — wire types of houndfe-backend handoff 71 (odd/handoffs/71-traspasos.md, authoritative).
 * Each branch is a tenant; the session branch is the one that acts. Quantities are integers (§1), in base units
 * (grams) on a bulk line (handoff 73 §10.2): the line snapshots `quantityScale` and carries the display texts; the
 * draft and receive bodies take kg / l (up to 3 decimals) for that line.
 */
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
export type TransferStatus = 'DRAFT' | 'SENT' | 'RECEIVED' | 'RECEIVED_WITH_DIFFERENCES' | 'CANCELLED'
/** §4.1: OUTGOING when the session is the source, INCOMING when it is the destination. */
export type TransferDirection = 'OUTGOING' | 'INCOMING'
/** §3.4 list filter. */
export type TransferRole = 'sent' | 'incoming' | 'all'
/** §4.2 / §10.2 receive warnings; an unknown future code still renders. */
// DESTINATION_SCALE_MISMATCH (handoff 73 §10.2): preview only, the proposed product has another scale.
export type TransferWarning = 'LOT_EXPIRATION_DIFFERS' | 'DESTINATION_WITHOUT_LOTS' | 'COPY_CODE_DROPPED' | 'NOT_RECEIVED' | 'DESTINATION_SCALE_MISMATCH'
export type ShortageAction = 'RETURN_TO_SOURCE' | 'WRITE_OFF'
export type MatchedBy = 'LINK' | 'BARCODE' | 'SKU' | 'NONE'
export type DestinationMode = 'MATCH' | 'COPY' | 'PICK'
export type CopyPolicy = 'ASK' | 'AUTO'
export type TransferCostPolicy = 'LAST_COST' | 'WEIGHTED_AVERAGE' | 'KEEP'

export interface TransferBranchRef { tenantId: string; name: string }
export interface TransferActor { displayName: string }
export interface TransferLot { lotId: string; lotNumber: string; expirationDate: string | null; quantity: number; quantityDisplay?: string }
export interface ShortageResolution { action: ShortageAction; reason: string; resolvedAt: string; resolvedBy: TransferActor | null }

export interface TransferLine {
  id: string
  position: number
  /** Ids of the SOURCE branch; in the destination they are only a reference (§4.2). */
  sourceProductId: string
  sourceVariantId: string | null
  productName: string
  variantName: string | null
  sku: string | null
  unit: string | null
  quantity: number
  /** Base units; `quantityDisplay` in the line's scale (doc 71 §4.2, optional on an older backend). */
  requestedLots: { lotId: string; quantity: number; quantityDisplay?: string }[] | null
  /** `null` until sent. */
  sentLots: TransferLot[] | null
  untrackedQuantity: number | null
  // Receive fields: null and warnings [] until received.
  receivedQuantity: number | null
  shortageQuantity: number | null
  surplusQuantity: number | null
  surplusNote: string | null
  destinationProductId: string | null
  destinationVariantId: string | null
  shortageResolution: ShortageResolution | null
  warnings: (TransferWarning | (string & {}))[]
  // Read gaps (handoff 71 §4.2, branch feat/transfers-read-gaps). Optional: a backend before them omits them.
  /** Destination product and variant names, frozen at receive; both branches see them («Se guardó en …»). */
  destinationProductName?: string | null
  destinationVariantName?: string | null
  /** Live availability for FEFO, only for the source on a DRAFT; null otherwise (the destination never gets it). */
  availableAtSource?: AvailableAtSource | null
  // Handoff 73 §10.2 (added only; absent on an older backend): scale snapshot of the line and the display texts.
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  quantityDisplay?: string
  untrackedQuantityDisplay?: string | null
  receivedQuantityDisplay?: string | null
  shortageQuantityDisplay?: string | null
  surplusQuantityDisplay?: string | null
}
export interface AvailableAtSource { quantity: number; quantityScale: number; displayUnit: string | null; quantityDisplay: string }

export interface BranchTransfer {
  id: string
  folio: string
  status: TransferStatus
  version: number
  direction: TransferDirection
  source: TransferBranchRef
  destination: TransferBranchRef
  notes: string | null
  /** SENT for longer than the staleDays of the branch that looks (§4.1). */
  stale: boolean
  /** §4.1 read gap: the staleDays of the session branch, without read:BranchTransferSettings. */
  staleDays?: number
  totalQuantity: number
  lines: TransferLine[]
  createdBy: TransferActor | null
  createdAt: string
  updatedAt: string
  sentAt: string | null
  sentBy: TransferActor | null
  cancelledAt: string | null
  cancelledBy: TransferActor | null
  cancelReason: string | null
  receivedAt: string | null
  receivedBy: TransferActor | null
}

/** §3.4 read gaps: tab totals of the session branch, ignoring role, status, stale, page and limit. */
export interface TransferCounts { sent: number; incoming: number; stale: number }
export interface TransferPage { items: BranchTransfer[]; total: number; page: number; limit: number; staleDays?: number; counts?: TransferCounts }
export interface TransferListInput { role?: TransferRole; status?: TransferStatus; stale?: boolean; page: number; limit: number }

// §3.1 draft body. On a bulk line `quantity` and `lots[].quantity` are kg / l (0.75), never grams (handoff 73 §10.2).
export interface DraftLineInput { productId: string; variantId?: string | null; quantity: number; lots?: { lotId: string; quantity: number }[] }
export interface DraftInput { destTenantId: string; notes?: string | null; lines: DraftLineInput[] }
export interface UpdateDraftInput extends DraftInput { expectedVersion: number }
export interface VersionInput { expectedVersion: number }
/** §3.3: reason optional for a draft, required (1–500) to recover a SENT one. */
export interface CancelInput { expectedVersion: number; reason?: string }

// §10.2 receive body. On a bulk line `receivedQuantity` is kg / l (handoff 73 §10.2).
export interface ReceiveDestination { mode: DestinationMode; productId?: string | null; variantId?: string | null }
export interface ReceiveLineInput { lineId: string; receivedQuantity: number; surplusNote?: string | null; destination?: ReceiveDestination }
export interface ReceiveInput { expectedVersion: number; lines: ReceiveLineInput[] }
/** §10.3: one line per request, reason required (1–500). */
export interface ResolveShortageInput { expectedVersion: number; lineId: string; action: ShortageAction; reason: string }

/** §5 directory: active branches of the installation without the session one. */
export interface Branch { id: string; name: string; slug: string }

/** §6 settings of the session branch. */
export interface TransferSettings {
  folioPrefix: string
  nextFolioNumber: number
  staleDays: number
  copyPolicy: CopyPolicy
  copyPrices: boolean
  costPolicy: TransferCostPolicy
  version: number
}

/** §10.1 receive preview. */
export interface ReceiveProposal {
  mode: 'MATCH' | 'COPY'
  matchedBy: MatchedBy
  productId: string | null
  variantId: string | null
  productName: string
  variantName: string | null
  /** §10.1 read gap: with LINK, the folio that last saved the link; null for older links or an invisible transfer. */
  linkedFromFolio?: string | null
}
export interface ReceivePreviewLine {
  lineId: string
  quantity: number
  // Handoff 73 §10.2: added by the bulk backend (absent on an older one).
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  quantityDisplay?: string
  untrackedQuantityDisplay?: string
  proposal: ReceiveProposal
  lots: { lotNumber: string; expirationDate: string | null; quantity: number; quantityDisplay?: string }[]
  untrackedQuantity: number
  warnings: (TransferWarning | (string & {}))[]
}
export interface ReceivePreview { transferId: string; version: number; copyPolicy: CopyPolicy; lines: ReceivePreviewLine[] }

/** §3.2 TRANSFER_INSUFFICIENT_STOCK details: base units, with the line's scale and the display texts (optional on an older backend). */
export interface TransferStockShortage {
  lineId: string; productId: string; variantId: string | null; lotId: string | null; required: number; available: number
  quantityScale?: number; displayUnit?: BulkDisplayUnit | null; requiredDisplay?: string; availableDisplay?: string
}
/**
 * §9 TRANSFER_SCALE_MISMATCH details (handoff 73 §10.2): every line whose product has another scale. On receive,
 * `destinationProductId` is the destination product it clashes with; on send it is null (the source product changed).
 */
export interface TransferScaleMismatch {
  lineId: string; productId: string; variantId: string | null; destinationProductId: string | null; quantityScale: number; productQuantityScale: number
}
/** §9: `details` of a feature error is one of these two shapes. */
export type TransferErrorDetails = { shortages: TransferStockShortage[] } | { mismatches: TransferScaleMismatch[] }
