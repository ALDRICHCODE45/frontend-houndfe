import type { BranchTransfer, MatchedBy, ShortageAction, TransferCostPolicy, TransferLine, TransferStatus } from '../interfaces/transfer.types'
import { bulkScaleOf, quantityText } from '@/features/POS/products/utils/bulk'
import { daysText, piecesText, plural } from './plural'

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export const statusLabels: Record<TransferStatus, string> = {
  DRAFT: 'Borrador', SENT: 'Enviado', RECEIVED: 'Recibido', RECEIVED_WITH_DIFFERENCES: 'Recibido con diferencias', CANCELLED: 'Cancelado',
}
// design/system.md StatusBadge: a draft is always neutral; a pending difference is warning, never danger.
export const statusTones: Record<TransferStatus, Tone> = {
  DRAFT: 'neutral', SENT: 'info', RECEIVED: 'success', RECEIVED_WITH_DIFFERENCES: 'warning', CANCELLED: 'neutral',
}
export const statusItems = (Object.keys(statusLabels) as TransferStatus[]).map(value => ({ label: statusLabels[value], value }))

const DAY = 86_400_000
const pieces = piecesText
export { piecesText }

/** Whole days since the transfer was sent (for «Lleva N días sin recibirse»). */
export function daysSinceSent(transfer: Pick<BranchTransfer, 'sentAt'>, now: Date): number {
  return transfer.sentAt ? Math.max(0, Math.floor((now.getTime() - new Date(transfer.sentAt).getTime()) / DAY)) : 0
}
/**
 * Pieces still waiting for the source to decide (shortages without resolution). The grams of a bulk line are never
 * pieces (handoff 73 §12.15): they are left out here and written apart by `pendingShortageText`.
 */
export function pendingShortage(transfer: Pick<BranchTransfer, 'lines'>): number {
  return transfer.lines.reduce((sum, line) => sum + (line.shortageResolution || isBulkLine(line) ? 0 : line.shortageQuantity ?? 0), 0)
}
export const unresolvedShortageLines = (transfer: Pick<BranchTransfer, 'lines'>): TransferLine[] =>
  transfer.lines.filter(line => (line.shortageQuantity ?? 0) > 0 && !line.shortageResolution)
/** What is still missing in words: «2 piezas», «2 piezas y 0.100 kg de Croqueta», «0.100 kg de Croqueta». */
export const pendingShortageText = (transfer: Pick<BranchTransfer, 'lines'>) =>
  amountSummary(unresolvedShortageLines(transfer), line => ({ value: line.shortageQuantity ?? 0, display: line.shortageQuantityDisplay }))

export interface NextStep { text: string; tone: 'warning' | 'muted'; icon: string | null }
/** Design 01 «Qué sigue»: what happens next, from the point of view of the branch that looks. */
export function nextStep(transfer: BranchTransfer, now: Date): NextStep {
  const outgoing = transfer.direction === 'OUTGOING'
  switch (transfer.status) {
    case 'DRAFT': return { text: 'Listo para enviar', tone: 'muted', icon: null }
    case 'SENT': {
      if (transfer.stale) {
        const days = daysSinceSent(transfer, now)
        return { text: `Lleva ${daysText(days)} sin recibirse`, tone: 'warning', icon: 'i-lucide-clock' }
      }
      return { text: outgoing ? `Por recibir en ${transfer.destination.name}` : 'Recíbelo cuando llegue', tone: 'muted', icon: null }
    }
    case 'RECEIVED_WITH_DIFFERENCES': {
      const missing = pendingShortage(transfer)
      if (unresolvedShortageLines(transfer).some(isBulkLine)) {
        const text = pendingShortageText(transfer)
        return { text: outgoing ? `Falta resolver ${text}` : `${transfer.source.name} resuelve lo que faltó: ${text}`, tone: 'warning', icon: null }
      }
      return { text: outgoing ? `Falta resolver ${pieces(missing)}` : `${transfer.source.name} resuelve ${pieces(missing)} ${plural(missing, 'faltante', 'faltantes')}`, tone: 'warning', icon: null }
    }
    case 'RECEIVED': return { text: 'Cerrado', tone: 'muted', icon: null }
    case 'CANCELLED': return { text: transfer.sentAt ? 'Envío cancelado · el stock regresó' : 'Borrador cancelado', tone: 'muted', icon: null }
  }
}

