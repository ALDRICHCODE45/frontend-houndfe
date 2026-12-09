/**
 * bulk-selling T3 (S4, handoff 73 §10.2, §12.13, §12.15): a bulk transfer line takes kg with up to 3 decimals on the
 * wire (draft and receive), reads grams with quantityScale and its display texts, and counts as 1 in the totals.
 * Lines of other products keep integers and the same bodies.
 */
import { describe, expect, it, vi } from 'vitest'
import { transferProductsApi } from '../../api/transfer-products.api'
import { draftFromTransfer, draftIssues, exceedsAvailable, serializeDraft, totalPieces, withProduct, type DraftBuffer } from '../transfer-draft'
import { insufficientStockDetail, transferCommandMessage } from '../transfer-errors'
import { amountSummary, warningText } from '../transfer-presentation'
import { createReceiveRows, needsDestination, receivedOf, receiveSummary, rowResult, serializeReceive, withChoice } from '../transfer-receive'
import { transfer, transferLine } from '../../__tests__/fixtures'
import { http } from '@/core/shared/api/http'

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn() } }))

const bulkLine = transferLine({
  id: 'granel', productName: 'Croqueta granel', unit: 'KILOGRAMO', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500',
  availableAtSource: { quantity: 12400, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '12.400' },
})
const unitLine = transferLine({ id: 'arena', productName: 'Arena', quantity: 3, availableAtSource: { quantity: 9, quantityScale: 1, displayUnit: null, quantityDisplay: '9' } })
const draft = () => draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [unitLine, bulkLine] }))
const bulkProduct = { id: 'p-k', name: 'Croqueta granel', hasVariants: false, sku: null, available: 12400, availableDisplay: '12.400', bulk: { scale: 1000, unit: 'kg' as const } }

describe('transfer draft with a bulk line (§10.2)', () => {
  it('reads a saved bulk line in kg from its display text, never dividing grams', () => {
    const buffer = draft()
    expect(buffer.lines.map(row => [row.quantity, row.bulk])).toEqual([['3', null], ['0.500', { scale: 1000, unit: 'kg' }]])
  })
  it('sends the bulk quantity in kg and the unit quantity as the same integer', () => {
    const buffer = draft()
    buffer.lines[1]!.quantity = '0.75'
    expect(serializeDraft(buffer).lines).toEqual([
      { productId: 'p-arena', variantId: null, quantity: 3 },
      { productId: 'p-granel', variantId: null, quantity: 0.75 },
    ])
  })
  it('sends hand-picked lots of a bulk line back in kg (they come in grams)', () => {
    const buffer = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [{ ...bulkLine, requestedLots: [{ lotId: 'a', quantity: 300 }, { lotId: 'b', quantity: 200 }] }] }))
    expect(draftIssues({ ...buffer, destTenantId: 'x' })).toEqual([])
    expect(serializeDraft(buffer).lines[0]).toEqual({ productId: 'p-granel', variantId: null, quantity: 0.5, lots: [{ lotId: 'a', quantity: 0.3 }, { lotId: 'b', quantity: 0.2 }] })
  })
  it('starts a picked bulk product empty, so the kg are typed, and seeds its availability in grams', () => {
    const row = withProduct(bulkProduct)
    expect(row).toMatchObject({ quantity: '', bulk: { scale: 1000, unit: 'kg' }, available: { quantity: 12400, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '12.400' } })
  })
  it.each(['1.2345', '-1', '0', 'abc', '7501234567893', ''])('rejects %j on a bulk line', value => {
    const buffer: DraftBuffer = { ...draft(), destTenantId: 'norte' }
    buffer.lines[1]!.quantity = value
    expect(draftIssues(buffer).some(issue => issue.path === '/lines/1/quantity')).toBe(true)
  })
  it('accepts 3 decimals on a bulk line but keeps integers only on a unit line', () => {
    const buffer: DraftBuffer = { ...draft(), destTenantId: 'norte' }
    buffer.lines[1]!.quantity = '0.125'
    buffer.lines[0]!.quantity = '1.5'
    expect(draftIssues(buffer)).toEqual([{ path: '/lines/0/quantity', message: 'Por ahora solo se envían cantidades enteras.' }])
  })
  it('compares a bulk line with what is available in grams', () => {
    const buffer = draft()
    buffer.lines[1]!.quantity = '12.5'
    expect(exceedsAvailable(buffer.lines[1]!)).toBe(true)
    buffer.lines[1]!.quantity = '12.4'
    expect(exceedsAvailable(buffer.lines[1]!)).toBe(false)
  })
  it('counts a bulk line as 1 in the total (§12.15)', () => {
    expect(totalPieces(draft())).toBe(4)
  })
})

describe('amount summary of a transfer', () => {
  it('writes pieces apart from the kg of a bulk line', () => {
    expect(amountSummary([unitLine, bulkLine])).toBe('3 piezas y 0.500 kg de Croqueta granel')
    expect(amountSummary([unitLine])).toBe('3 piezas')
    expect(amountSummary([bulkLine, { ...bulkLine, id: 'b2', productName: 'Alpiste' }])).toBe('2 productos a granel')
  })
})

describe('transfer product search keeps the bulk reading', () => {
  it('maps soldInBulk, quantityScale, displayUnit and availableToSellDisplay', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [
      { id: 'k', name: 'Croqueta granel', type: 'PRODUCT', hasVariants: false, useStock: true, availableToSell: 12400, availableToSellDisplay: '12.400', soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' },
      { id: 'u', name: 'Arena', type: 'PRODUCT', hasVariants: false, useStock: true, availableToSell: 9 },
    ] })
    const [bulk, unit] = await transferProductsApi.list({ search: 'x', page: 1, limit: 25 })
    expect(bulk).toMatchObject({ available: 12400, availableDisplay: '12.400', bulk: { scale: 1000, unit: 'kg' } })
    expect(unit).toMatchObject({ available: 9, availableDisplay: null, bulk: null })
  })
})

