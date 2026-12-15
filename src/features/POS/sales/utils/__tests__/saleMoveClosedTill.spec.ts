// ODD move-sale T4 Part B item 1 (doc 79 §2, §3, §6, §7.2; phase 3/4): a closed (or counting) origin till is
// no longer a block — the money leaves it as a correction after the cut and the cut never changes — and the
// warning POST_CLOSE_CORRECTION is said in words in the money section and the summary. A cut older than the
// branch limit blocks with CLOSED_TILL_TOO_OLD, the limit in words.
import { describe, expect, it } from 'vitest'
import type { SaleMovePreview } from '../../interfaces/sale-move.types'
import { SaleMoveBlockedError } from '../../api/saleMove.api'
import { moveFailureOf } from '../saleMoveCommit.utils'
import {
  cashNotice,
  closedTillLimitDays,
  hasPostCloseCorrection,
  moneySummary,
  moveBlockerCopy,
  movePending,
  originClosedText,
  reasonState,
  type MoveChoices,
} from '../saleMove.utils'

const base: SaleMovePreview = {
  token: 't',
  expiresAt: null,
  saleId: 's1',
  folio: 'A-1',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-31',
  warnings: [],
  lines: [],
  customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] },
  payments: [
    { paymentId: 'cash', method: 'CASH', amountCents: 30000, originMethodName: null, targetMethodOptions: null },
    { paymentId: 'card', method: 'CARD_DEBIT', amountCents: 18900, originMethodName: 'T', targetMethodOptions: [{ paymentMethodId: 'm1', name: 'T', type: 'CARD_DEBIT', suggested: true }] },
  ],
  originTill: { cashSessionId: 'o', status: 'OPEN', registerName: 'Caja 1' },
  targetTills: [{ cashSessionId: 'n1', registerName: 'Caja 2', openedBy: 'Ana' }],
  totals: { subtotalCents: 0, discountCents: 0, totalCents: 48900, paidCents: 48900, changeDueCents: 0 },
}
const closed: SaleMovePreview = { ...base, warnings: ['POST_CLOSE_CORRECTION'], originTill: { cashSessionId: 'o', status: 'CLOSED', registerName: 'Caja 1' } }
const SENTENCE = 'El corte de Centro ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia.'
const ctx = { originName: 'Sucursal Centro', tillName: 'Caja 2' }

describe('B1 · closed origin till = correction after the cut (phase 3)', () => {
  it('the sentence', () => {
    expect(originClosedText('Sucursal Centro')).toBe(SENTENCE)
  })

  it('POST_CLOSE_CORRECTION from the preview warning or a CLOSED origin till', () => {
    expect(hasPostCloseCorrection(base)).toBe(false)
    expect(hasPostCloseCorrection(closed)).toBe(true)
    // The money sits in two tills: the origin till is open, another one is closed (§3 warnings).
    expect(hasPostCloseCorrection({ ...base, warnings: ['NEGATIVE_STOCK', 'POST_CLOSE_CORRECTION'] })).toBe(true)
  })

  it('it never blocks: nothing pending for it', () => {
    const choices: MoveChoices = { lines: {}, customer: null, methods: { card: 'm1' }, tillId: 'n1' }
    expect(movePending(closed, choices, reasonState('Error de sucursal'), 'Sucursal Centro')).toEqual([])
  })

  it('the money section says it, and what the destination till will expect', () => {
    expect(cashNotice(closed, ctx)).toEqual({
      tone: 'warning',
      text: `${SENTENCE} Tu Caja 2 de Norte esperará $300.00 más: asegúrate de que el efectivo esté ahí.`,
    })
  })

  it('the summary «Dinero» line says it too, with what leaves the till', () => {
    expect(moneySummary(closed, ctx)).toBe(
      `Lo que esta venta dejó en Caja 1 de Centro (Efectivo $300.00, Tarjeta de débito $189.00) sale como corrección después del corte y entra al registro de tu Caja 2 de Norte. ${SENTENCE}`,
    )
  })

  it('an open origin till with the warning (money in two tills) keeps its sentence and adds the correction', () => {
    const twoTills = { ...base, warnings: ['POST_CLOSE_CORRECTION'] }
    expect(moneySummary(twoTills, ctx)).toContain(SENTENCE)
    expect(cashNotice(twoTills, ctx)?.text).toContain(SENTENCE)
  })

  it('a preview without the warning reads exactly as before', () => {
    expect(moneySummary(base, ctx)).toBe(
      'Lo que esta venta dejó en Caja 1 de Centro (Efectivo $300.00, Tarjeta de débito $189.00) sale de su registro y entra al de tu Caja 2 de Norte. Un pago que no quedó registrado en esa caja no mueve dinero de caja.',
    )
    expect(cashNotice(base, ctx)?.text).toBe('Centro esperará $300.00 menos en su caja y tu Caja 2 de Norte $300.00 más: asegúrate de que el efectivo esté ahí.')
  })
})

describe('B1 · CLOSED_TILL_TOO_OLD (phase 4), the limit in words', () => {
  const blocker = { code: 'CLOSED_TILL_TOO_OLD', message: 'La caja donde está el dinero de la venta cerró su corte hace más de 30 días (límite de la sucursal): ya no se puede corregir moviendo la venta.' }
  const bctx = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte' }

  it('the limit: the branch setting when readable, else the server message, else unknown', () => {
    expect(closedTillLimitDays(blocker, 45)).toBe(45)
    expect(closedTillLimitDays(blocker, undefined)).toBe(30)
    expect(closedTillLimitDays({ code: 'CLOSED_TILL_TOO_OLD', message: null }, undefined)).toBeNull()
  })

  it('title with the limit from the server message', () => {
    const copy = moveBlockerCopy(blocker, 'sale', bctx)
    expect(copy.title).toBe('El corte se cerró hace más de 30 días: no se puede mover')
    expect(copy.why).toBe('Sucursal Centro permite corregir un corte cerrado hasta 30 días después; esta venta quedó en un corte más viejo.')
    expect(copy.next).toBe('Quien administra Sucursal Centro puede cambiar ese límite en Sistema › Punto de venta, o cancela esta venta aquí y regístrala en la sucursal correcta.')
  })

  it('the branch setting wins when readable; singular and zero read right', () => {
    expect(moveBlockerCopy(blocker, 'sale', { ...bctx, closedTillMaxDays: 7 }).title).toBe('El corte se cerró hace más de 7 días: no se puede mover')
    expect(moveBlockerCopy(blocker, 'sale', { ...bctx, closedTillMaxDays: 1 }).title).toBe('El corte se cerró hace más de 1 día: no se puede mover')
    expect(moveBlockerCopy(blocker, 'sale', { ...bctx, closedTillMaxDays: 0 }).title).toBe('El corte ya se cerró y esta sucursal no permite corregir cortes cerrados: no se puede mover')
  })

  it('without any known limit, still in words (never the code)', () => {
    const copy = moveBlockerCopy({ code: 'CLOSED_TILL_TOO_OLD', message: null }, 'sale', bctx)
    expect(copy.title).toBe('El corte se cerró hace más días de los que permite la sucursal: no se puede mover')
  })

  it('a refused move (422 MOVE_BLOCKED at the move) says it too', () => {
    const failure = moveFailureOf(new SaleMoveBlockedError(['CLOSED_TILL_TOO_OLD'], [blocker]), { ...bctx, preview: null })
    expect(failure.text).toContain('El corte se cerró hace más de 30 días: no se puede mover')
  })
})
