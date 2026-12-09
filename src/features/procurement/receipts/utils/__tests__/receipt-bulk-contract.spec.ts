/**
 * bulk-selling T3 contract update (handoff 69 §2, §3.2, §9.13; 73 §10.1): purchase order lines carry soldInBulk,
 * quantityScale and displayUnit read live from the product, and RECEIPT_STOCK_CONSUMED shortages carry their scale and
 * display texts. The front end prefers those fields and keeps its own lookup / helper only as a fallback.
 */
import { describe, expect, it } from 'vitest'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { stockConsumedDetail } from '../receipt-errors'
import { createReceiptBuffer, serializeReceipt } from '../receipt-form'

const order = (lines: PurchaseOrder['lines']): PurchaseOrder => ({
  id: 'o', version: 1, status: 'CONFIRMED', supplierId: 's', note: null, location: { detail: null }, lines, createdAt: '', updatedAt: '',
  supplierDisplaySnapshot: null, lineDisplaySnapshots: lines.map(line => ({ lineId: line.lineId, productName: line.lineId, variantName: null, unit: 'KILOGRAMO' })),
  lineSubtotals: [], locationSnapshot: { tenantId: 't', tenantName: 'Centro', detail: null }, validation: { issues: [] },
  supplierCurrentVersion: 1, referenceToken: null, canConfirm: false, confirmedAt: null, confirmedBy: null, cancelledAt: null, cancelledBy: null,
})
const line = (lineId: string, patch: Partial<PurchaseOrder['lines'][number]>): PurchaseOrder['lines'][number] => ({
  lineId, productId: `p-${lineId}`, variantId: null, orderedQuantity: '2.5', informedUnitCost: { amount: '80.00', currency: 'MXN', unit: 'KILOGRAMO', taxBasis: 'EXCLUDES_TAX' },
  receivedQuantity: '0', pendingQuantity: '2.5', closedQuantity: '0', useLotsAndExpirations: false, ...patch,
})

describe('bulk reading of the purchase order line (§2, §9.13)', () => {
  it('receives a line marked soldInBulk in kg without any lookup', () => {
    const buffer = createReceiptBuffer(order([line('k', { soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' })]))
    expect(buffer.lines[0]).toMatchObject({ bulk: { scale: 1000, unit: 'kg' }, quantity: '2.500', pendingQuantity: 2500 })
    expect(serializeReceipt({ ...buffer, paymentStatus: 'PAID' }).lines[0]!.quantity).toBe(2.5)
  })
  it('trusts the line over the fallback lookup: soldInBulk false keeps whole units', () => {
    const buffer = createReceiptBuffer(order([line('u', { soldInBulk: false, quantityScale: 1, displayUnit: null, orderedQuantity: '3', pendingQuantity: '3' })]), null, () => ({ scale: 1000, unit: 'kg' }))
    expect(buffer.lines[0]).toMatchObject({ bulk: null, quantity: '3', pendingQuantity: 3 })
  })
  it('falls back to the lookup only when the line lacks the fields (older backend)', () => {
    const buffer = createReceiptBuffer(order([line('old', {})]), null, productId => productId === 'p-old' ? { scale: 1000, unit: 'kg' } : null)
    expect(buffer.lines[0]).toMatchObject({ bulk: { scale: 1000, unit: 'kg' }, quantity: '2.500' })
  })
})

describe('RECEIPT_STOCK_CONSUMED shortages with display texts (§3.2)', () => {
  const error = (shortage: Record<string, unknown>) => ({ response: { status: 409, data: { error: 'RECEIPT_STOCK_CONSUMED', details: { shortages: [{ variantId: null, lotId: null, ...shortage }] } } } })
  const lines = [{ productId: 'p-bulk', variantId: null, productName: 'Croqueta granel', variantName: null, lots: [], quantityScale: 1000, displayUnit: 'kg' as const }]
  it('writes the server texts with their unit, without knowing the current scale', () => {
    expect(stockConsumedDetail(error({ productId: 'p-bulk', required: 1250, available: 400, quantityScale: 1000, displayUnit: 'kg', requiredDisplay: '1.250', availableDisplay: '0.400' }), lines))
      .toEqual(['Croqueta granel: se necesitan 1.250 kg y hay 0.400 kg'])
  })
  it('trusts the server scale when the product changed unit since the receipt (now in pieces)', () => {
    expect(stockConsumedDetail(error({ productId: 'p-bulk', required: 2, available: 1, quantityScale: 1, displayUnit: null, requiredDisplay: '2', availableDisplay: '1' }), lines))
      .toEqual(['Croqueta granel: se necesitan 2 y hay 1'])
  })
  it('keeps the integer text of a normal product', () => {
    const unit = [{ ...lines[0]!, productId: 'p-u', quantityScale: 1, displayUnit: null }]
    expect(stockConsumedDetail(error({ productId: 'p-u', required: 4, available: 1, quantityScale: 1, displayUnit: null, requiredDisplay: '4', availableDisplay: '1' }), unit))
      .toEqual(['Croqueta granel: se necesitan 4 y hay 1'])
  })
})
