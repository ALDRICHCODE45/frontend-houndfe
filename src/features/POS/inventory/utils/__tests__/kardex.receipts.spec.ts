import { describe, expect, it } from 'vitest'
import type { StockMovement } from '../../interfaces/inventory.types'
import { buildKardexRows, movementTypeLabel } from '../kardex'

const movement = (patch: Partial<StockMovement> & { id: string }): StockMovement => ({
  type: 'PURCHASE_RECEIPT', bucket: 'LOT', productId: 'p1', variantId: null, lotId: 'l1',
  labels: { product: 'Amoxicilina', variant: null, lot: 'L-1' }, delta: 4, balanceAfter: 4, productBalanceAfter: 10,
  reason: null, note: null, removalCause: null, group: { type: 'PURCHASE_RECEIPT', id: 'receipt-1' },
  actor: { displayName: 'Ana' }, createdAt: '2026-12-09T16:00:00.000Z', saleId: null, saleFolio: null, ...patch,
})
describe('purchase receipt movements in the kardex (handoff 69 §5)', () => {
  it.each([['PURCHASE_RECEIPT', 'Entrada por compra'], ['PURCHASE_RECEIPT_REVERSAL', 'Reversa de compra']] as const)('names %s «%s»', (type, label) => {
    expect(movementTypeLabel(type)).toBe(label)
  })
  it('folds the lots of one receipt into one row that links to the receipt', () => {
    const rows = buildKardexRows([movement({ id: 'b', lotId: 'l2', labels: { product: 'Amoxicilina', variant: null, lot: 'L-2' }, delta: 2 }), movement({ id: 'a' })], new Set())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'group', typeLabel: 'Entrada por compra', delta: 6, receiptId: 'receipt-1', saleId: null })
    const reversal = buildKardexRows([movement({ id: 'r', type: 'PURCHASE_RECEIPT_REVERSAL', delta: -4 })], new Set())
    expect(reversal[0]).toMatchObject({ kind: 'single', typeLabel: 'Reversa de compra', receiptId: 'receipt-1' })
  })
  it('links no receipt for other movements', () => {
    const rows = buildKardexRows([movement({ id: 'x', type: 'ADJUSTMENT', group: { type: 'ADJUSTMENT', id: 'adj' } })], new Set())
    expect(rows[0]!.receiptId).toBeNull()
  })
})
