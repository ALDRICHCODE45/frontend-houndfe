// ODD move-sale T4 Part B item 2 (doc 79 §6, §7.1, §7.2): the corrections after a cut, read defensively
// (a missing value stays null, never invented), grouped per moved sale with the amount by method.
import { describe, expect, it } from 'vitest'
import {
  groupPostCloseCorrections,
  movementOtherBranchLine,
  movementTitle,
  parseDifferenceWithCorrections,
  parsePostCloseCorrections,
} from '../postCloseCorrections'

const CASH = {
  movementId: 'mv-1',
  kind: 'SALE_MOVED_OUT',
  saleId: 'sale-c',
  saleFolio: 'A-202612-000161',
  target: { tenantId: 'norte', branchName: 'Sucursal Norte', saleFolio: 'A-202612-000020' },
  method: 'CASH',
  channelKey: 'CASH',
  channelLabel: 'Efectivo',
  amountCents: 30000,
  deltaCents: -30000,
  by: { userId: 'u-1', name: 'Manager Centro' },
  at: '2026-12-14T20:05:00.000Z',
  reason: 'Prueba MV: se registró en Centro por error',
}
const CARD = { ...CASH, movementId: 'mv-2', method: 'CARD_DEBIT', channelKey: 'CARD', channelLabel: 'Tarjeta', amountCents: 18900, deltaCents: -18900 }

describe('postCloseCorrections', () => {
  it('parses rows; junk rows are dropped; unknown values stay null', () => {
    const rows = parsePostCloseCorrections([CASH, null, 'x', { movementId: 'mv-3', amountCents: 'oops' }, { ...CARD, by: null, target: null, reason: null }])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ movementId: 'mv-1', saleFolio: 'A-202612-000161', amountCents: 30000, channelLabel: 'Efectivo', by: { name: 'Manager Centro' } })
    expect(rows[1]).toMatchObject({ movementId: 'mv-2', by: null, target: null, reason: null })
    expect(parsePostCloseCorrections(undefined)).toEqual([])
    expect(parsePostCloseCorrections({})).toEqual([])
  })

  it('groups the payments of one moved sale, in the server order, with the amount by method', () => {
    const groups = groupPostCloseCorrections(parsePostCloseCorrections([CASH, CARD]))
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      key: 'sale-c',
      saleId: 'sale-c',
      title: 'Venta movida a Sucursal Norte · A-202612-000161',
      detail: 'Ahora A-202612-000020 en Sucursal Norte · por Manager Centro · 14 dic, 14:05',
      reason: 'Motivo: «Prueba MV: se registró en Centro por error»',
    })
    expect(groups[0]!.amounts).toEqual([
      { label: 'Efectivo', text: '−$300.00' },
      { label: 'Tarjeta', text: '−$189.00' },
    ])
  })

  it('a row without branch, folio or who still reads in words', () => {
    const [group] = groupPostCloseCorrections(parsePostCloseCorrections([{ ...CASH, saleFolio: null, target: null, by: null, at: null }]))
    expect(group!.title).toBe('Venta movida a otra sucursal · Venta sin folio')
    expect(group!.detail).toBe('')
  })

  it('the informative difference: null without corrections; numbers read; channels kept', () => {
    expect(parseDifferenceWithCorrections(null)).toBeNull()
    expect(parseDifferenceWithCorrections({ informative: true })).toBeNull()
    const diff = parseDifferenceWithCorrections({
      informative: true,
      expectedCashCents: 39000,
      correctionsCashCents: -39000,
      expectedCashWithCorrectionsCents: 0,
      differenceCents: -39000,
      differenceWithCorrectionsCents: 0,
      channels: [{ channelKey: 'CASH', channelLabel: 'Efectivo', method: 'CASH', differenceCents: -39000, correctionsCents: -39000, differenceWithCorrectionsCents: 0 }, 'junk'],
    })
    expect(diff).toEqual({
      differenceCents: -39000,
      correctionsCashCents: -39000,
      differenceWithCorrectionsCents: 0,
      channels: [{ channelKey: 'CASH', channelLabel: 'Efectivo', differenceCents: -39000, correctionsCents: -39000, differenceWithCorrectionsCents: 0 }],
    })
  })
})

describe('moved cash rows name the other branch (doc 79 §7.2)', () => {
  it('SALE_MOVED_OUT / IN with otherBranch: «Venta movida a/desde <sucursal>» and «Folio en <sucursal>: …»', () => {
    const out = { kind: 'SALE_MOVED_OUT', otherBranch: { tenantId: 'n', name: 'Sucursal Norte' }, otherFolio: 'A-202612-000020' }
    expect(movementTitle(out)).toBe('Venta movida a Sucursal Norte')
    expect(movementOtherBranchLine(out)).toBe('Folio en Norte: A-202612-000020')
    const inn = { kind: 'SALE_MOVED_IN', otherBranch: { tenantId: 'c', name: 'Sucursal Centro' }, otherFolio: 'A-202612-000161' }
    expect(movementTitle(inn)).toBe('Venta movida desde Sucursal Centro')
    expect(movementOtherBranchLine(inn)).toBe('Folio en Centro: A-202612-000161')
  })

  it('without otherBranch (older rows, unresolved) it reads as before', () => {
    expect(movementTitle({ kind: 'SALE_MOVED_OUT', otherBranch: null })).toBe('Venta movida a otra sucursal')
    expect(movementTitle({ kind: 'SALE_MOVED_IN' })).toBe('Venta movida desde otra sucursal')
    expect(movementOtherBranchLine({ kind: 'SALE_MOVED_IN' })).toBeNull()
    expect(movementTitle({ kind: 'CASH_IN' })).toBe('Entrada manual')
    expect(movementOtherBranchLine({ kind: 'CASH_IN', otherFolio: 'X' } as never)).toBeNull()
  })
})