/**
 * Integration smoke L5: each branch numbers the transfers it sends (§3.1 folio), so «T1» of Norte and «T1» of Centro
 * are different transfers in the same list. The route under the folio tells them apart: «Sucursal Norte → Sucursal
 * Centro», source first, the same text for both branches.
 */
export const routeText = (transfer: Pick<BranchTransfer, 'source' | 'destination'>) => `${transfer.source.name} → ${transfer.destination.name}`
/** The folio button's name: «Traspaso T1 de Sucursal Norte a Sucursal Centro». */
export const folioLabel = (transfer: Pick<BranchTransfer, 'folio' | 'source' | 'destination'>) =>
  `Traspaso ${transfer.folio} de ${transfer.source.name} a ${transfer.destination.name}`

/** «De CEDIS» for the destination, «A IKAAN PETS» for the source. */
export function otherBranchText(transfer: Pick<BranchTransfer, 'direction' | 'source' | 'destination'>): string {
  return transfer.direction === 'INCOMING' ? `De ${transfer.source.name}` : `A ${transfer.destination.name}`
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const pad = (value: number) => String(value).padStart(2, '0')
export function shortDate(iso: string | null, now: Date): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  if (sameDay) return `hoy ${pad(date.getHours())}:${pad(date.getMinutes())}`
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${date.getFullYear() === now.getFullYear() ? '' : ` ${date.getFullYear()}`}`
}
export function dayText(iso: string | null): string {
  if (!iso) return '—'
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`
}
/** The date column: the last thing that happened. */
export function dateText(transfer: BranchTransfer, now: Date): string {
  switch (transfer.status) {
    case 'DRAFT': return `Creado ${shortDate(transfer.createdAt, now)}`
    case 'SENT': return `Enviado ${shortDate(transfer.sentAt, now)}`
    case 'RECEIVED':
    case 'RECEIVED_WITH_DIFFERENCES': return `Recibido ${shortDate(transfer.receivedAt, now)}`
    case 'CANCELLED': return `Cancelado ${shortDate(transfer.cancelledAt, now)}`
  }
}

/** §10.1 matchedBy, as design 01 «Se guarda en» explains it; LINK names its folio when the backend sends it. */
export function matchReason(matchedBy: MatchedBy, linkedFromFolio?: string | null): string {
  if (matchedBy === 'LINK' && linkedFromFolio) return `Vinculado en ${linkedFromFolio}`
  return { LINK: 'Vinculado en un traspaso anterior', BARCODE: 'Mismo código de barras', SKU: 'Mismo SKU', NONE: 'No existe en esta sucursal' }[matchedBy]
}

const WARNINGS: Record<string, string> = {
  DESTINATION_WITHOUT_LOTS: 'Aquí el producto no maneja lotes: todo entra sin lote.',
  LOT_EXPIRATION_DIFFERS: 'Un lote ya existía aquí con otra caducidad. Se sumó igual; revisa la caducidad de la caja.',
  COPY_CODE_DROPPED: 'La copia se creó sin código de barras o SKU: aquí ya lo usa otro producto. Revísalo en el producto.',
  // §4.2 / §12.20: a line received as 0 has no destination product; everything sent is shortage.
  NOT_RECEIVED: 'No llegó',
  // Handoff 73 §10.2 / §12.13: grams never enter a product counted in pieces (or the reverse).
  DESTINATION_SCALE_MISMATCH: 'Aquí este producto se maneja con otra unidad (a granel contra piezas) y no puede recibir este renglón. Elige otro producto o pide que lo conviertan.',
}
export function warningText(code: string): string {
  return WARNINGS[code] ?? `Aviso de la recepción: ${code}`
}

