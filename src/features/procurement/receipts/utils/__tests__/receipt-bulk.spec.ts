/**
 * bulk-selling T3 (S4, handoff 73 §10.1): a bulk product is received in kg (up to 3 decimals) and the body
 * carries kg, never grams. Every other product keeps today's integer rule and body.
 */
import { describe, expect, it } from 'vitest'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { checklistSummary, costChangeOf, lineStatus } from '../receipt-checklist'
import { receiptCommandMessage, stockConsumedDetail } from '../receipt-errors'
import { createReceiptBuffer, lineAmountText, lineQuantity, outsideLine, overReceiptOf, receiptErrors, serializeReceipt, type ReceiptBuffer } from '../receipt-form'

const kg = { scale: 1000, unit: 'kg' as const }
const order = (): PurchaseOrder => ({
  id: 'order-1', version: 4, status: 'PARTIALLY_RECEIVED', supplierId: 'supplier-1', note: null, location: { detail: null },
  lines: [
    { lineId: 'l-unit', productId: 'p-unit', variantId: null, orderedQuantity: '10', informedUnitCost: { amount: '20.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '4', pendingQuantity: '6', closedQuantity: '0', useLotsAndExpirations: false },
    { lineId: 'l-bulk', productId: 'p-bulk', variantId: null, orderedQuantity: '2.5', informedUnitCost: { amount: '80.00', currency: 'MXN', unit: 'KILOGRAMO', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '1.25', pendingQuantity: '1.25', closedQuantity: '0', useLotsAndExpirations: false },
    { lineId: 'l-kg-units', productId: 'p-kg-units', variantId: null, orderedQuantity: '2.5', informedUnitCost: null, receivedQuantity: '0', pendingQuantity: '2.5', closedQuantity: '0', useLotsAndExpirations: false },
  ],
  createdAt: '', updatedAt: '',
  supplierDisplaySnapshot: { id: 'supplier-1', displayName: 'Distribuidora', status: 'ACTIVE' },
  lineDisplaySnapshots: [
    { lineId: 'l-unit', productName: 'Collar', variantName: null, unit: 'UNIDAD' },
    { lineId: 'l-bulk', productName: 'Croqueta granel', variantName: null, unit: 'KILOGRAMO' },
    { lineId: 'l-kg-units', productName: 'Arroz', variantName: null, unit: 'KILOGRAMO' },
  ],
  lineSubtotals: [], locationSnapshot: { tenantId: 't', tenantName: 'Centro', detail: null }, validation: { issues: [] },
  supplierCurrentVersion: 1, referenceToken: null, canConfirm: false, confirmedAt: null, confirmedBy: null, cancelledAt: null, cancelledBy: null,
})
// Only p-bulk is sold in bulk; p-kg-units is a KILOGRAMO product still sold in whole units.
const bulkOf = (productId: string) => productId === 'p-bulk' ? kg : null
const buffer = (): ReceiptBuffer => ({ ...createReceiptBuffer(order(), null, bulkOf), paymentStatus: 'PAID' })
const bulkLine = (b: ReceiptBuffer) => b.lines.find(line => line.orderLineId === 'l-bulk')!
const pickerProduct = { id: 'p-dir', name: 'Alpiste granel', type: 'PRODUCT', unit: 'KILOGRAMO', hasVariants: false, useStock: true, useLotsAndExpirations: false, soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' as const }

describe('a bulk line of a purchase order (§10.1: the order already keeps kg)', () => {
  it('is received with its kg pending instead of being skipped, and counts in grams', () => {
    const b = buffer()
    expect(b.lines.map(line => line.orderLineId)).toEqual(['l-unit', 'l-bulk'])
    expect(bulkLine(b)).toMatchObject({ bulk: kg, quantity: '1.250', orderedQuantity: 2500, receivedQuantity: 1250, pendingQuantity: 1250 })
    expect(b.skipped).toEqual([{ name: 'Arroz', pending: '2.5' }])
  })
  it('keeps a non-bulk line exactly as before (integer pending, no bulk)', () => {
    expect(buffer().lines[0]).toMatchObject({ bulk: null, quantity: '6', orderedQuantity: 10, receivedQuantity: 4, pendingQuantity: 6 })
    expect(createReceiptBuffer(order()).lines.map(line => line.orderLineId)).toEqual(['l-unit'])
  })
  it('writes every quantity of the line in kg through the shared helper', () => {
    const line = bulkLine(buffer())
    expect([line.orderedQuantity, line.receivedQuantity, line.pendingQuantity].map(value => lineAmountText(line, value!))).toEqual(['2.500 kg', '1.250 kg', '1.250 kg'])
    expect(lineAmountText(buffer().lines[0]!, 6)).toBe('6')
  })
})

describe('body of POST /procurement/goods-receipts', () => {
  it('sends a bulk quantity (and its lots) in kg, never in grams', () => {
    const b = buffer()
    bulkLine(b).quantity = '1,5'
    const body = serializeReceipt(b)
    expect(body.lines).toEqual([
      { orderLineId: 'l-unit', productId: 'p-unit', variantId: null, quantity: 6, unitCost: { amount: '20.00', taxBasis: 'EXCLUDES_TAX' } },
      { orderLineId: 'l-bulk', productId: 'p-bulk', variantId: null, quantity: 1.5, unitCost: { amount: '80.00', taxBasis: 'EXCLUDES_TAX' } },
    ])
  })
  it('sends a direct purchase of 1.250 kg as quantity 1.25, with lots in kg', () => {
    const line = { ...outsideLine(pickerProduct), quantity: '1.250', amount: '80.00', taxBasis: 'EXCLUDES_TAX' as const, lotsMode: 'required' as const,
      lots: [{ key: 'a', lotNumber: 'L-1', expirationDate: '2027-01-31', manufactureDate: '', quantity: '1' }, { key: 'b', lotNumber: 'L-2', expirationDate: '2027-02-28', manufactureDate: '', quantity: '0.25' }] }
    const b: ReceiptBuffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID', lines: [line] }
    expect(receiptErrors(b, null)).toEqual([])
    expect(serializeReceipt(b).lines[0]).toEqual({
      orderLineId: null, productId: 'p-dir', variantId: null, quantity: 1.25, unitCost: { amount: '80.00', taxBasis: 'EXCLUDES_TAX' },
      lots: [{ lotNumber: 'L-1', expirationDate: '2027-01-31', quantity: 1 }, { lotNumber: 'L-2', expirationDate: '2027-02-28', quantity: 0.25 }],
    })
  })
  it('keeps the body of a non-bulk direct purchase unchanged (integer quantity)', () => {
    const line = { ...outsideLine({ ...pickerProduct, id: 'p-u', soldInBulk: false, quantityScale: 1, displayUnit: null, unit: 'UNIDAD' }), quantity: '3', amount: '10', taxBasis: 'INCLUDES_TAX' as const }
    expect(line.bulk).toBeNull()
    const b: ReceiptBuffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID', lines: [line] }
    expect(serializeReceipt(b).lines[0]).toEqual({ orderLineId: null, productId: 'p-u', variantId: null, quantity: 3, unitCost: { amount: '10', taxBasis: 'INCLUDES_TAX' } })
  })
})

describe('validation of a bulk quantity', () => {
  it.each(['1.2345', '-1', '0', '0.000', 'abc', '7501234567893'])('rejects %j on a bulk line', value => {
    const b = buffer()
    bulkLine(b).quantity = value
    expect(receiptErrors(b, null).some(issue => issue.path === '/lines/1/quantity')).toBe(true)
  })
  it('accepts up to 3 decimals on a bulk line', () => {
    const b = buffer()
    bulkLine(b).quantity = '0.125'
    expect(receiptErrors(b, null).filter(issue => issue.path.startsWith('/lines/1'))).toEqual([])
    expect(lineQuantity(bulkLine(b))).toBe(125)
  })
  it('keeps the integer-only rule and message on a non-bulk line', () => {
    const b = buffer()
    b.lines[0]!.quantity = '2.5'
    expect(receiptErrors(b, null).find(issue => issue.path === '/lines/0/quantity')?.message).toBe('Escribe una cantidad entera mayor que cero. Por ahora no se reciben decimales.')
  })
  it('compares the lots of a bulk line in grams and names the kg', () => {
    const line = { ...outsideLine(pickerProduct), quantity: '1.250', amount: '80', taxBasis: 'EXCLUDES_TAX' as const, lotsMode: 'required' as const,
      lots: [{ key: 'a', lotNumber: 'L-1', expirationDate: '2027-01-31', manufactureDate: '', quantity: '1' }] }
    const b: ReceiptBuffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID', lines: [line] }
    expect(receiptErrors(b, null).find(issue => issue.path === '/lines/0/lots')?.message).toBe('Los lotes suman 1.000 kg y recibiste 1.250 kg. Deben ser iguales.')
  })
  it('measures an over-receipt of a bulk line in grams and says it in kg', () => {
    const b = buffer()
    bulkLine(b).quantity = '1.5'
    expect(overReceiptOf(bulkLine(b), { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null })).toEqual({ kind: 'note', excess: 250 })
    expect(receiptErrors(b, { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null }).find(issue => issue.path === '/lines/1/overReceiptNote')?.message)
      .toBe('Recibes 0.250 kg más de lo pendiente: escribe una nota que lo explique.')
  })
})

describe('checklist of a bulk line', () => {
  it('writes the result in kg', () => {
    const b = buffer()
    const line = bulkLine(b)
    expect(lineStatus(line, null).label).toBe('Completo')
    expect(lineStatus({ ...line, quantity: '1' }, null).label).toBe('Faltan 0.250 kg')
    expect(lineStatus({ ...line, quantity: '0' }, null).label).toBe('No llegó · faltan 1.250 kg')
    expect(lineStatus({ ...line, quantity: '0.000' }, null).kind).toBe('missing')
    expect(lineStatus({ ...line, quantity: '1.5' }, { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null }).label).toBe('Sobran 0.250 kg · nota')
    expect(lineStatus({ ...line, quantity: '1.2345' }, null).label).toBe('Cantidad no válida')
  })
  it('counts a bulk line as 1 product apart from the pieces in the summary', () => {
    const b = buffer()
    const statuses = b.lines.map(line => lineStatus(line, null))
    const changes = b.lines.map(line => costChangeOf(line, null, ''))
    expect(checklistSummary({ lines: b.lines, statuses, costChanges: changes, settings: null, issuePaths: [] })).toMatchObject({ units: 6, bulk: 1 })
  })
})

describe('errors', () => {
  const error = (data: Record<string, unknown>) => ({ response: { status: 409, data } })
  it('explains RECEIPT_SCALE_MISMATCH in plain Spanish', () => {
    expect(receiptCommandMessage(error({ statusCode: 409, error: 'RECEIPT_SCALE_MISMATCH' }), false, 'reverse'))
      .toBe('No se puede revertir: un producto de esta recepción cambió de unidad (de granel a piezas o al revés) y lo recibido no da una cantidad exacta en la unidad nueva. No se cambió nada. Regresa el producto a su unidad anterior o ajusta el inventario a mano.')
  })
  it('writes the shortages of a bulk line in kg (they come in grams)', () => {
    const lines = [{ productId: 'p-bulk', variantId: null, productName: 'Croqueta granel', variantName: null, lots: [], quantityScale: 1000, displayUnit: 'kg' as const }]
    const detail = stockConsumedDetail(error({ error: 'RECEIPT_STOCK_CONSUMED', details: { shortages: [{ productId: 'p-bulk', variantId: null, lotId: null, required: 1250, available: 400 }] } }), lines, () => 1000)
    expect(detail).toEqual(['Croqueta granel: se necesitan 1.250 kg y hay 0.400 kg'])
  })
})
