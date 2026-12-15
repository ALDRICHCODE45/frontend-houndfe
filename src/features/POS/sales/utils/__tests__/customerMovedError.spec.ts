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

describe('readCustomerMoved', () => {
  it('reads CUSTOMER_MOVED from `error` or `code`, with where it went', () => {
    expect(readCustomerMoved(axiosError(409, { error: 'CUSTOMER_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte' } }))).toEqual({ branchName: 'Sucursal Norte' })
    expect(readCustomerMoved(axiosError(409, { code: 'CUSTOMER_MOVED', movedTo: { tenantName: 'Sucursal Norte' } }))).toEqual({ branchName: 'Sucursal Norte' })
    expect(readCustomerMoved(axiosError(409, { code: 'CUSTOMER_MOVED' }))).toEqual({ branchName: null })
  })
  it('anything else is not a moved customer', () => {
    expect(readCustomerMoved(axiosError(409, { error: 'CUSTOMER_ARCHIVED' }))).toBeNull()
    expect(readCustomerMoved(new Error('boom'))).toBeNull()
    expect(readCustomerMoved(undefined)).toBeNull()
  })
})

describe('customerMovedMessage', () => {
  it('says where it went and what to do', () => {
    expect(customerMovedMessage({ branchName: 'Sucursal Norte' })).toBe('Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.')
    expect(customerMovedMessage({ branchName: null })).toBe('Este cliente se movió a otra sucursal: ya no se le puede vender aquí. Trabaja con su ficha de allá.')
  })
})

describe('mapCustomerAssignmentErrorMessage — CUSTOMER_MOVED (sale draft, «Nueva venta»)', () => {
  it('a raw 409 CUSTOMER_MOVED is said in words with the branch', () => {
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { error: 'CUSTOMER_MOVED', movedTo: { name: 'Sucursal Norte' } }))).toBe(
      'Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.',
    )
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { code: 'CUSTOMER_MOVED' }))).toContain('se movió a otra sucursal')
  })

  it('pins every other path unchanged', () => {
    expect(mapCustomerAssignmentErrorMessage(new DraftCustomerAssignmentError('CUSTOMER_ARCHIVED'))).toBe('Este cliente está archivado. Restáuralo para asignarle ventas.')
    expect(mapCustomerAssignmentErrorMessage(axiosError(404, { error: 'CUSTOMER_NOT_FOUND' }))).toBe('No se encontró el cliente. Recarga la lista.')
    // A domain `code` other than CUSTOMER_MOVED still reads as before (the transport code → fallback).
    expect(mapCustomerAssignmentErrorMessage(axiosError(409, { code: 'SOMETHING_ELSE' }))).toBe('No se pudo completar la operación')
    expect(mapCustomerAssignmentErrorMessage(new Error('boom'))).toBe('No se pudo completar la operación')
  })
})
