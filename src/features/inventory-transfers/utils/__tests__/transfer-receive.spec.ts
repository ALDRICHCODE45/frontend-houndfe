import { describe, expect, it } from 'vitest'
import { createReceiveRows, needsAttention, needsDestination, noteMissing, receiveBlockers, receiveSummary, rowResult, scanRow, serializeReceive, withChoice } from '../transfer-receive'
import { preview, transfer } from '../../__tests__/fixtures'

const rowsFor = (policy: 'ASK' | 'AUTO') => createReceiveRows(transfer(), preview(policy))
const byId = (rows: ReturnType<typeof rowsFor>, id: string) => rows.find(row => row.lineId === id)!

// Handoff 71 §10: one entry per line, matching saved link → barcode → SKU → copy, AUTO or ASK per the destination.
describe('receive checklist rows', () => {
  it('starts as if everything arrived, with the proposal and its reason', () => {
    const rows = rowsFor('ASK')
    expect(rows.map(row => [row.lineId, row.quantity, row.sent])).toEqual([['arena', '24', 24], ['croqueta', '10', 10], ['arnes', '6', 6], ['amox', '12', 12]])
    expect(byId(rows, 'arena')).toMatchObject({ choice: 'MATCH', name: 'Arena aglutinante para gato Ever Clean 9 kg', sku: 'ARE-EC9' })
    expect(byId(rows, 'amox').warnings).toEqual(['DESTINATION_WITHOUT_LOTS'])
    expect(byId(rows, 'amox').lots).toHaveLength(2)
  })
  it('with ASK, a product that does not exist here has no destination until the person chooses', () => {
    const rows = rowsFor('ASK')
    expect(byId(rows, 'arnes').choice).toBeNull()
    expect(needsDestination(byId(rows, 'arnes'))).toBe(true)
    expect(receiveBlockers(rows)).toEqual([expect.objectContaining({ key: 'dest-arnes', target: 'line', index: 2, text: 'Elige dónde se guarda Arnés Acolchado para Paseo · Mediano' })])
  })
  it('with AUTO, the copy is proposed and nothing blocks', () => {
    const rows = rowsFor('AUTO')
    expect(byId(rows, 'arnes').choice).toBe('COPY')
    expect(receiveBlockers(rows)).toEqual([])
  })
  it('PICK needs a product (and its variant when it has variants)', () => {
    let row = withChoice(byId(rowsFor('ASK'), 'arnes'), 'PICK')
    expect(needsDestination(row)).toBe(true)
    row = { ...row, pick: { productId: 'd-arnes', variantId: null, name: 'Arnés Acolchado Talla M', hasVariants: true } }
    expect(needsDestination(row)).toBe(true)
    row = { ...row, pick: { ...row.pick!, variantId: 'd-m', variantName: 'M' } }
    expect(needsDestination(row)).toBe(false)
  })
  it('a surplus requires a note (1 to 500 characters)', () => {
    const rows = rowsFor('AUTO')
    const over = { ...byId(rows, 'croqueta'), quantity: '11' }
    expect(rowResult(over)).toMatchObject({ kind: 'over', label: 'Sobra 1 · falta nota', tone: 'warning' })
    expect(noteMissing(over)).toBe(true)
    expect(receiveBlockers([over])).toEqual([expect.objectContaining({ key: 'note-croqueta', field: 'note', text: 'Escribe la nota del sobrante de Croqueta Diamond Naturals Cordero y Arroz 13.6 kg' })])
    const noted = { ...over, note: 'Venía un bulto extra en la tarima' }
    expect(noteMissing(noted)).toBe(false)
    expect(rowResult(noted).label).toBe('Sobra 1')
    expect(noteMissing({ ...over, note: 'x'.repeat(501) })).toBe(true)
  })
  it('a shortage becomes «faltante» and does not block; 0 is «No llegó»', () => {
    const rows = rowsFor('AUTO')
    expect(rowResult({ ...byId(rows, 'amox'), quantity: '10' })).toMatchObject({ kind: 'short', label: 'Falta 2', tone: 'warning' })
    expect(rowResult({ ...byId(rows, 'amox'), quantity: '0' })).toMatchObject({ kind: 'missing', label: 'No llegó · faltan 12' })
    // Audit M6: one piece agrees.
    expect(rowResult({ ...byId(rows, 'amox'), sent: 1, quantity: '0' })).toMatchObject({ kind: 'missing', label: 'No llegó · falta 1' })
    expect(receiveBlockers([{ ...byId(rows, 'amox'), quantity: '10' }])).toEqual([])
    expect(rowResult(byId(rows, 'arena'))).toMatchObject({ kind: 'complete', label: 'Completo', tone: 'success' })
  })
  it('a decimal or negative quantity blocks with its own reason', () => {
    const row = { ...byId(rowsFor('AUTO'), 'arena'), quantity: '2.5' }
    expect(rowResult(row).kind).toBe('invalid')
    expect(receiveBlockers([row])[0]).toMatchObject({ field: 'quantity', text: 'Corrige la cantidad de Arena aglutinante para gato Ever Clean 9 kg: solo números enteros' })
  })
  it('summarizes ready rows, missing and extra pieces', () => {
    const rows = rowsFor('ASK').map(row => row.lineId === 'croqueta' ? { ...row, quantity: '11' } : row.lineId === 'amox' ? { ...row, quantity: '10' } : row)
    expect(receiveSummary(rows)).toMatchObject({ total: 4, complete: 1, short: 1, over: 1, units: 51, costChanges: 0, missingPieces: 2, extraPieces: 1 })
    expect(receiveSummary(rows).blockers.map(blocker => blocker.key)).toEqual(['dest-arnes', 'note-croqueta'])
  })
})

