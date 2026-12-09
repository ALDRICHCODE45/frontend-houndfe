import { describe, expect, it } from 'vitest'
import { arrivingBuffer, checklistSummary, costChangeOf, isNotArriving, offersOrderLine, lineStatus, onScreenIssues, percentText, scanMatch, stepQuantity, withQuantity, withStarterLot } from '../receipt-checklist'
import { createReceiptBuffer, outsideLine, receiptErrors, serializeReceipt, type ReceiptLineBuffer } from '../receipt-form'

const orderLine = (patch: Partial<ReceiptLineBuffer> = {}): ReceiptLineBuffer => ({
  key: crypto.randomUUID(), orderLineId: 'l-1', productId: 'p-1', variantId: null, name: 'Arena', variantName: null, unit: 'UNIDAD', hasVariants: null,
  lotsMode: 'none', captureLots: false, orderedQuantity: 48, receivedQuantity: 20, pendingQuantity: 28, quantity: '28',
  amount: '39.90', taxBasis: 'EXCLUDES_TAX', costPolicy: '', overReceiptNote: '', lots: [], ...patch,
})
const note = { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null } as const

describe('an order line at 0 does not arrive', () => {
  it('is 0 or empty on an order line only', () => {
    expect(['0', '', '00'].map(quantity => isNotArriving(orderLine({ quantity })))).toEqual([true, true, true])
    expect(isNotArriving(orderLine({ quantity: '2.5' }))).toBe(false)
    expect(isNotArriving({ ...outsideLine(null), quantity: '0' })).toBe(false)
  })
  it('leaves it out of the submitted buffer and maps the issues back to the rows on screen', () => {
    const buffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID' as const, lines: [orderLine({ quantity: '0' }), orderLine({ orderLineId: 'l-2', quantity: '3', amount: '' })] }
    const { buffer: submitted, indexes } = arrivingBuffer(buffer)
    expect(submitted.lines.map(line => line.orderLineId)).toEqual(['l-2'])
    expect(indexes).toEqual([1])
    expect(onScreenIssues(receiptErrors(submitted, null), indexes, buffer.lines.length).map(issue => issue.path)).toEqual(['/lines/1/unitCost/amount'])
    expect(serializeReceipt({ ...submitted, lines: [{ ...submitted.lines[0]!, amount: '1' }] }).lines).toHaveLength(1)
  })
  it('says every row is at 0 instead of «agrega al menos un producto»', () => {
    const buffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID' as const, lines: [orderLine({ quantity: '0' })] }
    const { buffer: submitted, indexes } = arrivingBuffer(buffer)
    expect(onScreenIssues(receiptErrors(submitted, null), indexes, 1)).toEqual([{ path: '/lines', message: 'Todos los productos están en cero: indica cuántas piezas llegaron.' }])
    expect(onScreenIssues(receiptErrors(submitted, null), indexes, 0)[0]!.message).toBe('Agrega al menos un producto.')
  })
})

describe('stepper and lots', () => {
  it('steps from the typed integer and never below the minimum', () => {
    expect(stepQuantity(orderLine({ quantity: '28' }), 1)).toBe('29')
    expect(stepQuantity(orderLine({ quantity: '' }), -1)).toBe('0')
    expect(stepQuantity({ quantity: '' }, 1, 1)).toBe('1')
  })
  it('starts a product with lots with one lot that follows the quantity until it is split', () => {
    const line = withStarterLot(orderLine({ lotsMode: 'required' }))
    expect(line.lots.map(lot => lot.quantity)).toEqual(['28'])
    expect(withQuantity(line, '30').lots.map(lot => lot.quantity)).toEqual(['30'])
    expect(withQuantity(line, '0').lots.map(lot => lot.quantity)).toEqual([''])
    const split = { ...line, lots: [...line.lots, { ...line.lots[0]!, key: 'b', quantity: '2' }] }
    expect(withQuantity(split, '40').lots.map(lot => lot.quantity)).toEqual(['28', '2'])
    expect(withStarterLot(orderLine()).lots).toEqual([])
  })
})

