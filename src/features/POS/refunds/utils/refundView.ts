import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { PENDING_REFUND_METHODS } from '@/features/POS/sales/interfaces/pending-refund.types'
import { refundMethodLabel } from './refundLabels'
import { deductionLabel } from '@/core/shared/refunds/deductions'
import type {
  PendingRefundMethod,
  PendingRefundReason,
  PendingRefundRow,
  Refund,
  RefundCanceledVia,
  RefundCustomer,
  RefundDeductionEntry,
  RefundDeductionKind,
  RefundDestination,
  RefundHistoryAction,
  RefundHistoryEntry,
  RefundOrigin,
  RefundSale,
  RefundSettlementEntry,
  RefundStatus,
  RefundT2PatchResult,
} from '@/features/POS/sales/interfaces/pending-refund.types'

/**
 * One refund as the screen shows it, whatever the backend phase (handoff 74 §12): a §5.1 refund
 * reads as is; an old queue row (one refund per payment, doc 06) takes the contract defaults of
 * §5.1 («los viejos salen con grossCents = amountCents, deductions: [], destination: null»).
 */
export interface RefundView {
  id: string
  /** `null` before backend T2: deductions cannot be edited yet. */
  version: number | null
  status: RefundStatus
  origin: RefundOrigin
  grossCents: number
  /**
   * The row says what was paid (`grossCents`). A doc 06 row of `/sales/refunds/pending` does not
   * (doc 74 «Diferencias (T1)» #1, until T3): its `amountCents` is the NET, so `grossCents` here is
   * only that net and must never be labelled as paid.
   */
  grossKnown: boolean
  deductions: RefundDeductionEntry[]
  netCents: number
  settledCents: number
  remainingCents: number
  canceledVia: RefundCanceledVia | null
  cancelReason: PendingRefundReason | null
  sale: RefundSale | null
  saleId: string | null
  customer: RefundCustomer | null
  destination: RefundDestination | null
  originalMethods: PendingRefundMethod[]
  /** Method of the first original payment (doc 06). */
  method: PendingRefundMethod | null
  settlements: RefundSettlementEntry[]
  createdAt: string
  settledAt: string | null
  folioLabel: string
  customerLabel: string
  /** «Pase de saldo a favor» for a store-credit payout (doc 74 «Diferencias (T4)» 3); `null` for a sale. */
  originLabel: string | null
  /**
   * What the backend of this row already supports (§12). A store-credit payout takes no deductions
   * (REFUND_DEDUCTIONS_NOT_APPLICABLE) and cannot go back to STORE_CREDIT (REFUND_DESTINATION_NOT_ALLOWED).
   */
  capabilities: { deductions: boolean; destination: boolean; history: boolean; storeCreditDestination: boolean }
}

/** What the settle panel needs. A `PendingRefundListRow` (sale detail) satisfies it too. */
export interface SettleableRefund {
  id: string
  amountCents: number
  settledCents: number
  outstandingCents: number
  createdAt: string
  folioLabel: string
  customerLabel: string
  saleId?: string | null
  method?: PendingRefundMethod | null
  reason?: PendingRefundReason | null
  destination?: RefundDestination | null
}

/** Folio and customer found for an old row by joining the cancelled sales. */
export interface SaleJoin {
  folio: string | null
  customerName: string | null
}

const SALE_FALLBACK_FOLIO = 'Venta cancelada'
const SALE_FALLBACK_CUSTOMER = 'Sin datos de la venta'
const WALK_IN_CUSTOMER = 'Público general'
/** Doc 74 «Diferencias (T4)» 3 (T11): a payout has no sale, so no folio; it reads as its origin. */
export const PAYOUT_ORIGIN_LABEL = 'Pase de saldo a favor'
const PAYOUT_FOLIO = PAYOUT_ORIGIN_LABEL

function openStatus(settledCents: number, remainingCents: number): RefundStatus {
  if (remainingCents === 0) return 'SETTLED'
  return settledCents > 0 ? 'PARTIALLY_SETTLED' : 'PENDING'
}