describe('receive a bulk line (§10.2)', () => {
  const sent = transfer({ lines: [unitLine, bulkLine], status: 'SENT' })
  const preview = {
    copyPolicy: 'ASK' as const,
    lines: [
      { lineId: 'arena', quantity: 3, proposal: { mode: 'MATCH' as const, matchedBy: 'SKU' as const, productId: 'd-arena', variantId: null, productName: 'Arena', variantName: null }, lots: [], untrackedQuantity: 3, warnings: [] },
      { lineId: 'granel', quantity: 500, quantityScale: 1000, displayUnit: 'kg' as const, quantityDisplay: '0.500', proposal: { mode: 'MATCH' as const, matchedBy: 'BARCODE' as const, productId: 'd-granel', variantId: null, productName: 'Croqueta granel', variantName: null }, lots: [], untrackedQuantity: 500, warnings: [] },
    ],
  }
  it('starts at the kg sent (display text) and reads the typed kg in grams', () => {
    const rows = createReceiveRows(sent, preview)
    expect(rows.map(row => [row.quantity, row.sent, row.bulk])).toEqual([['3', 3, null], ['0.500', 500, { scale: 1000, unit: 'kg' }]])
    expect(receivedOf({ ...rows[1]!, quantity: '0.4' })).toBe(400)
    expect(receivedOf({ ...rows[1]!, quantity: '0' })).toBe(0)
    expect(receivedOf({ ...rows[1]!, quantity: '0.4567' })).toBeNull()
    expect(receivedOf({ ...rows[0]!, quantity: '1.5' })).toBeNull()
  })
  it('sends receivedQuantity in kg for the bulk line and the same integer for the unit line', () => {
    const rows = createReceiveRows(sent, preview)
    rows[1] = { ...rows[1]!, quantity: '0.45' }
    expect(serializeReceive(rows, 2).lines).toEqual([
      { lineId: 'arena', receivedQuantity: 3, destination: { mode: 'MATCH', productId: 'd-arena', variantId: null } },
      { lineId: 'granel', receivedQuantity: 0.45, destination: { mode: 'MATCH', productId: 'd-granel', variantId: null } },
    ])
  })
  it('writes the result of a bulk line in kg and counts it as 1 in the summary', () => {
    const rows = createReceiveRows(sent, preview)
    expect(rowResult({ ...rows[1]!, quantity: '0.4' }).label).toBe('Faltan 0.100 kg')
    expect(rowResult({ ...rows[1]!, quantity: '0' }).label).toBe('No llegó · faltan 0.500 kg')
    expect(rowResult({ ...rows[1]!, quantity: '0.6', note: 'x' }).label).toBe('Sobran 0.100 kg')
    expect(receiveSummary(rows)).toMatchObject({ units: 4, missingPieces: 0 })
  })
  it('asks for another product when the destination has another scale (DESTINATION_SCALE_MISMATCH)', () => {
    const mismatch = { ...preview, lines: [preview.lines[0]!, { ...preview.lines[1]!, warnings: ['DESTINATION_SCALE_MISMATCH'] }] }
    const rows = createReceiveRows(sent, mismatch)
    expect(rows[1]!.choice).toBeNull()
    expect(needsDestination(rows[1]!)).toBe(true)
    expect(needsDestination(withChoice(rows[1]!, 'MATCH'))).toBe(true)
    expect(warningText('DESTINATION_SCALE_MISMATCH')).toBe('Aquí este producto se maneja con otra unidad (a granel contra piezas) y no puede recibir este renglón. Elige otro producto o pide que lo conviertan.')
  })
  it('refuses a picked product with another scale', () => {
    const rows = createReceiveRows(sent, preview)
    const picked = { ...withChoice(rows[1]!, 'PICK'), pick: { productId: 'x', variantId: null, name: 'Croqueta en piezas', hasVariants: false, quantityScale: 1 } }
    expect(needsDestination(picked)).toBe(true)
    expect(needsDestination({ ...picked, pick: { ...picked.pick, quantityScale: 1000 } })).toBe(false)
  })
})

describe('errors of a bulk transfer', () => {
  const error = (data: Record<string, unknown>) => ({ response: { status: 409, data } })
  it('explains TRANSFER_SCALE_MISMATCH and points to «Elegir otro producto»', () => {
    expect(transferCommandMessage(error({ error: 'TRANSFER_SCALE_MISMATCH' }), false, 'receive'))
      .toBe('Un producto de esta sucursal se maneja con otra unidad (a granel contra piezas) y no puede recibir uno de los renglones. Revisa dónde se guarda cada producto a granel y elige otro con «Elegir otro producto», o pide que conviertan el producto. No se recibió nada.')
  })
  it('writes the shortages of a bulk line in kg (they come in grams)', () => {
    const [notice] = insufficientStockDetail(error({ error: 'TRANSFER_INSUFFICIENT_STOCK', details: { shortages: [{ lineId: 'granel', productId: 'p', variantId: null, lotId: null, required: 600, available: 500 }] } }), [bulkLine])
    expect(notice).toMatchObject({ lineId: 'granel', text: 'Croqueta granel: envías 0.600 kg y hay 0.500 kg disponibles', availableText: '0.500 kg' })
  })
})
