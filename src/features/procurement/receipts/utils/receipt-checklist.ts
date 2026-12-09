import type { CatalogCost } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import type { OrderLine } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import type { CostPolicy } from '../interfaces/goods-receipt.types'
import type { BulkScale } from '@/features/POS/products/utils/bulk'
import { emptyLot, lineAmountText, lineQuantity, lotsEnabled, overReceiptOf, type OverReceiptSettings, type ReceiptBuffer, type ReceiptIssue, type ReceiptLineBuffer } from './receipt-form'

// The checklist view of a receipt (design 01): every order line starts at what is pending and the person only
// adjusts what arrived differently. An order line left at 0 «no llegó»: it stays on screen but never reaches the
// body, exactly as removing the line did before; the body of every arriving line is unchanged.

/** A zero as typed: «», «0»; on a bulk line also «0.000» or «0,0». */
const isZeroText = (text: string, bulk: boolean) => bulk ? /^\s*0*(?:[.,]0*)?\s*$/.test(text) : /^0*$/.test(text)
/** An order line at 0 (or emptied) is not arriving. Lines outside the order always need a quantity. */
export function isNotArriving(line: Pick<ReceiptLineBuffer, 'orderLineId' | 'quantity'> & { bulk?: BulkScale | null }): boolean {
  return line.orderLineId !== null && isZeroText(line.quantity, Boolean(line.bulk))
}
/** What the stepper counts from: the typed integer (grams on a bulk line), or 0 while empty or not valid. */
export const arrivingOf = (line: Pick<ReceiptLineBuffer, 'quantity'> & { bulk?: BulkScale | null }): number => lineQuantity(line) ?? 0
/**
 * The quantity after the stepper or a scan moves it by `by`, never below `min`. A bulk line is weighed, not counted:
 * its kg stay as typed (stepping would write grams as kg text).
 */
export function stepQuantity(line: Pick<ReceiptLineBuffer, 'quantity'> & { bulk?: BulkScale | null }, by: number, min = 0): string {
  if (line.bulk) return line.quantity
  return String(Math.max(min, arrivingOf(line) + by))
}

/**
 * The buffer as it is submitted: without the order lines that did not arrive. `indexes[n]` is the position in the
 * full buffer of submitted line n, so validation paths can be read back onto the rows on screen.
 */
export function arrivingBuffer(buffer: ReceiptBuffer): { buffer: ReceiptBuffer; indexes: number[] } {
  const indexes: number[] = []
  buffer.lines.forEach((line, index) => { if (!isNotArriving(line)) indexes.push(index) })
  return { buffer: { ...buffer, lines: indexes.map(index => buffer.lines[index]!) }, indexes }
}
/** Moves `/lines/<n>` paths of the submitted buffer back to the rows on screen. */
export function onScreenIssues(issues: readonly ReceiptIssue[], indexes: readonly number[], lineCount: number): ReceiptIssue[] {
  return issues.map(issue => {
    if (issue.path === '/lines' && lineCount > 0) return { path: issue.path, message: 'Todos los productos están en cero: indica cuántas piezas llegaron.' }
    const match = /^\/lines\/(\d+)(.*)$/.exec(issue.path)
    return match ? { path: `/lines/${indexes[Number(match[1])] ?? match[1]}${match[2]}`, message: issue.message } : issue
  })
}

/**
 * Whether «Agregar renglón de la orden» may offer this order line. Closing with shortfall cancelled what was pending
 * (the supplier will not deliver it), so a line with anything closed and nothing pending is never offered again,
 * whatever the over-receipt policy (report N4). A line received in full, with nothing closed, can still take more under
 * the branch policy, which the line itself enforces.
 */
export function offersOrderLine(line: Pick<OrderLine, 'pendingQuantity' | 'closedQuantity'>): boolean {
  const amount = (value: string | null | undefined) => Number(value ?? 0) || 0
  return !(amount(line.pendingQuantity) === 0 && amount(line.closedQuantity) > 0)
}

/** A line with lots whose lot number or expiry is still missing (only while it arrives). */
export function lotsIncomplete(line: ReceiptLineBuffer): boolean {
  if (!lotsEnabled(line) || isNotArriving(line)) return false
  return !line.lots.length || line.lots.some(lot => !lot.lotNumber.trim() || !lot.expirationDate)
}
/** A product with lots starts with one lot for the whole quantity, so its number and expiry show at once. */
export function withStarterLot(line: ReceiptLineBuffer): ReceiptLineBuffer {
  if (!lotsEnabled(line) || line.lots.length) return line
  return { ...line, lots: [emptyLot(isNotArriving(line) ? '' : line.quantity)] }
}
/** A new quantity; a single lot follows it (several lots are split by hand and must add up). */
export function withQuantity(line: ReceiptLineBuffer, quantity: string): ReceiptLineBuffer {
  const lots = line.lots.length === 1 ? [{ ...line.lots[0]!, quantity: isZeroText(quantity, Boolean(line.bulk)) ? '' : quantity }] : line.lots
  return { ...line, quantity, lots }
}