export function toRefundView(row: Refund | PendingRefundRow | RefundT2PatchResult, join?: SaleJoin | null): RefundView {
  const grossCents = row.grossCents ?? row.amountCents
  const netCents = row.netCents ?? row.amountCents
  const remainingCents = row.remainingCents ?? row.outstandingCents
  const sale = row.sale ?? null
  const customer = row.customer ?? null
  const origin = row.origin ?? 'SALE_CANCEL'
  const hasSaleData = row.sale !== undefined

  let folioLabel: string
  let customerLabel: string
  if (origin === 'STORE_CREDIT_PAYOUT' && !sale) {
    folioLabel = PAYOUT_FOLIO
    customerLabel = customer?.name ?? WALK_IN_CUSTOMER
  } else if (hasSaleData) {
    folioLabel = sale?.folio || SALE_FALLBACK_FOLIO
    customerLabel = customer?.name ?? WALK_IN_CUSTOMER
  } else if (join) {
    folioLabel = join.folio || SALE_FALLBACK_FOLIO
    customerLabel = join.customerName ?? WALK_IN_CUSTOMER
  } else {
    folioLabel = SALE_FALLBACK_FOLIO
    customerLabel = SALE_FALLBACK_CUSTOMER
  }

  // An old queue row says `PENDING` even after a partial return; derive the shown status.
  const status = row.status === 'SETTLED' ? 'SETTLED' : openStatus(row.settledCents, remainingCents)

  return {
    id: row.id,
    version: row.version ?? null,
    status,
    origin,
    grossCents,
    grossKnown: row.grossCents !== undefined,
    deductions: row.deductions ?? [],
    netCents,
    settledCents: row.settledCents,
    remainingCents,
    canceledVia: row.canceledVia ?? null,
    cancelReason: row.cancelReason ?? row.reason ?? null,
    sale,
    saleId: row.saleId ?? sale?.id ?? null,
    customer,
    destination: row.destination ?? null,
    originalMethods: row.originalMethods ?? (row.method ? [row.method] : []),
    method: row.method ?? null,
    settlements: row.settlements ?? [],
    createdAt: row.createdAt,
    settledAt: row.settledAt ?? null,
    folioLabel,
    customerLabel,
    originLabel: origin === 'STORE_CREDIT_PAYOUT' ? PAYOUT_ORIGIN_LABEL : null,
    capabilities: {
      deductions: row.version !== undefined && origin !== 'STORE_CREDIT_PAYOUT',
      destination: row.destination !== undefined,
      history: row.destination !== undefined,
      storeCreditDestination: origin !== 'STORE_CREDIT_PAYOUT',
    },
  }
}

/** The settle panel input for a refund view (doc 06 names: amount = net, outstanding = remaining). */
export function toSettleableRefund(view: RefundView): SettleableRefund {
  return {
    id: view.id,
    amountCents: view.netCents,
    settledCents: view.settledCents,
    outstandingCents: view.remainingCents,
    createdAt: view.createdAt,
    folioLabel: view.folioLabel,
    customerLabel: view.customerLabel,
    saleId: view.saleId,
    method: view.method,
    reason: view.cancelReason,
    destination: view.destination,
  }
}

/** A manual settlement is possible: something is owed and the money does not go to store credit. */
export function canRegisterSettlement(view: RefundView): boolean {
  return view.remainingCents > 0 && view.destination?.type !== 'STORE_CREDIT'
}

/** S6 masked label: «•••• 7891 · BBVA MEXICO · Juan Pérez López» (the unknown bank is skipped). */
export function destinationLabel(destination: RefundDestination | null): string {
  if (!destination) return 'Sin destino'
  if (destination.type === 'STORE_CREDIT') return 'Saldo a favor'
  return [`•••• ${destination.clabeLast4}`, destination.bankName, destination.holderName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' · ')
}

/**
 * The masked destination on two lines for a narrow table cell (live check T3 #1): the masked number
 * («•••• 7891»), then «bank · holder». Without a bank account, one line («Saldo a favor», «Sin destino»).
 */
export function destinationLines(destination: RefundDestination | null): { first: string; second: string | null } {
  if (!destination || destination.type === 'STORE_CREDIT') return { first: destinationLabel(destination), second: null }
  const owner = [destination.bankName, destination.holderName].filter((part): part is string => Boolean(part && part.trim()))
  return { first: `•••• ${destination.clabeLast4}`, second: owner.length ? owner.join(' · ') : null }
}

const CANCELED_VIA_LABELS: Record<RefundCanceledVia, string> = {
  BOT: 'WhatsApp',
  POS: 'POS',
  SYSTEM: 'Sistema',
}

/** Short channel label for the table and the badge. */
export function canceledViaLabel(via: RefundCanceledVia | null): string {
  return via ? CANCELED_VIA_LABELS[via] : '—'
}

const CANCELED_VIA_LONG: Record<RefundCanceledVia, string> = {
  BOT: 'Cancelada por el cliente (WhatsApp)',
  POS: 'Cancelada en el POS',
  SYSTEM: 'Cancelada por el sistema',
}

/** §3 labels for the detail. */
export function canceledViaLongLabel(via: RefundCanceledVia | null): string | null {
  return via ? CANCELED_VIA_LONG[via] : null
}

