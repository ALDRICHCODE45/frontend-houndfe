import { describe, expect, it } from 'vitest'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { createReceiptBuffer, lotsEnabled, outsideLine, overReceiptOf, receiptErrors, serializeReceipt, type ReceiptBuffer } from '../receipt-form'

const order = (patch: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: 'order-1', version: 4, status: 'PARTIALLY_RECEIVED', supplierId: 'supplier-1', note: null, location: { detail: null },
  lines: [
    { lineId: 'l-1', productId: 'p-1', variantId: null, orderedQuantity: '10', informedUnitCost: { amount: '125.50', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' }, receivedQuantity: '4', pendingQuantity: '6', closedQuantity: '0', useLotsAndExpirations: true },
    { lineId: 'l-2', productId: 'p-2', variantId: 'v-2', orderedQuantity: '3', informedUnitCost: { amount: '10', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'INCLUDES_TAX' }, receivedQuantity: '3', pendingQuantity: '0', closedQuantity: '0', useLotsAndExpirations: false },
    { lineId: 'l-3', productId: 'p-3', variantId: null, orderedQuantity: '2.5', informedUnitCost: null, receivedQuantity: '0', pendingQuantity: '2.5', closedQuantity: '0', useLotsAndExpirations: false },
    { lineId: 'l-4', productId: 'p-4', variantId: null, orderedQuantity: '5.000', informedUnitCost: null, receivedQuantity: '0', pendingQuantity: '5.000', closedQuantity: '0', useLotsAndExpirations: false },
  ],
  createdAt: '', updatedAt: '',
  supplierDisplaySnapshot: { id: 'supplier-1', displayName: 'Distribuidora del Norte', status: 'ACTIVE' },
  lineDisplaySnapshots: [
    { lineId: 'l-1', productName: 'Amoxicilina', variantName: null, unit: 'UNIDAD' },
    { lineId: 'l-2', productName: 'Playera', variantName: 'Chica', unit: 'UNIDAD' },
    { lineId: 'l-3', productName: 'Arroz', variantName: null, unit: 'KILOGRAMO' },
    { lineId: 'l-4', productName: 'Jabón', variantName: null, unit: 'UNIDAD' },
  ],
  lineSubtotals: [], locationSnapshot: { tenantId: 't', tenantName: 'Centro', detail: null }, validation: { issues: [] },
  supplierCurrentVersion: 1, referenceToken: null, canConfirm: false, confirmedAt: null, confirmedBy: null, cancelledAt: null, cancelledBy: null,
  ...patch,
})
const ready = (buffer: ReceiptBuffer): ReceiptBuffer => ({ ...buffer, paymentStatus: 'PAID' })
const paths = (buffer: ReceiptBuffer, settings: Parameters<typeof receiptErrors>[1] = null) => receiptErrors(buffer, settings).map(issue => issue.path)
const lot = (patch: Partial<ReceiptBuffer['lines'][number]['lots'][number]> = {}) => ({ key: crypto.randomUUID(), lotNumber: 'L-1', expirationDate: '2027-06-30', manufactureDate: '', quantity: '6', ...patch })

describe('prefill from a purchase order (handoff 69 §8)', () => {
  it('takes the order supplier and only the lines still pending, with the pending quantity and the order cost', () => {
    const buffer = createReceiptBuffer(order())
    expect(buffer.orderId).toBe('order-1')
    expect(buffer.supplierId).toBe('supplier-1')
    expect(buffer.lines.map(line => line.orderLineId)).toEqual(['l-1', 'l-4'])
    expect(buffer.lines[0]).toMatchObject({ productId: 'p-1', name: 'Amoxicilina', quantity: '6', pendingQuantity: 6, orderedQuantity: 10, receivedQuantity: 4, amount: '125.50', taxBasis: 'EXCLUDES_TAX', lotsMode: 'required', costPolicy: '' })
    expect(buffer.lines[1]).toMatchObject({ quantity: '5', pendingQuantity: 5, receivedQuantity: 0, amount: '', taxBasis: '', lotsMode: 'none' })
  })
  it('leaves out a decimal pending line and says why (RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED)', () => {
    expect(createReceiptBuffer(order()).skipped).toEqual([{ name: 'Arroz', pending: '2.5' }])
  })
  it('starts a direct purchase empty, without order or supplier, and with no payment chosen', () => {
    const buffer = createReceiptBuffer(null)
    expect(buffer).toMatchObject({ orderId: null, supplierId: null, lines: [], paymentStatus: '', costPolicy: '' })
  })
  it('adds products outside the order without orderLineId and with the picker lot flag', () => {
    const line = outsideLine({ id: 'p-9', name: 'Gasas', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, useLotsAndExpirations: true })
    expect(line).toMatchObject({ orderLineId: null, productId: 'p-9', pendingQuantity: null, lotsMode: 'required', quantity: '' })
    expect(outsideLine({ id: 'p-8', name: 'Pan', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true, useLotsAndExpirations: false }).lotsMode).toBe('none')
  })
})

describe('integer quantities only', () => {
  it.each(['2.5', '0', '-1', 'abc', '1e3', ''])('rejects %j', value => {
    const buffer = ready(createReceiptBuffer(order()))
    buffer.lines[1]!.quantity = value
    expect(receiptErrors(buffer, null).find(issue => issue.path === '/lines/1/quantity')?.message).toBe('Escribe una cantidad entera mayor que cero. Por ahora no se reciben decimales.')
  })
})

describe('lot and expiry rules', () => {
  it('requires lots for a product with lots and expirations, whose quantities add up to the line', () => {
    const buffer = ready(createReceiptBuffer(order()))
    expect(paths(buffer)).toContain('/lines/0/lots')
    buffer.lines[0]!.lots = [lot({ quantity: '4' }), lot({ lotNumber: 'L-2', quantity: '1' })]
    expect(receiptErrors(buffer, null).find(issue => issue.path === '/lines/0/lots')?.message).toBe('Los lotes suman 5 y recibiste 6. Deben ser iguales.')
    buffer.lines[0]!.lots = [lot({ quantity: '4' }), lot({ lotNumber: 'L-2', quantity: '2' })]
    expect(paths(buffer).filter(path => path.startsWith('/lines/0'))).toEqual([])
  })
  it('requires a lot number, an expiry and an integer quantity in every lot, and no repeated number', () => {
    const buffer = ready(createReceiptBuffer(order()))
    buffer.lines[0]!.lots = [lot({ lotNumber: ' ', expirationDate: '', quantity: '1.5' }), lot({ lotNumber: 'X' }), lot({ lotNumber: 'x', quantity: '0' })]
    const issues = receiptErrors(buffer, null)
    expect(issues.find(issue => issue.path === '/lines/0/lots/0/lotNumber')?.message).toBe('Escribe el número de lote.')
    expect(issues.find(issue => issue.path === '/lines/0/lots/0/expirationDate')?.message).toBe('Indica la fecha de caducidad del lote.')
    expect(issues.find(issue => issue.path === '/lines/0/lots/0/quantity')).toBeTruthy()
    expect(issues.find(issue => issue.path === '/lines/0/lots/2/lotNumber')?.message).toBe('Este número de lote ya está en el renglón.')
  })
  it('reads the lot flag from the order line (L2.1), and keeps the picker flag outside the order', () => {
    const buffer = ready(createReceiptBuffer(order()))
    expect(buffer.lines.map(line => line.lotsMode)).toEqual(['required', 'none'])
    expect(lotsEnabled(buffer.lines[1]!)).toBe(false)
    buffer.lines[1]!.captureLots = true
    expect(lotsEnabled(buffer.lines[1]!)).toBe(false)
    const unknown = outsideLine({ id: 'p', name: 'X', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true })
    expect(unknown.lotsMode).toBe('unknown')
    expect(lotsEnabled({ ...unknown, captureLots: true })).toBe(true)
    expect(lotsEnabled({ ...buffer.lines[0]!, variantId: 'v' })).toBe(false)
    expect(lotsEnabled({ ...buffer.lines[0]!, lotsMode: 'none', captureLots: true })).toBe(false)
  })
})

describe('over-receipt policy (handoff 69 §3.4)', () => {
  const over = () => { const buffer = ready(createReceiptBuffer(order())); buffer.lines[1]!.quantity = '7'; return buffer }
  it('blocks locally with BLOCK', () => {
    const buffer = over()
    expect(overReceiptOf(buffer.lines[1]!, { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null })).toEqual({ kind: 'blocked', excess: 2 })
    expect(receiptErrors(buffer, { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null }).find(issue => issue.path === '/lines/1/quantity')?.message)
      .toBe('La sucursal no permite recibir más de lo pendiente (5).')
  })
  it('asks for a note with ALLOW_WITH_NOTE', () => {
    const buffer = over()
    const settings = { overReceiptPolicy: 'ALLOW_WITH_NOTE', overReceiptTolerancePercent: null } as const
    expect(receiptErrors(buffer, settings).find(issue => issue.path === '/lines/1/overReceiptNote')?.message).toBe('Recibes 2 más de lo pendiente: escribe una nota que lo explique.')
    buffer.lines[1]!.overReceiptNote = 'Venían de regalo'
    expect(serializeReceipt({ ...buffer, lines: [{ ...buffer.lines[1]!, amount: '1', taxBasis: 'EXCLUDES_TAX' }] }).lines[0]!.overReceiptNote).toBe('Venían de regalo')
    expect(serializeReceipt({ ...buffer, lines: [{ ...buffer.lines[1]!, quantity: '5', amount: '1', taxBasis: 'EXCLUDES_TAX' }] }).lines[0]).not.toHaveProperty('overReceiptNote')
    expect(paths(buffer, settings)).not.toContain('/lines/1/overReceiptNote')
  })
  it('measures the tolerance on the ordered quantity, counting what the line already received (L2.5)', () => {
    const tolerance = { overReceiptPolicy: 'ALLOW_WITH_TOLERANCE', overReceiptTolerancePercent: 10 } as const
    const buffer = ready(createReceiptBuffer(order()))
    // Ordered 10, received 4: 10 × 1.10 = 11 in total, so up to 7 more.
    buffer.lines[0]!.quantity = '7'
    expect(overReceiptOf(buffer.lines[0]!, tolerance)).toEqual({ kind: 'tolerance', excess: 1, allowed: 7 })
    expect(paths(buffer, tolerance)).not.toContain('/lines/0/quantity')
    buffer.lines[0]!.quantity = '8'
    expect(overReceiptOf(buffer.lines[0]!, tolerance)).toEqual({ kind: 'exceeded', excess: 2, allowed: 7 })
    expect(receiptErrors(buffer, tolerance).find(issue => issue.path === '/lines/0/quantity')?.message)
      .toBe('La tolerancia de la sucursal (10 %) permite recibir hasta 7 en este renglón.')
    expect(overReceiptOf(buffer.lines[0]!, { ...tolerance, overReceiptTolerancePercent: 0 }).kind).toBe('exceeded')
    expect(overReceiptOf({ ...buffer.lines[0]!, quantity: '96' }, { ...tolerance, overReceiptTolerancePercent: 1000 }).kind).toBe('tolerance')
    buffer.lines[1]!.quantity = '5'
    expect(overReceiptOf(buffer.lines[1]!, { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null }).kind).toBe('none')
  })
  it('without the settings, offers the note without requiring it', () => {
    const buffer = over()
    expect(overReceiptOf(buffer.lines[1]!, null)).toEqual({ kind: 'unknown', excess: 2 })
    expect(paths(buffer, null).filter(path => path === '/lines/1/quantity' || path === '/lines/1/overReceiptNote')).toEqual([])
  })
  it('never applies to lines outside the order', () => {
    const line = { ...outsideLine({ id: 'p', name: 'X', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true, useLotsAndExpirations: false }), quantity: '99' }
    expect(overReceiptOf(line, { overReceiptPolicy: 'BLOCK', overReceiptTolerancePercent: null }).kind).toBe('none')
  })
})

describe('header and line requirements', () => {
  it('requires supplier, payment, at least one line, a product, a variant when it has variants, and a full cost', () => {
    const buffer = createReceiptBuffer(null)
    expect(paths(buffer)).toEqual(['/supplierId', '/payment/status', '/lines'])
    buffer.lines.push({ ...outsideLine(null), quantity: '1' })
    buffer.lines.push({ ...outsideLine({ id: 'p', name: 'Playera', type: 'PRODUCT', unit: null, hasVariants: true, useStock: true, useLotsAndExpirations: false }), quantity: '1', amount: '1,5' })
    expect(paths(buffer)).toEqual(['/supplierId', '/payment/status', '/lines/0/productId', '/lines/0/unitCost/amount', '/lines/0/unitCost/taxBasis', '/lines/1/variantId', '/lines/1/unitCost/amount', '/lines/1/unitCost/taxBasis'])
  })
})

describe('request body', () => {
  it('serializes a receipt from an order with overrides, lots, note and an owed payment', () => {
    const buffer = createReceiptBuffer(order())
    Object.assign(buffer, { supplierInvoiceNumber: ' FAC-1234 ', receivedAt: '2026-12-09T10:00', note: '', costPolicy: 'WEIGHTED_AVERAGE', paymentStatus: 'OWED', dueDate: '2026-12-24' })
    Object.assign(buffer.lines[0]!, { costPolicy: 'KEEP', lots: [lot({ quantity: '4', manufactureDate: '2026-11-01' }), lot({ lotNumber: 'L-2', quantity: '2' })] })
    Object.assign(buffer.lines[1]!, { quantity: '7', amount: '20', taxBasis: 'EXCLUDES_TAX', overReceiptNote: ' llegaron 2 de más ' })
    expect(serializeReceipt(buffer)).toEqual({
      orderId: 'order-1', supplierId: 'supplier-1', supplierInvoiceNumber: 'FAC-1234', receivedAt: new Date('2026-12-09T10:00').toISOString(),
      costPolicy: 'WEIGHTED_AVERAGE', payment: { status: 'OWED', dueDate: '2026-12-24' },
      lines: [
        { orderLineId: 'l-1', productId: 'p-1', variantId: null, quantity: 6, unitCost: { amount: '125.50', taxBasis: 'EXCLUDES_TAX' }, costPolicy: 'KEEP',
          lots: [{ lotNumber: 'L-1', expirationDate: '2027-06-30', manufactureDate: '2026-11-01', quantity: 4 }, { lotNumber: 'L-2', expirationDate: '2027-06-30', quantity: 2 }] },
        { orderLineId: 'l-4', productId: 'p-4', variantId: null, quantity: 7, unitCost: { amount: '20', taxBasis: 'EXCLUDES_TAX' }, overReceiptNote: 'llegaron 2 de más' },
      ],
    })
  })
  it('serializes a direct paid purchase without due date, branch cost policy, notes or lots', () => {
    const buffer = createReceiptBuffer(null)
    Object.assign(buffer, { supplierId: 'varios', receivedAt: '2026-12-09T10:00', paymentStatus: 'PAID', dueDate: '2026-12-24' })
    buffer.lines.push({ ...outsideLine({ id: 'p', name: 'Pan', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true, useLotsAndExpirations: false }), quantity: '3', amount: '20.00', taxBasis: 'EXCLUDES_TAX', overReceiptNote: 'ignorada' })
    expect(serializeReceipt(buffer)).toEqual({
      orderId: null, supplierId: 'varios', receivedAt: new Date('2026-12-09T10:00').toISOString(), payment: { status: 'PAID' },
      lines: [{ orderLineId: null, productId: 'p', variantId: null, quantity: 3, unitCost: { amount: '20.00', taxBasis: 'EXCLUDES_TAX' } }],
    })
  })
})

describe('optional receivedAt (§3.1)', () => {
  it('starts empty, is not required, and is omitted so the server stamps the time', () => {
    const buffer = { ...createReceiptBuffer(null), supplierId: 's', paymentStatus: 'PAID' as const }
    expect(buffer.receivedAt).toBe('')
    expect(paths(buffer)).not.toContain('/receivedAt')
    buffer.lines.push({ ...outsideLine({ id: 'p', name: 'Pan', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true, useLotsAndExpirations: false }), quantity: '1', amount: '1', taxBasis: 'EXCLUDES_TAX' })
    expect(serializeReceipt(buffer)).not.toHaveProperty('receivedAt')
    expect(paths({ ...buffer, receivedAt: 'no es fecha' })).toContain('/receivedAt')
  })
})
