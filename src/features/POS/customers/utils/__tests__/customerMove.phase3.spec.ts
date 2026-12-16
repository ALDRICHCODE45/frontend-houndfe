// ODD move-user-customer T4 — backend phase 3 (98cff68d): new codes in words.
import { describe, expect, it } from 'vitest'
import { CustomerMoveRequestError } from '../../api/customer-move.api'
import { customerMoveFailureOf, customerMovePending, targetBlockerText } from '../customerMove.utils'
import { customerArchiveErrorMessage } from '../../composables/useCustomerArchive'

const CTX = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', customerName: 'Prueba Cliente' }

describe('phase 3 codes in words', () => {
  it('LINKED_CUSTOMER_ARCHIVED: the linked record there is archived; restore it there', () => {
    expect(targetBlockerText([{ code: 'LINKED_CUSTOMER_ARCHIVED', message: 'x', cents: null, movedTo: null }], 'Sucursal Norte')).toBe(
      'Su ficha vinculada en Sucursal Norte está archivada: restáurala allá y vuelve a revisar.',
    )
  })

  it('422 CUSTOMER_COPY_INVALID: nothing moved, fix the data in the customer record', () => {
    const failure = customerMoveFailureOf(new CustomerMoveRequestError(422, 'CUSTOMER_COPY_INVALID'), CTX)
    expect(failure.title).toBe('Los datos de Prueba Cliente no se pueden copiar a Sucursal Norte')
    expect(failure.text).toContain('No se movió nada.')
    expect(failure.text).toContain('Corrige sus datos en esta ficha')
    expect(failure.action).toBe('none')
    expect(failure.blocksMove).toBe(true)
  })

  it('CONFLICT names the phase 3 sections (copies, targetMatches)', () => {
    expect(customerMoveFailureOf(new CustomerMoveRequestError(409, 'CONFLICT', ['copies', 'targetMatches']), CTX).text).toContain(
      'Cambió lo que se copia y los clientes parecidos de la otra sucursal.',
    )
  })

  it('onDuplicate is required: with matches and no choice it stays pending with its words', () => {
    const pending = customerMovePending({ targetMatches: [{ customerId: null, name: 'Prueba Oculta', matchedBy: ['email'] }] }, 'MOVE', null, { length: 10, valid: true, counter: '' }, 'Sucursal Norte')
    expect(pending.map((item) => item.anchor)).toEqual(['duplicate'])
  })

  it('restoring a moved customer (409 CUSTOMER_MOVED) is said in words', () => {
    const error = { isAxiosError: true, response: { status: 409, data: { statusCode: 409, error: 'CUSTOMER_MOVED', message: 'x', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } } }
    expect(customerArchiveErrorMessage(error, 'restore')).toBe('Este cliente se movió a Sucursal Norte: no se restaura aquí. Trabaja con su ficha de allá.')
  })

  it('pins: other archive/restore failures keep their words', () => {
    expect(customerArchiveErrorMessage({ isAxiosError: true, response: { status: 403, data: {} } }, 'restore')).toBe('Tu rol no puede restaurar clientes. Pide acceso a quien administra tu cuenta.')
    expect(customerArchiveErrorMessage({ isAxiosError: true, response: { status: 409, data: { error: 'OTHER' } } }, 'restore')).toBe('Puede ser un problema temporal de conexión. Reintenta en unos segundos.')
  })
})
