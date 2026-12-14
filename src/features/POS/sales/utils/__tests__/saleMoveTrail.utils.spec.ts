// ODD move-sale T3 (S4, S7; doc 79 §7, §11; board 06): the trail of a moved sale in words.
import { afterEach, describe, expect, it } from 'vitest'
import {
  isSaleMovedError,
  moveDoneCopy,
  movedBadgeLabel,
  movedFromBanner,
  movedToBanner,
  moveHistoryEvents,
  readMoveDone,
  rememberMoveDone,
  type SaleMoveDoneRecord,
} from '../saleMoveTrail.utils'
import type { SaleMoveLink } from '../../interfaces/sale-move.types'

const movedTo: SaleMoveLink = {
  tenantId: 'norte',
  branchName: 'Sucursal Norte',
  saleId: 'sale-n',
  folio: 'A-202612-000031',
  by: { userId: 'u', name: 'Laura Méndez' },
  at: '2026-12-14T16:16:00.000Z',
  reason: 'Se registró en Centro por error',
}
const done: SaleMoveDoneRecord = {
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  targetSaleId: 'sale-n',
  targetFolio: 'A-202612-000031',
  warnings: ['IMAGES_NOT_COPIED', 'NEGATIVE_STOCK'],
  confirmedByRead: false,
}

afterEach(() => sessionStorage.clear())

describe('SALE_MOVED from any action', () => {
  it('recognises the server code in any shape', () => {
    expect(isSaleMovedError({ response: { status: 422, data: { error: 'SALE_MOVED' } } })).toBe(true)
    expect(isSaleMovedError({ response: { data: { code: 'SALE_MOVED' } } })).toBe(true)
    expect(isSaleMovedError(Object.assign(new Error('x'), { code: 'SALE_MOVED' }))).toBe(true)
    expect(isSaleMovedError({ response: { data: { error: 'SALE_CANCELED' } } })).toBe(false)
    expect(isSaleMovedError(null)).toBe(false)
  })
})

describe('right after moving', () => {
  it('names the new folio and every warning in words', () => {
    expect(moveDoneCopy(done)).toEqual({
      title: 'Venta movida a Sucursal Norte',
      lines: [
        'Ahora es A-202612-000031 en Norte.',
        'Aviso: un producto quedó con stock negativo en Norte; queda anotado en su kardex.',
        'Los productos copiados llegaron a Norte sin imágenes: puedes subirlas allá.',
      ],
    })
  })

  it('confirmed through the sale without the folio yet: says where it is', () => {
    expect(moveDoneCopy({ ...done, targetFolio: null, targetSaleId: null, warnings: [], confirmedByRead: true }).lines).toEqual([
      'Ya quedó en Norte con un folio nuevo; búscala en sus ventas.',
    ])
  })

  it('is kept per branch and sale in this tab only', () => {
    rememberMoveDone('centro', 'sale-1', done)
    expect(readMoveDone('centro', 'sale-1')).toEqual(done)
    expect(readMoveDone('norte', 'sale-1')).toBeNull()
    sessionStorage.setItem('hf-sale-move-done:centro:bad', '{nope')
    expect(readMoveDone('centro', 'bad')).toBeNull()
  })
})

describe('banners (board 06)', () => {
  it('origin with movedTo: folio there, who, when, why, read-only, and «Ver en Norte»', () => {
    const copy = movedToBanner(movedTo, null, 'Sucursal Centro')
    expect(copy.title).toBe('Esta venta se movió a Sucursal Norte')
    expect(copy.lines[0]).toBe('Ahora es A-202612-000031 en Norte.')
    expect(copy.lines[1]).toMatch(/^La movió Laura Méndez el 14 dic, \d{2}:\d{2}\. Motivo: «Se registró en Centro por error»\.$/)
    expect(copy.lines[2]).toContain('Sus productos volvieron al stock de Centro')
    expect(copy.lines[2]).toContain('no se puede cobrar, comentar, cancelar, reasignar ni volver a mover')
    expect(copy.open).toEqual({ tenantId: 'norte', saleId: 'sale-n', label: 'Ver en Norte' })
  })

  it('no readable saleId there: no «Ver en …»', () => {
    expect(movedToBanner({ ...movedTo, saleId: null }, done, 'Sucursal Centro').open).toBeNull()
  })

  it('phase 2 backend (no movedTo): what this tab moved, or plainly «otra sucursal»', () => {
    expect(movedToBanner(null, done, 'Sucursal Centro')).toMatchObject({ title: 'Esta venta se movió a Sucursal Norte', open: { label: 'Ver en Norte' } })
    const bare = movedToBanner(null, null, 'Sucursal Centro')
    expect(bare.title).toBe('Esta venta se movió a otra sucursal')
    expect(bare.open).toBeNull()
    expect(movedBadgeLabel(null, null)).toBe('Movida a otra sucursal')
    expect(movedBadgeLabel(movedTo, null)).toBe('Movida a Norte')
  })

  it('destination: «Movida desde Sucursal Centro» with the old folio', () => {
    const copy = movedFromBanner({ ...movedTo, tenantId: 'centro', branchName: 'Sucursal Centro', saleId: 'sale-1', folio: 'A-202612-000157' })
    expect(copy.title).toBe('Movida desde Sucursal Centro')
    expect(copy.lines[0]).toBe('Viene de Sucursal Centro, donde era A-202612-000157.')
    expect(copy.open).toEqual({ tenantId: 'centro', saleId: 'sale-1', label: 'Ver en Centro' })
  })
})

describe('history entries', () => {
  it('one entry per side the sale knows, with actor and reason', () => {
    const from = { ...movedTo, branchName: 'Sucursal Centro', folio: 'A-157' }
    expect(moveHistoryEvents(movedTo, from)).toEqual([
      { id: 'move-from', kind: 'move', at: movedTo.at, label: 'Llegó movida desde Sucursal Centro · era A-157', actor: 'Laura Méndez', reason: 'Motivo: Se registró en Centro por error' },
      { id: 'move-to', kind: 'move', at: movedTo.at, label: 'Movió la venta a Sucursal Norte · ahora A-202612-000031', actor: 'Laura Méndez', reason: 'Motivo: Se registró en Centro por error' },
    ])
    expect(moveHistoryEvents(null, null)).toEqual([])
  })
})