export const shortageActionLabels: Record<ShortageAction, string> = { RETURN_TO_SOURCE: 'Devuelto a su stock', WRITE_OFF: 'Dado de baja' }
export const costPolicyLabels: Record<TransferCostPolicy, string> = { LAST_COST: 'Último costo', WEIGHTED_AVERAGE: 'Promedio ponderado', KEEP: 'Mantener costo' }

export interface TransferStep { key: string; label: string; state: 'done' | 'current' | 'upcoming' | 'cancelled'; count: number }
/** design/system.md step strip; shows where the transfer stands, never navigation. */
export function transferSteps(transfer: Pick<BranchTransfer, 'status' | 'lines' | 'sentAt'>): TransferStep[] {
  const step = (key: string, label: string, state: TransferStep['state'], count = 0): TransferStep => ({ key, label, state, count })
  switch (transfer.status) {
    case 'DRAFT': return [step('build', 'Armar', 'current'), step('sent', 'Enviado', 'upcoming'), step('received', 'Recibido', 'upcoming'), step('closed', 'Cerrado', 'upcoming')]
    case 'SENT': return [step('created', 'Creado', 'done'), step('sent', 'Enviado', 'done'), step('receive', 'Recibir', 'current'), step('closed', 'Cerrado', 'upcoming')]
    case 'RECEIVED_WITH_DIFFERENCES':
      return [step('created', 'Creado', 'done'), step('sent', 'Enviado', 'done'), step('received', 'Recibido', 'done'), step('close', 'Cerrar', 'current', unresolvedShortageLines(transfer).length)]
    case 'RECEIVED': return [step('created', 'Creado', 'done'), step('sent', 'Enviado', 'done'), step('received', 'Recibido', 'done'), step('closed', 'Cerrado', 'done')]
    // Audit M11: a terminal neutral step, never a green «done».
    case 'CANCELLED': return [step('created', 'Creado', 'done'), ...(transfer.sentAt ? [step('sent', 'Enviado', 'done')] : []), step('cancelled', 'Cancelado', 'cancelled')]
  }
}

/** Audit A7: the phone header says the step in one line instead of the strip. */
export function stepSummary(transfer: Pick<BranchTransfer, 'status' | 'lines' | 'sentAt'>): string {
  if (transfer.status === 'RECEIVED') return 'Cerrado'
  if (transfer.status === 'CANCELLED') return 'Cancelado'
  const steps = transferSteps(transfer)
  const index = steps.findIndex(item => item.state === 'current')
  const current = steps[index]!
  return `Paso ${index + 1} de ${steps.length} · ${current.label}${current.count ? ` · ${current.count} ${plural(current.count, 'faltante', 'faltantes')}` : ''}`
}
/** Audit B10: when a received transfer closed (its last shortage resolution, or the receipt itself). */
export function closedAt(transfer: Pick<BranchTransfer, 'status' | 'receivedAt' | 'lines'>): string | null {
  if (transfer.status !== 'RECEIVED') return null
  const resolutions = transfer.lines.map(line => line.shortageResolution?.resolvedAt).filter((value): value is string => Boolean(value)).sort()
  return resolutions[resolutions.length - 1] ?? transfer.receivedAt
}

export const lineName = (line: Pick<TransferLine, 'productName' | 'variantName'>) => [line.productName || 'Sin nombre', line.variantName].filter(Boolean).join(' · ')

/**
 * «Se guardó en …» of a received line (§4.2, §11). Integration smoke M3/L2:
 * - a line received as 0 has no destination: «No llegó», even when an answer from before §12.20 still names the
 *   product chosen then;
 * - the same product (same name and variant) reads «Mismo producto» instead of repeating the name beside it;
 * - another product is named in full.
 */