export type LineTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'
export type LineStatusKind = 'complete' | 'missing' | 'short' | 'over' | 'lot' | 'invalid' | 'idle' | 'outside'
export interface LineStatus { kind: LineStatusKind; tone: LineTone; label: string }
const plural = (word: string, count: number) => `${word}${count === 1 ? '' : 'n'} ${count}`
/** «Falta 1» / «Faltan 2» in pieces; always plural with the kg of a bulk line: «Faltan 0.250 kg». */
const amountLabel = (line: ReceiptLineBuffer, word: string, value: number) => line.bulk ? `${word}n ${lineAmountText(line, value)}` : plural(word, value)

export interface LineStatusOptions {
  // The receipt belongs to a purchase order; a direct purchase has no «Fuera de la orden» (report N1).
  withOrder?: boolean
  // The person already tried to register: an empty quantity stays neutral until then (report N2).
  attempted?: boolean
}
/** The «Resultado» column: how this receipt leaves the line. */
export function lineStatus(line: ReceiptLineBuffer, settings: OverReceiptSettings | null, { withOrder = true, attempted = true }: LineStatusOptions = {}): LineStatus {
  const quantity = lineQuantity(line)
  if (!isNotArriving(line) && quantity === null) {
    if (line.quantity) return { kind: 'invalid', tone: 'danger', label: 'Cantidad no válida' }
    return attempted ? { kind: 'invalid', tone: 'danger', label: 'Falta cantidad' } : { kind: 'invalid', tone: 'neutral', label: 'Sin cantidad' }
  }
  const lot: LineStatus = { kind: 'lot', tone: 'warning', label: 'Falta lote' }
  if (line.orderLineId === null) {
    if (lotsIncomplete(line)) return lot
    return withOrder ? { kind: 'outside', tone: 'info', label: 'Fuera de la orden' } : { kind: 'outside', tone: 'success', label: 'Listo' }
  }
  const pending = line.pendingQuantity ?? 0
  const now = quantity ?? 0
  if (now === 0) return pending > 0 ? { kind: 'missing', tone: 'warning', label: `No llegó · ${amountLabel(line, 'falta', pending)}` } : { kind: 'idle', tone: 'neutral', label: 'Sin pendiente' }
  if (now < pending) return { kind: 'short', tone: 'warning', label: amountLabel(line, 'Falta', pending - now) }
  if (now > pending) {
    const over = overReceiptOf(line, settings)
    const refused = over.kind === 'blocked' || over.kind === 'exceeded'
    const noteMissing = over.kind === 'note' && !line.overReceiptNote.trim()
    return { kind: 'over', tone: refused ? 'danger' : 'warning', label: `${amountLabel(line, 'Sobra', now - pending)}${noteMissing ? ' · nota' : ''}` }
  }
  return lotsIncomplete(line) ? lot : { kind: 'complete', tone: 'success', label: 'Completo' }
}
export const isComplete = (status: LineStatus) => status.kind === 'complete' || status.kind === 'outside'

/** The policy that will apply to the line: its own, the receipt's, the branch default, or '' when unknown. */
export function effectivePolicy(line: ReceiptLineBuffer, buffer: Pick<ReceiptBuffer, 'costPolicy'>, branchDefault: CostPolicy | null | undefined): CostPolicy | '' {
  return line.costPolicy || buffer.costPolicy || branchDefault || ''
}

/**
 * The cost this receipt brings against the product's current catalog cost (D30 current-cost read). Only costs on
 * the same tax basis are compared. `change` is a cost that replaces the current one (last cost, or the branch
 * default when it is unknown); `average` blends it; `keep` leaves it.
 */
