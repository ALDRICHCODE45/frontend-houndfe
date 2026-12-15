/**
 * ODD move-user-customer T4 (doc 80 §4.4): assigning a customer that moved to another branch answers
 * 409 CUSTOMER_MOVED wherever it happens (sale draft, «Nueva venta», quotation, conversions). Each rule
 * pinned; every other assignment failure keeps its words.
 */
import { describe, expect, it } from 'vitest'
import { DraftCustomerAssignmentError } from '../../composables/useDraftCustomerAssignment'
import { mapCustomerAssignmentErrorMessage } from '../customerAssignmentErrors'
import { customerMovedMessage, readCustomerMoved } from '../customerMovedError'

function axiosError(status: number, data: unknown) {
  return Object.assign(new Error(`HTTP ${status}`), { code: 'ERR_BAD_REQUEST', isAxiosError: true, response: { status, data } })
}

describe('readCustomerMoved (doc 80 §4.4 @ 7cef17cf: the code is in `error`)', () => {
  const BODY = { statusCode: 409, error: 'CUSTOMER_MOVED', message: 'Este cliente se movió a Norte.', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' }, timestamp: 'now' }
  it('reads the real 409 body with where it went and the record there', () => {
    expect(readCustomerMoved(axiosError(409, BODY))).toEqual({ branchName: 'Sucursal Norte', tenantId: 'n', customerId: 'c-n' })
  })
  it('without movedTo it still says it moved', () => {
    expect(readCustomerMoved(axiosError(409, { ...BODY, movedTo: null }))).toEqual({ branchName: null, tenantId: null, customerId: null })
  })
  it('a blocker-style `code` is not a domain error (tightened)', () => {
    expect(readCustomerMoved(axiosError(409, { code: 'CUSTOMER_MOVED' }))).toBeNull()
  })
  it('anything else is not a moved customer', () => {
    expect(readCustomerMoved(axiosError(409, { error: 'CUSTOMER_ARCHIVED' }))).toBeNull()
    expect(readCustomerMoved(new Error('boom'))).toBeNull()
    expect(readCustomerMoved(undefined)).toBeNull()
  })
})

describe('customerMovedMessage', () => {
  it('says where it went and what to do', () => {
    expect(customerMovedMessage({ branchName: 'Sucursal Norte', tenantId: 'n', customerId: 'c-n' })).toBe('Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.')
    expect(customerMovedMessage({ branchName: null, tenantId: null, customerId: null })).toBe('Este cliente se movió a otra sucursal: ya no se le puede vender aquí. Trabaja con su ficha de allá.')
  })
})

describe('mapCustomerAssignmentErrorMessage — CUSTOMER_MOVED (sale draft, «Nueva venta»)', () => {
  it('a raw 409 CUSTOMER_MOVED is said in words with the branch', () => {
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { error: 'CUSTOMER_MOVED', movedTo: { name: 'Sucursal Norte' } }))).toBe(
      'Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.',
    )
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { error: 'CUSTOMER_MOVED', movedTo: null }))).toContain('se movió a otra sucursal')
  })

  it('pins every other path unchanged', () => {
    expect(mapCustomerAssignmentErrorMessage(new DraftCustomerAssignmentError('CUSTOMER_ARCHIVED'))).toBe('Este cliente está archivado. Restáuralo para asignarle ventas.')
    expect(mapCustomerAssignmentErrorMessage(axiosError(404, { error: 'CUSTOMER_NOT_FOUND' }))).toBe('No se encontró el cliente. Recarga la lista.')
    // A domain `code` other than CUSTOMER_MOVED still reads as before (the transport code → fallback).
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { code: 'SOMETHING_ELSE' }))).toBe('No se pudo completar la operación')
    expect(mapCustomerAssignmentErrorMessage(new Error('boom'))).toBe('No se pudo completar la operación')
  })
})