export interface SavedIn { kind: 'none' | 'not-received' | 'same' | 'product'; text: string }
type ReceivedLine = Pick<TransferLine, 'productName' | 'variantName' | 'receivedQuantity' | 'warnings' | 'destinationProductName' | 'destinationVariantName'>
const arrivedNothing = (line: ReceivedLine) => line.warnings.includes('NOT_RECEIVED') || line.receivedQuantity === 0
export function savedIn(line: ReceivedLine): SavedIn {
  if (line.receivedQuantity === null && !line.warnings.includes('NOT_RECEIVED')) return { kind: 'none', text: '' }
  if (arrivedNothing(line)) return { kind: 'not-received', text: warningText('NOT_RECEIVED') }
  const name = [line.destinationProductName, line.destinationVariantName].filter(Boolean).join(' · ')
  if (!name) return { kind: 'none', text: '' }
  return name === lineName(line) ? { kind: 'same', text: 'Mismo producto' } : { kind: 'product', text: name }
}
/** The receive warnings of a line; a line received as 0 always carries NOT_RECEIVED (once), as §10.2 now answers. */
export function receiveWarnings(line: ReceivedLine): string[] {
  return arrivedNothing(line) && !line.warnings.includes('NOT_RECEIVED') ? [...line.warnings, 'NOT_RECEIVED'] : [...line.warnings]
}

// ── Bulk lines (handoff 73 §10.2) ───────────────────────────────────────────────────────────────────────────────
type ScaledLine = Pick<TransferLine, 'quantityScale' | 'displayUnit' | 'unit'>
/** A line in bulk (grams with quantityScale 1000); its figures read in kg. */
export const isBulkLine = (line: ScaledLine) => bulkScaleOf({ quantityScale: line.quantityScale, displayUnit: line.displayUnit, unit: line.unit }) !== null
/**
 * A figure of a line: «0.500 kg» from the server text on a bulk line (or the shared scale helper without it), the
 * plain integer on every other line.
 */
export function lineAmount(line: ScaledLine, value: number | null | undefined, display?: string | null): string {
  const scale = bulkScaleOf({ quantityScale: line.quantityScale, displayUnit: line.displayUnit, unit: line.unit })
  return scale ? quantityText({ value: value ?? 0, display, scale: scale.scale, unit: scale.unit }) : String(value ?? 0)
}
/**
 * What a transfer moves, in words: «3 piezas», «3 piezas y 0.500 kg de Croqueta granel», «2 productos a granel».
 * `amounts` picks the figure of each line (what was sent by default, or what arrived / is missing) with its text;
 * grams are never added to pieces (§12.15).
 */
export interface LineFigure { value: number; display?: string | null }
type SummaryLine = ScaledLine & Pick<TransferLine, 'quantity' | 'productName' | 'quantityDisplay'>
export function amountSummary<T extends SummaryLine>(lines: readonly T[], amounts: (line: T) => LineFigure = line => ({ value: line.quantity, display: line.quantityDisplay })): string {
  const bulk = lines.filter(isBulkLine)
  const pieces = lines.filter(line => !isBulkLine(line)).reduce((sum, line) => sum + amounts(line).value, 0)
  const only = bulk.length === 1 ? amounts(bulk[0]!) : null
  const kg = only ? `${lineAmount(bulk[0]!, only.value, only.display)} de ${bulk[0]!.productName}` : bulk.length ? `${bulk.length} productos a granel` : ''
  return [bulk.length < lines.length ? piecesText(pieces) : '', kg].filter(Boolean).join(' y ')
}

/**
 * The list's amount cell: the piece count when every line is in pieces, otherwise the pieces and the
 * kg in words (§12.15 counts a bulk line as 1 in `totalQuantity`, which is no amount to show).
 */
export function listAmount(transfer: Pick<BranchTransfer, 'lines' | 'totalQuantity'>): { figure: string | null; text: string | null } {
  if (!transfer.lines.some(isBulkLine)) return { figure: String(transfer.totalQuantity), text: null }
  return { figure: null, text: amountSummary(transfer.lines) }
}