const DEDUCTION_LABELS: Record<RefundDeductionKind, string> = {
  SHIPPING: 'Envío pagado',
  PERCENT: 'Porcentaje de cancelación',
  MANUAL: 'Ajuste manual',
}

export function deductionKindLabel(kind: RefundDeductionKind): string {
  return DEDUCTION_LABELS[kind]
}

const HISTORY_LABELS: Record<RefundHistoryAction, string> = {
  CREATED: 'Creado',
  DEDUCTIONS_CHANGED: 'Deducciones cambiadas',
  DESTINATION_CHANGED: 'Destino cambiado',
  SETTLEMENT: 'Pago registrado',
  STORE_CREDITED: 'Abonado a saldo a favor',
  BANK_DETAILS_REVEALED: 'Vio la CLABE',
}

export function historyActionLabel(action: RefundHistoryAction): string {
  return HISTORY_LABELS[action]
}

const isRefundMethod = (value: string): value is PendingRefundMethod =>
  (PENDING_REFUND_METHODS as readonly string[]).includes(value)

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null

/** A history destination snapshot `{type, clabeLast4} | null` (T3 #8), masked: never the full CLABE. */
function snapshotDestination(snapshot: Record<string, unknown> | null): string {
  const destination = asRecord(snapshot?.destination)
  if (!destination) return 'Sin destino'
  if (destination.type === 'STORE_CREDIT') return 'Saldo a favor'
  return typeof destination.clabeLast4 === 'string' ? `•••• ${destination.clabeLast4}` : 'Transferencia'
}

/**
 * DEDUCTIONS_CHANGED `after.removed[]` `{kind, amountCents, percent, reason}` (doc 74 §5.4,
 * «Diferencias (T3)» #8): one line per removed item with its own reason, «Quitó Envío pagado:
 * Cortesía de envío». Empty for any other entry or without removed items; unknown kinds are skipped.
 */
export function historyRemovedLines(entry: RefundHistoryEntry): string[] {
  if (entry.action !== 'DEDUCTIONS_CHANGED') return []
  const removed = entry.after?.removed
  if (!Array.isArray(removed)) return []
  return removed.flatMap((raw) => {
    const item = asRecord(raw)
    if (!item || (item.kind !== 'SHIPPING' && item.kind !== 'PERCENT' && item.kind !== 'MANUAL')) return []
    const label = deductionLabel({ kind: item.kind, percent: typeof item.percent === 'number' ? item.percent : null })
    const reason = typeof item.reason === 'string' ? item.reason.trim() : ''
    return [reason ? `Quitó ${label}: ${reason}` : `Quitó ${label}`]
  })
}

/**
 * One history entry as a Spanish line (doc 74 §5.3 + «Diferencias (T3)» #8), from its before/after:
 * «Creado», «Deducciones cambiadas», «Destino cambiado: •••• 7891 → •••• 1234», «Pago registrado
 * $400.00 · Transferencia · SPEI 001…», «Vio la CLABE», «Abonado a saldo a favor» (T4). Who and when
 * are shown apart.
 */
export function historyEntryText(entry: RefundHistoryEntry): string {
  const label = historyActionLabel(entry.action)
  if (entry.action === 'DESTINATION_CHANGED') {
    return `${label}: ${snapshotDestination(entry.before)} → ${snapshotDestination(entry.after)}`
  }
  if (entry.action === 'SETTLEMENT') {
    const after = entry.after ?? {}
    const amount = typeof after.amountCents === 'number' ? formatCentsMXN(after.amountCents) : null
    const method = typeof after.method === 'string' && isRefundMethod(after.method) ? refundMethodLabel(after.method) : null
    const reference = typeof after.reference === 'string' && after.reference.trim() ? after.reference.trim() : null
    const parts = [amount, method, reference].filter((part): part is string => !!part)
    return parts.length ? `${label} ${parts.join(' · ')}` : label
  }
  // Doc 74 «Diferencias (T4)» 6: `after: {amountCents, movement, movementId, balanceAfterCents}`.
  if (entry.action === 'STORE_CREDITED' && typeof entry.after?.amountCents === 'number') {
    return `${label} ${formatCentsMXN(entry.after.amountCents)}`
  }
  return label
}

const STATUS_LABELS: Record<RefundStatus, string> = {
  PENDING: 'Pendiente',
  PARTIALLY_SETTLED: 'Parcial',
  SETTLED: 'Pagado',
}

export function refundStatusLabel(status: RefundStatus): string {
  return STATUS_LABELS[status]
}
