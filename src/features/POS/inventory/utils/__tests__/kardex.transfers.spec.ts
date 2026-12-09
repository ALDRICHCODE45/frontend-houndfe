import { describe, expect, it } from 'vitest'
import type { StockMovement } from '../../interfaces/inventory.types'
import { buildKardexRows, movementTypeLabel } from '../kardex'

const movement = (patch: Partial<StockMovement> & { id: string }): StockMovement => ({
  type: 'TRANSFER_OUT', bucket: 'LOT', productId: 'p1', variantId: null, lotId: 'l1',
  labels: { product: 'Amoxicilina', variant: null, lot: 'AMX-2611' }, delta: -8, balanceAfter: 0, productBalanceAfter: 4,
  reason: null, note: 'T-0235', removalCause: null, group: { type: 'TRANSFER', id: 't-235' },
  actor: { displayName: 'Rita' }, createdAt: '2026-12-09T16:40:00.000Z', saleId: null, saleFolio: null, ...patch,
})
// Handoff 71 §8: the backend does not translate movement types; the labels live here.
describe('transfer movements in the kardex', () => {
  it.each([
    ['TRANSFER_OUT', 'Salida por traspaso'],
    ['TRANSFER_IN', 'Entrada por traspaso'],
    ['TRANSFER_OUT_REVERSAL', 'Reversa de traspaso'],
    ['TRANSFER_SHORTAGE_RETURN', 'Devolución de faltante'],
  ] as const)('names %s «%s»', (type, label) => {
    expect(movementTypeLabel(type)).toBe(label)
  })
  it('folds the buckets of one transfer into one row whose single link names the folio (audit B12: «Ver T-0235»)', () => {
    const rows = buildKardexRows([movement({ id: 'b', lotId: 'l2', labels: { product: 'Amoxicilina', variant: null, lot: 'AMX-2702' }, delta: -4 }), movement({ id: 'a' })], new Set())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'group', typeLabel: 'Salida por traspaso', delta: -12, transferId: 't-235', transferFolio: 'T-0235', receiptId: null, detail: '' })
  })
  it('links no transfer for other movements', () => {
    const rows = buildKardexRows([movement({ id: 'x', type: 'ADJUSTMENT', group: { type: 'ADJUSTMENT', id: 'adj' } })], new Set())
    expect(rows[0]!.transferId).toBeNull()
    expect(rows[0]!.transferFolio).toBeNull()
  })
})