describe('«Resultado» of a row', () => {
  it.each([
    ['28', 'Completo', 'success'], ['0', 'No llegó · faltan 28', 'warning'], ['27', 'Falta 1', 'warning'], ['25', 'Faltan 3', 'warning'], ['29', 'Sobra 1 · nota', 'warning'], ['2.5', 'Cantidad no válida', 'danger'],
  ])('%s of 28 pending reads «%s»', (quantity, label, tone) => {
    expect(lineStatus(orderLine({ quantity }), note)).toMatchObject({ label, tone })
  })
  it('marks a refused over-receipt in danger, a missing lot, and lines outside the order', () => {
    expect(lineStatus(orderLine({ quantity: '30' }), { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null })).toMatchObject({ label: 'Sobran 2', tone: 'danger' })
    expect(lineStatus(orderLine({ quantity: '30', overReceiptNote: 'Regalo' }), note).label).toBe('Sobran 2')
    expect(lineStatus(withStarterLot(orderLine({ lotsMode: 'required' })), note).label).toBe('Falta lote')
    expect(lineStatus({ ...outsideLine(null), quantity: '' }, note).label).toBe('Falta cantidad')
    expect(lineStatus({ ...outsideLine(null), quantity: '2' }, note)).toMatchObject({ kind: 'outside', label: 'Fuera de la orden' })
    expect(lineStatus(orderLine({ pendingQuantity: 0, quantity: '0' }), note).label).toBe('Sin pendiente')
  })
})

describe('cost change against the current cost', () => {
  const current = { amount: '275.40', taxBasis: 'EXCLUDES_TAX' as const }
  it('reads «$275.40 → $39.90 (−85.5 %)» under the last cost, or the branch default when unknown', () => {
    const change = costChangeOf(orderLine(), current, 'LAST_COST')
    expect(change).toMatchObject({ kind: 'change' })
    expect(percentText(change.percent)).toBe('(−85.5 %)')
    expect(costChangeOf(orderLine(), current, '').kind).toBe('change')
    expect(percentText(costChangeOf(orderLine({ amount: '300' }), current, 'LAST_COST').percent)).toBe('(+8.9 %)')
  })
  it('blends under the weighted average, keeps under KEEP, and compares only the same tax basis', () => {
    expect(costChangeOf(orderLine(), current, 'WEIGHTED_AVERAGE').kind).toBe('average')
    expect(costChangeOf(orderLine(), current, 'KEEP').kind).toBe('keep')
    expect(costChangeOf(orderLine({ amount: '275.4' }), current, 'LAST_COST').kind).toBe('same')
    expect(costChangeOf(orderLine({ taxBasis: 'INCLUDES_TAX' }), current, 'LAST_COST').kind).toBe('basis')
    expect(costChangeOf(orderLine(), undefined, 'LAST_COST').kind).toBe('unknown')
    expect(costChangeOf(orderLine({ amount: '1,5' }), current, 'LAST_COST').kind).toBe('unknown')
  })
})

describe('scan', () => {
  const lines = [orderLine({ name: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }), orderLine({ name: 'Arena aglutinante' }), orderLine({ name: 'Arena' })]
  it('prefers the exact name, then the first that contains the text, ignoring case and accents', () => {
    expect(scanMatch(lines, 'ARENA')).toBe(2)
    expect(scanMatch(lines, 'arnes')).toBe(0)
    expect(scanMatch(lines, 'arnés acolchado para paseo mediano')).toBe(0)
    expect(scanMatch(lines, 'aglutinante')).toBe(1)
    expect(scanMatch(lines, '7501234')).toBe(-1)
    expect(scanMatch(lines, '  ')).toBe(-1)
  })
})

