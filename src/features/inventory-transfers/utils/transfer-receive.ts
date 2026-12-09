import type { ChecklistBlocker, ChecklistSummary } from '@/features/procurement/receipts/utils/receipt-checklist'
import type { BranchTransfer, CopyPolicy, DestinationMode, ReceiveInput, ReceiveLineInput, ReceivePreviewLine, ReceiveProposal } from '../interfaces/transfer.types'
import type { Tone } from './transfer-presentation'
import { plural } from './plural'

// Handoff 71 §10 as a checklist (design 01): it starts as if everything arrived and the person adjusts what differs.
export interface PickedProduct { productId: string; variantId: string | null; name: string; variantName?: string | null; hasVariants: boolean }
export interface ReceiveRow {
  lineId: string
  name: string
  variantName: string | null
  sku: string | null
  sent: number
  /** «Llega ahora» as typed. */
  quantity: string
  note: string
  policy: CopyPolicy
  proposal: ReceiveProposal
  /** null = the person has to choose (ASK without a match). */
  choice: DestinationMode | null
  /** The person changed the proposal (AUTO then sends the destination explicitly). */
  touched: boolean
  pick: PickedProduct | null
  lots: ReceivePreviewLine['lots']
  untrackedQuantity: number
  warnings: string[]
}

export function createReceiveRows(transfer: BranchTransfer, preview: { copyPolicy: CopyPolicy; lines: ReceivePreviewLine[] }): ReceiveRow[] {
  const byId = new Map(transfer.lines.map(line => [line.id, line]))
  return preview.lines.map(entry => {
    const line = byId.get(entry.lineId)
    const matched = entry.proposal.mode === 'MATCH' && entry.proposal.productId !== null
    // ASK: a match is preselected (its reason is on screen); a product that does not exist here waits for a choice.
    // AUTO: the proposal applies as is, copy included.
    const choice: DestinationMode | null = matched ? 'MATCH' : preview.copyPolicy === 'AUTO' ? 'COPY' : null
    return {
      lineId: entry.lineId, name: line?.productName ?? entry.proposal.productName, variantName: line?.variantName ?? entry.proposal.variantName,
      sku: line?.sku ?? null, sent: entry.quantity, quantity: String(entry.quantity), note: '', policy: preview.copyPolicy,
      proposal: entry.proposal, choice, touched: false, pick: null, lots: entry.lots, untrackedQuantity: entry.untrackedQuantity, warnings: [...entry.warnings],
    }
  })
}

export function withChoice(row: ReceiveRow, choice: DestinationMode): ReceiveRow {
  return { ...row, choice, touched: true, pick: choice === 'PICK' ? row.pick : null }
}

export const rowName = (row: Pick<ReceiveRow, 'name' | 'variantName'>) => [row.name || 'el producto', row.variantName].filter(Boolean).join(' · ')
/** Integer ≥ 0 as typed, else null. */
export const receivedOf = (row: Pick<ReceiveRow, 'quantity'>): number | null => /^\s*\d+\s*$/.test(row.quantity) ? Number(row.quantity) : null

/**
 * Backend decision (handoff 71 follow-up): a line received as 0 needs no destination under ASK or AUTO; one sent for
 * it is ignored (no copy, no link, no TRANSFER_IN, no cost change) and everything sent becomes shortage. Kept in one
 * place so the rule is easy to change.
 */
export const arrivesNothing = (row: Pick<ReceiveRow, 'quantity'>) => receivedOf(row) === 0

export function needsDestination(row: ReceiveRow): boolean {
  if (arrivesNothing(row)) return false
  if (row.choice === null) return true
  if (row.choice === 'MATCH') return !row.proposal.productId
  if (row.choice === 'PICK') return !row.pick || (row.pick.hasVariants && !row.pick.variantId)
  return false
}
export function noteMissing(row: ReceiveRow): boolean {
  const received = receivedOf(row)
  if (received === null || received <= row.sent) return false
  const length = [...row.note.trim()].length
  return length < 1 || length > 500
}

