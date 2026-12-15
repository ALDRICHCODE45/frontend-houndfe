// ODD move-sale T3 (doc 79 §5, §11; board 06 «Kardex … en las dos sucursales»): the rows of a moved
// sale name the other branch and both folios in words; every other row is unchanged.
import { describe, expect, it } from 'vitest'
import type { StockMovement } from '../../interfaces/inventory.types'
import { buildKardexRows, movementTypeLabel } from '../kardex'

const MOVE = {
  originTenantId: 'centro',
  originBranchName: 'Sucursal Centro',
  originFolio: 'A-202612-000157',
  targetTenantId: 'norte',
  targetBranchName: 'Sucursal Norte',
  targetFolio: 'A-202612-000031',
}

const movement = (patch: Partial<StockMovement> & { id: string }): StockMovement => ({
  type: 'SALE_MOVE_RETURN', bucket: 'PRODUCT', productId: 'p1', variantId: null, lotId: null,
  labels: { product: 'Shampoo Prueba MV', variant: null, lot: null }, delta: 1, balanceAfter: 4, productBalanceAfter: 4,
  reason: null, note: null, removalCause: null, group: { type: 'SALE', id: 'sale-c' },
  actor: { displayName: 'Laura' }, createdAt: '2026-12-14T16:16:00.000Z', saleId: 'sale-c', saleFolio: 'A-202612-000157', ...patch,
})

describe('moved sale rows in the kardex', () => {
  it('origin: «Venta movida a Sucursal Norte», the folio there as detail, its own folio as the sale link', () => {
    const [row] = buildKardexRows([movement({ id: 'r', move: MOVE })], new Set())
    expect(row).toMatchObject({
      typeLabel: 'Venta movida a Sucursal Norte',
      detail: 'Folio en Norte: A-202612-000031',
      saleId: 'sale-c',
      saleFolio: 'A-202612-000157',
      deltaText: '+1',
    })
  })

  it('destination: «Venta movida desde Sucursal Centro» with its folio and the one it had there; negative is shown signed', () => {
    const [row] = buildKardexRows(
      [movement({ id: 's', type: 'SALE_MOVE_SALE', delta: -1, balanceAfter: -1, productBalanceAfter: -1, saleId: 'sale-n', saleFolio: 'A-202612-000031', move: MOVE })],
      new Set(),
    )
    expect(row).toMatchObject({
      typeLabel: 'Venta movida desde Sucursal Centro',
      detail: 'Folio en Centro: A-202612-000157',
      deltaText: '−1',
      balanceText: '-1',
    })
  })

  it('without the move details (older row) it still says it in words', () => {
    expect(movementTypeLabel('SALE_MOVE_RETURN')).toBe('Venta movida a otra sucursal')
    expect(movementTypeLabel('SALE_MOVE_SALE')).toBe('Venta movida desde otra sucursal')
    const [row] = buildKardexRows([movement({ id: 'r' })], new Set())
    expect(row).toMatchObject({ typeLabel: 'Venta movida a otra sucursal', detail: '' })
  })

  it('a plain sale row is unchanged (regression)', () => {
    const [row] = buildKardexRows([movement({ id: 'v', type: 'SALE', delta: -1 })], new Set())
    expect(row).toMatchObject({ typeLabel: 'Venta', detail: '', saleFolio: 'A-202612-000157' })
  })
})