describe('footer summary', () => {
  it('counts complete rows, missing and extra pieces, cost changes and arriving units, and lists what blocks', () => {
    const lines = [orderLine(), orderLine({ quantity: '20' }), orderLine({ quantity: '30' }), withStarterLot(orderLine({ name: 'Amoxicilina', lotsMode: 'required' })), orderLine({ quantity: '0' })]
    const statuses = lines.map(line => lineStatus(line, note))
    const costChanges = lines.map((line, index) => costChangeOf(line, index === 0 || index === 4 ? { amount: '275.40', taxBasis: 'EXCLUDES_TAX' } : null, 'LAST_COST'))
    const summary = checklistSummary({ lines, statuses, costChanges, settings: note, issuePaths: [] })
    expect(summary).toMatchObject({ total: 5, complete: 1, short: 2, over: 1, costChanges: 1, units: 28 + 20 + 30 + 28 })
    expect(summary.blockers.map(blocker => [blocker.text, blocker.field])).toEqual([['Escribe la nota de Arena', 'note'], ['Captura el lote de Amoxicilina', 'lot']])
  })
  it('after a failed attempt adds the supplier, the payment and any other row with issues', () => {
    const lines = [orderLine({ amount: '' })]
    const summary = checklistSummary({ lines, statuses: lines.map(line => lineStatus(line, null)), costChanges: lines.map(line => costChangeOf(line, null, '')), settings: null, issuePaths: ['/supplierId', '/payment/status', '/lines/0/unitCost/amount'] })
    expect(summary.blockers.map(blocker => blocker.target)).toEqual(['supplier', 'line', 'payment'])
    expect(summary.blockers[1]!.text).toBe('Revisa Arena')
  })
})

// N4: closing with shortfall cancelled what was pending, so «Agregar renglón de la orden» never offers that line again,
// whatever the over-receipt policy. A line simply received in full (nothing closed) can still take more.
describe('order lines closed with shortfall', () => {
  // The live GET /procurement/purchase-orders/:id line (decimal strings), «Arenero cubierto» closed without receiving.
  const arenero = {
    lineId: 'd6d82d3e-f614-5f49-93ba-96f241276425', productId: '17bd619a-038f-4495-a75e-c8ad5264efe1', variantId: null, orderedQuantity: '18',
    informedUnitCost: { amount: '120.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' as const }, useLotsAndExpirations: false,
    receivedQuantity: '0', pendingQuantity: '0', closedQuantity: '18',
  }
  const partlyClosed = { ...arenero, orderedQuantity: '48', receivedQuantity: '20', closedQuantity: '28' }
  it('are never offered, whatever the branch over-receipt policy', () => {
    expect(offersOrderLine(arenero)).toBe(false)
    expect(offersOrderLine(partlyClosed)).toBe(false)
    expect(offersOrderLine({ ...arenero, closedQuantity: '18.000', pendingQuantity: '0.000' })).toBe(false)
  })
  it('still offers a line received in full or still pending', () => {
    const receivedInFull = { ...arenero, receivedQuantity: '18', closedQuantity: '0' }
    expect(offersOrderLine(receivedInFull)).toBe(true)
    expect(offersOrderLine({ ...receivedInFull, closedQuantity: '0.000' })).toBe(true)
    expect(offersOrderLine({ ...arenero, pendingQuantity: '6', closedQuantity: '12' })).toBe(true)
  })
})

// N1: a direct purchase has no order, so a line is never «Fuera de la orden». N2: an empty quantity stays neutral
// until the person tries to register (design system: empty values are not errors before an attempt).
describe('line result without an order and before an attempt', () => {
  it('reads «Listo» for a direct purchase line with its quantity', () => {
    expect(lineStatus({ ...outsideLine(null), quantity: '2' }, null, { withOrder: false })).toMatchObject({ kind: 'outside', label: 'Listo', tone: 'success' })
    expect(lineStatus({ ...outsideLine(null), quantity: '2' }, null, { withOrder: true })).toMatchObject({ label: 'Fuera de la orden' })
  })
  it('keeps an empty quantity neutral until an attempt, then marks it', () => {
    expect(lineStatus({ ...outsideLine(null), quantity: '' }, null, { attempted: false })).toMatchObject({ kind: 'invalid', tone: 'neutral', label: 'Sin cantidad' })
    expect(lineStatus({ ...outsideLine(null), quantity: '' }, null, { attempted: true })).toMatchObject({ kind: 'invalid', tone: 'danger', label: 'Falta cantidad' })
    // A typed value that is wrong is wrong at once.
    expect(lineStatus({ ...outsideLine(null), quantity: '2.5' }, null, { attempted: false })).toMatchObject({ tone: 'danger', label: 'Cantidad no válida' })
  })
})