export interface CostChange { kind: 'unknown' | 'same' | 'basis' | 'change' | 'average' | 'keep'; current: CatalogCost | null; percent: number | null }
const AMOUNT = /^\d+(\.\d+)?$/
export function costChangeOf(line: ReceiptLineBuffer, current: CatalogCost | null | undefined, policy: CostPolicy | ''): CostChange {
  if (!current || !AMOUNT.test(line.amount) || !line.taxBasis || !AMOUNT.test(current.amount)) return { kind: 'unknown', current: current ?? null, percent: null }
  if (current.taxBasis !== line.taxBasis) return { kind: 'basis', current, percent: null }
  const before = Number(current.amount)
  const after = Number(line.amount)
  if (before === after) return { kind: 'same', current, percent: null }
  const percent = before > 0 ? ((after - before) / before) * 100 : null
  if (policy === 'KEEP') return { kind: 'keep', current, percent }
  return { kind: policy === 'WEIGHTED_AVERAGE' ? 'average' : 'change', current, percent }
}
export const costMoves = (change: CostChange) => change.kind === 'change' || change.kind === 'average'
/** «(−85.5 %)», with a real minus sign. */
export function percentText(percent: number | null): string {
  if (percent === null) return ''
  const rounded = Math.abs(percent).toFixed(1)
  return `(${percent < 0 ? '−' : '+'}${rounded} %)`
}

/** Case- and accent-insensitive text for matching a scan or a search against product names. */
export const normalizeText = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
/** The row a scanned or typed text names: an exact name first, then the first name that contains it; -1 when none. */
export function scanMatch(lines: readonly Pick<ReceiptLineBuffer, 'name' | 'variantName'>[], query: string): number {
  const text = normalizeText(query)
  if (!text) return -1
  const names = lines.map(line => normalizeText([line.name, line.variantName].filter(Boolean).join(' ')))
  const exact = lines.findIndex((line, index) => names[index] === text || normalizeText(line.name) === text)
  return exact >= 0 ? exact : names.findIndex(name => name.includes(text))
}

// `field` says what to focus on the row: the first missing lot field, the over-receipt note, the quantity or any invalid field.
export interface ChecklistBlocker { key: string; index: number | null; target: 'line' | 'payment' | 'supplier'; field?: 'lot' | 'note' | 'quantity' | 'invalid'; text: string }
// `units` adds pieces only; `bulk` counts the arriving bulk lines (kg are never added to pieces, handoff 73 §12.15).
export interface ChecklistSummary { total: number; complete: number; short: number; over: number; costChanges: number; units: number; bulk?: number; blockers: ChecklistBlocker[] }
export interface SummaryInput {
  lines: readonly ReceiptLineBuffer[]
  statuses: readonly LineStatus[]
  costChanges: readonly CostChange[]
  settings: OverReceiptSettings | null
  // Paths of the issues on screen; empty until the person tries to register.
  issuePaths: readonly string[]
}
const shortName = (line: ReceiptLineBuffer) => [line.name || 'el producto sin nombre', line.variantName].filter(Boolean).join(' · ')

/** The sticky footer: «N de M productos completos · Faltan piezas en X · Costo cambia en Y» and what blocks. */
export function checklistSummary({ lines, statuses, costChanges, settings, issuePaths }: SummaryInput): ChecklistSummary {
  const blockers: ChecklistBlocker[] = []
  let complete = 0, short = 0, over = 0, moves = 0, units = 0, bulk = 0
  lines.forEach((line, index) => {
    const status = statuses[index]!
    if (isComplete(status)) complete += 1
    if (status.kind === 'short' || status.kind === 'missing') short += 1
    if (status.kind === 'over') over += 1
    if (!isNotArriving(line)) {
      if (line.bulk) bulk += 1
      else units += arrivingOf(line)
      if (costMoves(costChanges[index]!)) moves += 1
    }
    const name = shortName(line)
    const overReceipt = overReceiptOf(line, settings)
    const reported = new Set<string>()
    const add = (text: string, field: ChecklistBlocker['field']) => { reported.add(text); blockers.push({ key: `${line.key}:${blockers.length}`, index, target: 'line', field, text }) }
    if (lotsIncomplete(line)) add(`Captura el lote de ${name}`, 'lot')
    if (overReceipt.kind === 'note' && !line.overReceiptNote.trim()) add(`Escribe la nota de ${name}`, 'note')
    if (overReceipt.kind === 'blocked' || overReceipt.kind === 'exceeded') add(`Ajusta la cantidad de ${name}`, 'quantity')
    if (!reported.size && issuePaths.some(path => path.startsWith(`/lines/${index}/`))) add(`Revisa ${name}`, 'invalid')
  })
  if (issuePaths.includes('/supplierId')) blockers.unshift({ key: 'supplier', index: null, target: 'supplier', text: 'Elige el proveedor' })
  if (issuePaths.includes('/payment/status')) blockers.push({ key: 'payment', index: null, target: 'payment', text: 'Indica si está pagada o por pagar' })
  return { total: lines.length, complete, short, over, costChanges: moves, units, bulk, blockers }
}