export interface RowResult { kind: 'complete' | 'short' | 'missing' | 'over' | 'invalid'; label: string; tone: Tone; diff: number }
export function rowResult(row: ReceiveRow): RowResult {
  const received = receivedOf(row)
  if (received === null) return { kind: 'invalid', label: 'Revisa la cantidad', tone: 'danger', diff: 0 }
  if (received === 0) return { kind: 'missing', label: `No llegó · ${plural(row.sent, 'falta', 'faltan')} ${row.sent}`, tone: 'warning', diff: row.sent }
  if (received < row.sent) return { kind: 'short', label: `Falta ${row.sent - received}`, tone: 'warning', diff: row.sent - received }
  if (received > row.sent) return { kind: 'over', label: `Sobra ${received - row.sent}${noteMissing(row) ? ' · falta nota' : ''}`, tone: 'warning', diff: received - row.sent }
  return { kind: 'complete', label: 'Completo', tone: 'success', diff: 0 }
}
export const needsAttention = (row: ReceiveRow) => rowResult(row).kind !== 'complete' || needsDestination(row) || row.warnings.length > 0

/** Reused ChecklistBlocker shape of «Recibir mercancía»: `field` says what the link focuses. */
export function receiveBlockers(rows: readonly ReceiveRow[]): ChecklistBlocker[] {
  const blockers: ChecklistBlocker[] = []
  rows.forEach((row, index) => {
    if (needsDestination(row)) blockers.push({ key: `dest-${row.lineId}`, index, target: 'line', field: 'invalid', text: `Elige dónde se guarda ${rowName(row)}` })
  })
  rows.forEach((row, index) => {
    if (receivedOf(row) === null) blockers.push({ key: `quantity-${row.lineId}`, index, target: 'line', field: 'quantity', text: `Corrige la cantidad de ${rowName(row)}: solo números enteros` })
    else if (noteMissing(row)) blockers.push({ key: `note-${row.lineId}`, index, target: 'line', field: 'note', text: `Escribe la nota del sobrante de ${rowName(row)}` })
  })
  return blockers
}

export interface ReceiveSummary extends ChecklistSummary { missingPieces: number; extraPieces: number }
export function receiveSummary(rows: readonly ReceiveRow[]): ReceiveSummary {
  const results = rows.map(rowResult)
  return {
    missingPieces: results.reduce((sum, result) => sum + (result.kind === 'short' || result.kind === 'missing' ? result.diff : 0), 0),
    extraPieces: results.reduce((sum, result) => sum + (result.kind === 'over' ? result.diff : 0), 0),
    total: rows.length,
    complete: rows.filter((row, index) => results[index]!.kind === 'complete' && !needsDestination(row)).length,
    short: results.filter(result => result.kind === 'short' || result.kind === 'missing').length,
    over: results.filter(result => result.kind === 'over').length,
    costChanges: 0,
    units: rows.reduce((sum, row) => sum + (receivedOf(row) ?? 0), 0),
    blockers: receiveBlockers(rows),
  }
}

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
/** Design 01 «Escanea o busca para sumar 1»: the row whose SKU, or name, matches what was scanned or typed. */
export function scanRow(rows: readonly ReceiveRow[], text: string): number {
  const term = fold(text)
  if (term.length < 2) return -1
  const bySku = rows.findIndex(row => row.sku !== null && fold(row.sku) === term)
  if (bySku >= 0) return bySku
  const exact = rows.findIndex(row => fold(rowName(row)) === term || fold(row.name) === term)
  if (exact >= 0) return exact
  const partial = rows.map((row, index) => ({ row, index })).filter(({ row }) => fold(rowName(row)).includes(term))
  return partial.length === 1 ? partial[0]!.index : -1
}

export function serializeReceive(rows: readonly ReceiveRow[], expectedVersion: number): ReceiveInput {
  return {
    expectedVersion,
    lines: rows.map(row => {
      const received = receivedOf(row) ?? 0
      const line: ReceiveLineInput = { lineId: row.lineId, receivedQuantity: received }
      if (received > row.sent) line.surplusNote = row.note.trim()
      // §10.2: ASK requires every destination; AUTO applies the proposal to the rows the person left alone.
      // A line that did not arrive never carries one (arrivesNothing).
      if (!arrivesNothing(row) && (row.policy === 'ASK' || row.touched)) {
        if (row.choice === 'MATCH') line.destination = { mode: 'MATCH', productId: row.proposal.productId, variantId: row.proposal.variantId }
        else if (row.choice === 'COPY') line.destination = { mode: 'COPY' }
        else if (row.choice === 'PICK' && row.pick) line.destination = { mode: 'PICK', productId: row.pick.productId, variantId: row.pick.variantId }
      }
      return line
    }),
  }
}