// Backend decision (handoff 71 follow-up): a line received as 0 needs no destination under ASK or AUTO; a destination
// sent for it is ignored (no copy, no link, no TRANSFER_IN) and everything sent becomes shortage.
describe('a line that did not arrive (0)', () => {
  it('needs no destination and never blocks, under ASK or AUTO', () => {
    for (const policy of ['ASK', 'AUTO'] as const) {
      const row = { ...byId(rowsFor(policy), 'arnes'), quantity: '0' }
      expect(needsDestination(row)).toBe(false)
      expect(receiveBlockers([row])).toEqual([])
      expect(rowResult(row)).toMatchObject({ kind: 'missing', label: 'No llegó · faltan 6' })
    }
  })
  it('never sends a destination for it, even one the person chose before typing 0', () => {
    const rows = rowsFor('ASK').map(row => row.lineId === 'arnes' ? { ...withChoice(row, 'COPY'), quantity: '0' } : row.lineId === 'arena' ? { ...row, quantity: '0' } : row)
    const body = serializeReceive(rows, 2)
    expect(body.lines[0]).toEqual({ lineId: 'arena', receivedQuantity: 0 })
    expect(body.lines[2]).toEqual({ lineId: 'arnes', receivedQuantity: 0 })
    expect(receiveSummary(rows).blockers).toEqual([])
  })
})

describe('scan to add one (audit M9)', () => {
  it('matches a row by SKU or name and adds one piece', () => {
    const rows = rowsFor('AUTO')
    expect(scanRow(rows, 'are-ec9')).toBe(0)
    expect(scanRow(rows, 'amoxicilina')).toBe(3)
    expect(scanRow(rows, 'Arnés Acolchado para Paseo · Mediano')).toBe(2)
    expect(scanRow(rows, 'zzz')).toBe(-1)
    expect(scanRow(rows, 'c')).toBe(-1)
  })
  it('«Revisar» keeps the rows with a difference, a warning or no destination', () => {
    const rows = rowsFor('ASK')
    expect(rows.filter(needsAttention).map(row => row.lineId)).toEqual(['arnes', 'amox'])
  })
})

describe('copies created (audit A3)', () => {
  it('only a COPY on a line without a match creates a product', () => {
    const rows = rowsFor('ASK').map(row => withChoice(row, 'COPY'))
    expect(rows.filter(row => row.choice === 'COPY' && row.proposal.mode === 'COPY').map(row => row.lineId)).toEqual(['arnes'])
  })
})

describe('receive body', () => {
  it('with ASK sends every destination explicitly: MATCH with the proposal ids, COPY bare, PICK with the chosen ids', () => {
    const rows = rowsFor('ASK').map(row => {
      if (row.lineId === 'arnes') return { ...withChoice(row, 'PICK'), pick: { productId: 'd-arnes', variantId: 'd-m', name: 'Arnés', hasVariants: true } }
      if (row.lineId === 'croqueta') return { ...row, quantity: '11', note: ' Venía un bulto extra ' }
      if (row.lineId === 'arena') return withChoice(row, 'COPY')
      return row
    })
    expect(serializeReceive(rows, 2)).toEqual({ expectedVersion: 2, lines: [
      { lineId: 'arena', receivedQuantity: 24, destination: { mode: 'COPY' } },
      { lineId: 'croqueta', receivedQuantity: 11, surplusNote: 'Venía un bulto extra', destination: { mode: 'MATCH', productId: 'd-croqueta', variantId: null } },
      { lineId: 'arnes', receivedQuantity: 6, destination: { mode: 'PICK', productId: 'd-arnes', variantId: 'd-m' } },
      { lineId: 'amox', receivedQuantity: 12, destination: { mode: 'MATCH', productId: 'd-amox', variantId: null } },
    ] })
  })
  it('with AUTO leaves out the destination of the rows the person did not change', () => {
    const rows = rowsFor('AUTO').map(row => row.lineId === 'arena' ? withChoice(row, 'COPY') : row)
    const body = serializeReceive(rows, 2)
    expect(body.lines.map(line => line.destination ?? null)).toEqual([{ mode: 'COPY' }, null, null, null])
  })
  it('never sends a surplus note without a surplus', () => {
    const row = { ...byId(rowsFor('AUTO'), 'arena'), note: 'sobró algo' }
    expect(serializeReceive([row], 2).lines[0]).not.toHaveProperty('surplusNote')
  })
})
