/**
 * bulk-selling T3 contract update (handoff 71 §3.2, §4.2, §9, §11; 73 §10.2): TRANSFER_SCALE_MISMATCH names every
 * failing line in details.mismatches, TRANSFER_INSUFFICIENT_STOCK shortages carry their scale and display texts, and
 * requestedLots carry quantityDisplay. The front end prefers those fields over its own helper.
 */
import { describe, expect, it } from 'vitest'
import { draftFromTransfer, draftIssues, serializeDraft } from '../transfer-draft'
import { insufficientStockDetail, scaleMismatchDetail } from '../transfer-errors'
import { createReceiveRows, needsDestination, receiveBlockers, withChoice, withScaleMismatches } from '../transfer-receive'
import { transfer, transferLine } from '../../__tests__/fixtures'

const httpError = (error: string, details: Record<string, unknown>) => ({ response: { status: 409, data: { statusCode: 409, error, details } } })
const bulk = transferLine({ id: 'granel', productName: 'Croqueta granel', unit: 'KILOGRAMO', quantity: 800, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.800' })
const unit = transferLine({ id: 'arena', productName: 'Arena', quantity: 3 })

describe('details.mismatches of TRANSFER_SCALE_MISMATCH (§9)', () => {
  const error = httpError('TRANSFER_SCALE_MISMATCH', { mismatches: [
    { lineId: 'granel', productId: 'p-granel', variantId: null, destinationProductId: 'd-piezas', quantityScale: 1000, productQuantityScale: 1 },
    { lineId: 'nope', productId: 'x' },
  ] })
  it('reads every well-formed mismatch', () => {
    expect(scaleMismatchDetail(error)).toEqual([{ lineId: 'granel', productId: 'p-granel', variantId: null, destinationProductId: 'd-piezas', quantityScale: 1000, productQuantityScale: 1 }])
    expect(scaleMismatchDetail(httpError('TRANSFER_INSUFFICIENT_STOCK', { shortages: [] }))).toEqual([])
    expect(scaleMismatchDetail(httpError('TRANSFER_SCALE_MISMATCH', {}))).toEqual([])
  })
  it('marks the failing receive rows by lineId and blocks them until another product is chosen', () => {
    const sent = transfer({ status: 'SENT', lines: [unit, bulk] })
    const rows = createReceiveRows(sent, { copyPolicy: 'ASK', lines: [
      { lineId: 'arena', quantity: 3, proposal: { mode: 'MATCH', matchedBy: 'SKU', productId: 'd-arena', variantId: null, productName: 'Arena', variantName: null }, lots: [], untrackedQuantity: 3, warnings: [] },
      { lineId: 'granel', quantity: 800, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.800', proposal: { mode: 'COPY', matchedBy: 'NONE', productId: null, variantId: null, productName: 'Croqueta granel', variantName: null }, lots: [], untrackedQuantity: 800, warnings: [] },
    ] }).map(row => row.lineId === 'granel' ? withChoice(row, 'COPY') : row)
    expect(needsDestination(rows[1]!)).toBe(false)
    const marked = withScaleMismatches(rows, scaleMismatchDetail(error))
    expect(marked[0]).toBe(rows[0])
    expect(marked[1]!.warnings).toEqual(['DESTINATION_SCALE_MISMATCH'])
    expect(marked[1]!.choice).toBeNull()
    expect(receiveBlockers(marked).map(blocker => blocker.text)).toEqual(['Elige dónde se guarda Croqueta granel'])
    // Marking twice adds the warning once.
    expect(withScaleMismatches(marked, scaleMismatchDetail(error))[1]!.warnings).toEqual(['DESTINATION_SCALE_MISMATCH'])
  })
  it('flags a picked product the server refused with its real scale', () => {
    const sent = transfer({ status: 'SENT', lines: [bulk] })
    const [row] = createReceiveRows(sent, { copyPolicy: 'ASK', lines: [{ lineId: 'granel', quantity: 800, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.800', proposal: { mode: 'COPY', matchedBy: 'NONE', productId: null, variantId: null, productName: 'Croqueta granel', variantName: null }, lots: [], untrackedQuantity: 800, warnings: [] }] })
    const picked = { ...withChoice(row!, 'PICK'), pick: { productId: 'd-piezas', variantId: null, name: 'Croqueta en piezas', hasVariants: false } }
    const [marked] = withScaleMismatches([picked], scaleMismatchDetail(error))
    expect(marked!.choice).toBe('PICK')
    expect(needsDestination(marked!)).toBe(true)
  })
  it('marks the draft lines that changed scale on send', () => {
    const buffer = { ...draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [unit, bulk] })), destTenantId: 'norte' }
    const sendError = httpError('TRANSFER_SCALE_MISMATCH', { mismatches: [{ lineId: 'granel', productId: 'p-granel', variantId: null, destinationProductId: null, quantityScale: 1000, productQuantityScale: 1 }] })
    expect(draftIssues(buffer, scaleMismatchDetail(sendError))).toEqual([{ path: '/lines/1/quantity', message: 'Este producto cambió de unidad desde que se armó el borrador (ahora se vende por pieza). Quítalo y vuelve a agregarlo.' }])
  })
})

describe('TRANSFER_INSUFFICIENT_STOCK shortages with display texts (§3.2)', () => {
  it('writes the server texts with their unit, even for a line without scale', () => {
    const error = httpError('TRANSFER_INSUFFICIENT_STOCK', { shortages: [{ lineId: 'old', productId: 'p', variantId: null, lotId: null, required: 800, available: 500, quantityScale: 1000, displayUnit: 'kg', requiredDisplay: '0.800', availableDisplay: '0.500' }] })
    const [notice] = insufficientStockDetail(error, [transferLine({ id: 'old', productName: 'Croqueta granel', quantity: 800 })])
    expect(notice).toMatchObject({ text: 'Croqueta granel: envías 0.800 kg y hay 0.500 kg disponibles', available: 500, availableText: '0.500 kg' })
  })
  it('keeps the integer text of a normal product', () => {
    const error = httpError('TRANSFER_INSUFFICIENT_STOCK', { shortages: [{ lineId: 'arena', productId: 'p', variantId: null, lotId: null, required: 3, available: 1, quantityScale: 1, displayUnit: null, requiredDisplay: '3', availableDisplay: '1' }] })
    expect(insufficientStockDetail(error, [unit])[0]).toMatchObject({ text: 'Arena: envías 3 y hay 1 disponible', availableText: '1' })
  })
})

describe('requestedLots with quantityDisplay (§4.2)', () => {
  it('sends the lots of a bulk line back in kg from their display text', () => {
    const buffer = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [{ ...bulk, requestedLots: [{ lotId: 'a', quantity: 500, quantityDisplay: '0.500' }, { lotId: 'b', quantity: 300, quantityDisplay: '0.300' }] }] }))
    expect(serializeDraft(buffer).lines[0]!.lots).toEqual([{ lotId: 'a', quantity: 0.5 }, { lotId: 'b', quantity: 0.3 }])
    expect(draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [bulk] })).lines[0]!.lots).toBeNull()
  })
})
