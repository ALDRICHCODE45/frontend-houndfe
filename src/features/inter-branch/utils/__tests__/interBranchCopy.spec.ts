// linked-customers T3a (handoff 76 §9 correction note, §9.8). Risk item 1: the DIRECTION of every
// sentence. The store credit of Centro is Centro's debt with the customer; when Norte spends it, Norte
// delivered goods without charging them, so CENTRO OWES NORTE (debtor = source branch of the store
// credit, creditor = selling branch). A swapped debtor/creditor must fail here.
import { describe, expect, it } from 'vitest'
import type { InterBranchMovement } from '../../interfaces/interBranch.types'
import {
  balanceSentence,
  movementDetail,
  movementSentence,
  settlementErrorMessage,
  settlementAmountError,
  settlementDialogCopy,
} from '../interBranchCopy'

const CENTRO = { tenantId: 'centro', name: 'Sucursal Centro' }
const NORTE = { tenantId: 'norte', name: 'Sucursal Norte' }

const movement = (over: Partial<InterBranchMovement>): InterBranchMovement => ({
  id: 'm-1',
  kind: 'USE',
  amountCents: 20000,
  debtor: CENTRO,
  creditor: NORTE,
  sale: { id: 's-1', folio: 'N-12' },
  customer: { name: 'Ana López' },
  note: null,
  by: { id: 'u-1', name: 'Cajera Norte' },
  at: '2026-12-12T16:00:00.000Z',
  ...over,
})

describe('balanceSentence: debtor first, «le debe … a» creditor', () => {
  it('reads «Sucursal Centro le debe $200.00 a Sucursal Norte» when Centro is the debtor', () => {
    expect(balanceSentence({ debtor: CENTRO, creditor: NORTE, netCents: 20000 })).toBe(
      'Sucursal Centro le debe $200.00 a Sucursal Norte',
    )
  })

  it('never reads the reverse for the same row', () => {
    expect(balanceSentence({ debtor: CENTRO, creditor: NORTE, netCents: 20000 })).not.toContain('Sucursal Norte le debe')
  })

  it('follows the row when the debt is the other way round', () => {
    expect(balanceSentence({ debtor: NORTE, creditor: CENTRO, netCents: 1500 })).toBe('Sucursal Norte le debe $15.00 a Sucursal Centro')
  })
})

describe('movementSentence: who used whose store credit, and who owes whom', () => {
  it('USE: the creditor (selling branch) used the debtor’s (source) store credit', () => {
    expect(movementSentence(movement({}))).toBe('Sucursal Norte usó $200.00 del saldo a favor de Sucursal Centro')
    expect(movementDetail(movement({}))).toBe('Ahora Sucursal Centro le debe esto a Sucursal Norte.')
  })

  it('USE with the roles swapped reads the other way (a swap would fail the test above)', () => {
    const swapped = movement({ debtor: NORTE, creditor: CENTRO })
    expect(movementSentence(swapped)).toBe('Sucursal Centro usó $200.00 del saldo a favor de Sucursal Norte')
    expect(movementDetail(swapped)).toBe('Ahora Sucursal Norte le debe esto a Sucursal Centro.')
  })

  it('REVERSAL: a cancellation took back what the debtor owed', () => {
    expect(movementSentence(movement({ kind: 'REVERSAL' }))).toBe('Se canceló un uso de $200.00 del saldo a favor de Sucursal Centro en Sucursal Norte')
    expect(movementDetail(movement({ kind: 'REVERSAL' }))).toBe('Sucursal Centro ya no le debe esto a Sucursal Norte.')
  })

  it('SETTLEMENT: the debtor paid the creditor (a record, no money moved by the system)', () => {
    const row = movement({ kind: 'SETTLEMENT', amountCents: 15000, sale: null, customer: null, note: 'Transferencia 12 dic' })
    expect(movementSentence(row)).toBe('Sucursal Centro le pagó $150.00 a Sucursal Norte')
    expect(movementDetail(row)).toBe('Liquidación registrada: Transferencia 12 dic')
  })

  it('SETTLEMENT without a note', () => {
    const row = movement({ kind: 'SETTLEMENT', sale: null, customer: null })
    expect(movementDetail(row)).toBe('Liquidación registrada.')
  })

  it('an unknown kind still lists in neutral words', () => {
    expect(movementSentence(movement({ kind: 'OTHER' }))).toBe('Movimiento de $200.00 entre Sucursal Centro y Sucursal Norte')
  })
})

describe('settlement dialog (record only)', () => {
  it('names the debtor paying the creditor and says nothing moves', () => {
    const copy = settlementDialogCopy({ debtor: CENTRO, creditor: NORTE, netCents: 20000 })
    expect(copy.title).toBe('Registrar liquidación')
    expect(copy.question).toBe('¿Sucursal Centro ya le pagó a Sucursal Norte?')
    expect(copy.owes).toBe('Hoy Sucursal Centro le debe $200.00 a Sucursal Norte.')
    expect(copy.recordOnly).toBe('Esto solo deja registrado el pago entre sucursales: no mueve dinero de ninguna caja ni saldo a favor de clientes.')
  })

  it('caps the amount at what the debtor owes today', () => {
    const row = { debtor: CENTRO, creditor: NORTE, netCents: 20000 }
    expect(settlementAmountError(null, row)).toBe('Escribe un monto mayor a $0.00.')
    expect(settlementAmountError(0, row)).toBe('Escribe un monto mayor a $0.00.')
    expect(settlementAmountError(20001, row)).toBe('No puede pasar de $200.00, lo que Sucursal Centro le debe hoy a Sucursal Norte.')
    expect(settlementAmountError(20000, row)).toBeNull()
  })
})

describe('settlementErrorMessage', () => {
  const row = { debtor: CENTRO, creditor: NORTE, netCents: 20000 }
  const fail = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })

  it('422 SETTLEMENT_EXCEEDS_BALANCE says what is owed today, in the right direction', () => {
    expect(settlementErrorMessage(fail(422, { error: 'SETTLEMENT_EXCEEDS_BALANCE', netCents: 5000, details: { netCents: 5000 } }), row)).toBe(
      'No se registró: hoy Sucursal Centro le debe $50.00 a Sucursal Norte y el monto pasa de eso. Revisa el monto.',
    )
  })

  it('422 with nothing owed in that direction', () => {
    expect(settlementErrorMessage(fail(422, { error: 'SETTLEMENT_EXCEEDS_BALANCE', details: { netCents: 0 } }), row)).toBe(
      'No se registró: hoy Sucursal Centro no le debe nada a Sucursal Norte.',
    )
  })

  it('403 names the permission and the two branches', () => {
    expect(settlementErrorMessage(fail(403, { error: 'INSUFFICIENT_PERMISSIONS' }), row)).toBe(
      'No se registró: necesitas el permiso «Registrar liquidaciones entre sucursales» en Sucursal Centro o en Sucursal Norte.',
    )
  })

  it('anything else asks to retry', () => {
    expect(settlementErrorMessage(new Error('network'), row)).toBe('No se pudo registrar la liquidación. Revisa tu conexión e intenta de nuevo.')
  })
})
