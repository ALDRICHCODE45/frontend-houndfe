import type { ChecklistBlocker, ChecklistSummary } from '@/features/procurement/receipts/utils/receipt-checklist'
import { bulkScaleOf, parseBulkQuantity, quantityText, scaledQuantityText, type BulkScale } from '@/features/POS/products/utils/bulk'
import type { BranchTransfer, CopyPolicy, DestinationMode, ReceiveInput, ReceiveLineInput, ReceivePreviewLine, ReceiveProposal, TransferScaleMismatch } from '../interfaces/transfer.types'
import type { Tone } from './transfer-presentation'
import { plural } from './plural'

// Handoff 71 §10 as a checklist (design 01): it starts as if everything arrived and the person adjusts what differs.
// `quantityScale` of the picked product (handoff 73 §10.2): one with another scale cannot receive the line.
export interface PickedProduct { productId: string; variantId: string | null; name: string; variantName?: string | null; hasVariants: boolean; quantityScale?: number }
export interface ReceiveRow {
  lineId: string
  name: string
  variantName: string | null
  sku: string | null
  /** What was sent, in base units (grams on a bulk line). */
  sent: number
  /** Handoff 73 §10.2: a bulk line is received in kg / l (typed with up to 3 decimals); null = whole units. */
  bulk: BulkScale | null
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
    const bulk = bulkScaleOf({ quantityScale: entry.quantityScale ?? line?.quantityScale, displayUnit: entry.displayUnit ?? line?.displayUnit, unit: line?.unit })
    // §10.2: a proposed product with another scale cannot receive the line; it waits for another choice.
    const mismatch = entry.warnings.includes('DESTINATION_SCALE_MISMATCH')
    const matched = entry.proposal.mode === 'MATCH' && entry.proposal.productId !== null && !mismatch
    // ASK: a match is preselected (its reason is on screen); a product that does not exist here waits for a choice.
    // AUTO: the proposal applies as is, copy included.
    // §10.2: a mismatched proposal waits for another product under every policy (AUTO would otherwise apply it, or a
    // copy that lands in that same product, and the server answers TRANSFER_SCALE_MISMATCH).
    const choice: DestinationMode | null = mismatch ? null : matched ? 'MATCH' : preview.copyPolicy === 'AUTO' ? 'COPY' : null
    return {
      lineId: entry.lineId, name: line?.productName ?? entry.proposal.productName, variantName: line?.variantName ?? entry.proposal.variantName,
      sku: line?.sku ?? null, sent: entry.quantity, bulk, note: '', policy: preview.copyPolicy,
      // A bulk line starts at the kg sent, from the server text (grams are never divided here).
      quantity: bulk ? entry.quantityDisplay ?? scaledQuantityText(entry.quantity, bulk.scale, null) : String(entry.quantity),
      proposal: entry.proposal, choice, touched: false, pick: null, lots: entry.lots, untrackedQuantity: entry.untrackedQuantity, warnings: [...entry.warnings],
    }
  })
}

/**
 * §9 / handoff 73 §10.2: marks the rows TRANSFER_SCALE_MISMATCH named. A refused proposal or copy waits for another
 * product (only PICK of the right scale works); a refused pick keeps the choice but learns the product's real scale, so
 * it stays blocked until another product is chosen. Rows not named are returned unchanged.
 */
export function withScaleMismatches(rows: readonly ReceiveRow[], mismatches: readonly TransferScaleMismatch[]): ReceiveRow[] {
  return rows.map(row => {
    const mismatch = mismatches.find(item => item.lineId === row.lineId)
    if (!mismatch) return row
    const warnings = row.warnings.includes('DESTINATION_SCALE_MISMATCH') ? row.warnings : [...row.warnings, 'DESTINATION_SCALE_MISMATCH']
    if (row.choice === 'PICK' && row.pick && (mismatch.destinationProductId === null || mismatch.destinationProductId === row.pick.productId)) {
      return { ...row, warnings, pick: { ...row.pick, quantityScale: mismatch.productQuantityScale } }
    }
    return { ...row, warnings, choice: null, touched: true, pick: null }
  })
}

export function withChoice(row: ReceiveRow, choice: DestinationMode): ReceiveRow {
  return { ...row, choice, touched: true, pick: choice === 'PICK' ? row.pick : null }
}

export const rowName = (row: Pick<ReceiveRow, 'name' | 'variantName'>) => [row.name || 'el producto', row.variantName].filter(Boolean).join(' · ')
/** Integer ≥ 0 as typed (grams of the kg typed on a bulk line, up to 3 decimals), else null. */
export function receivedOf(row: Pick<ReceiveRow, 'quantity'> & { bulk?: BulkScale | null }): number | null {
  if (!row.bulk) return /^\s*\d+\s*$/.test(row.quantity) ? Number(row.quantity) : null
  const parsed = parseBulkQuantity(row.quantity, { allowZero: true, unit: row.bulk.unit })
  return parsed.ok ? parsed.base : null
}
/** «0.500 kg» for base units of a bulk row (the shared helper), the integer otherwise. */
export const rowAmountText = (row: Pick<ReceiveRow, 'bulk'>, value: number) => row.bulk ? quantityText({ value, scale: row.bulk.scale, unit: row.bulk.unit }) : String(value)
/** What goes in the field for an amount: «0.500» on a bulk row, «6» otherwise. */
export const rowInputText = (row: Pick<ReceiveRow, 'bulk'>, value: number) => row.bulk ? scaledQuantityText(value, row.bulk.scale, null) : String(value)
/** §10.2: the proposed product has another scale; only another product (PICK) of the right scale can receive it. */
export const scaleMismatch = (row: Pick<ReceiveRow, 'warnings'>) => row.warnings.includes('DESTINATION_SCALE_MISMATCH')
/** §10.2: the picked product has another scale than the line (grams never enter a product counted in pieces). */
export function pickScaleMismatch(row: ReceiveRow): boolean {
  const scale = row.pick?.quantityScale
  return scale !== undefined && scale !== (row.bulk?.scale ?? 1)
}

/**
 * Backend decision (handoff 71 follow-up): a line received as 0 needs no destination under ASK or AUTO; one sent for
 * it is ignored (no copy, no link, no TRANSFER_IN, no cost change) and everything sent becomes shortage. Kept in one
 * place so the rule is easy to change.
 */
export const arrivesNothing = (row: Pick<ReceiveRow, 'quantity'> & { bulk?: BulkScale | null }) => receivedOf(row) === 0

export function needsDestination(row: ReceiveRow): boolean {
  if (arrivesNothing(row)) return false
  if (row.choice === null) return true
  // A copy whose code already belongs to the mismatched product lands in it (§10.2): neither MATCH nor COPY works.
  if (scaleMismatch(row) && row.choice !== 'PICK') return true
  if (row.choice === 'MATCH') return !row.proposal.productId
  if (row.choice === 'PICK') return !row.pick || (row.pick.hasVariants && !row.pick.variantId) || pickScaleMismatch(row)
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
  // A bulk row writes kg, always in plural («Faltan 0.100 kg»).
  const kg = (value: number) => rowAmountText(row, value)
  if (received === null) return { kind: 'invalid', label: 'Revisa la cantidad', tone: 'danger', diff: 0 }
  if (received === 0) return { kind: 'missing', label: row.bulk ? `No llegó · faltan ${kg(row.sent)}` : `No llegó · ${plural(row.sent, 'falta', 'faltan')} ${row.sent}`, tone: 'warning', diff: row.sent }
  if (received < row.sent) return { kind: 'short', label: row.bulk ? `Faltan ${kg(row.sent - received)}` : `Falta ${row.sent - received}`, tone: 'warning', diff: row.sent - received }
  if (received > row.sent) return { kind: 'over', label: `${row.bulk ? `Sobran ${kg(received - row.sent)}` : `Sobra ${received - row.sent}`}${noteMissing(row) ? ' · falta nota' : ''}`, tone: 'warning', diff: received - row.sent }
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
    if (receivedOf(row) === null) blockers.push({ key: `quantity-${row.lineId}`, index, target: 'line', field: 'quantity', text: row.bulk ? `Corrige la cantidad de ${rowName(row)}: ${row.bulk.unit} con hasta 3 decimales` : `Corrige la cantidad de ${rowName(row)}: solo números enteros` })
    else if (noteMissing(row)) blockers.push({ key: `note-${row.lineId}`, index, target: 'line', field: 'note', text: `Escribe la nota del sobrante de ${rowName(row)}` })
  })
  return blockers
}

// Pieces only: the kg of a bulk row are never added to them (handoff 73 §12.15); a bulk row counts as 1 in `units`.
export interface ReceiveSummary extends ChecklistSummary { missingPieces: number; extraPieces: number }
export function receiveSummary(rows: readonly ReceiveRow[]): ReceiveSummary {
  const results = rows.map(rowResult)
  const pieces = (index: number, value: number) => rows[index]!.bulk ? 0 : value
  return {
    missingPieces: results.reduce((sum, result, index) => sum + (result.kind === 'short' || result.kind === 'missing' ? pieces(index, result.diff) : 0), 0),
    extraPieces: results.reduce((sum, result, index) => sum + (result.kind === 'over' ? pieces(index, result.diff) : 0), 0),
    total: rows.length,
    complete: rows.filter((row, index) => results[index]!.kind === 'complete' && !needsDestination(row)).length,
    short: results.filter(result => result.kind === 'short' || result.kind === 'missing').length,
    over: results.filter(result => result.kind === 'over').length,
    costChanges: 0,
    units: rows.reduce((sum, row) => sum + (row.bulk ? ((receivedOf(row) ?? 0) > 0 ? 1 : 0) : receivedOf(row) ?? 0), 0),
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
      // §10.2: kg on a bulk line (0.45), never grams; the same integer on every other line.
      const line: ReceiveLineInput = { lineId: row.lineId, receivedQuantity: row.bulk ? Number(scaledQuantityText(received, row.bulk.scale, null)) : received }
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
