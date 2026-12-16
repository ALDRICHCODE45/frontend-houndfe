// ODD move-user-customer T4 (backend after 80335f2c): 409 CUSTOMER_MOVED on edit, «Copiar a» and delete
// of a moved customer, in words. Every other customer-write message is pinned unchanged.
import { describe, expect, it } from 'vitest'
import { mapCustomerDomainError } from '../customerFormError'

const moved = { isAxiosError: true, response: { status: 409, data: { statusCode: 409, error: 'CUSTOMER_MOVED', message: 'Este cliente se movió a Norte.', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } } }

describe('mapCustomerDomainError — CUSTOMER_MOVED', () => {
  it('says where it went and that it is worked there', () => {
    expect(mapCustomerDomainError(moved)).toEqual({
      message: 'Este cliente se movió a Sucursal Norte: ya no se cambia aquí. Trabaja con su ficha de allá.',
      fields: {},
    })
  })
  it('pins: other answers are read as before', () => {
    expect(mapCustomerDomainError({ response: { data: { message: 'email already exists' } } })).toEqual({
      message: 'email already exists',
      fields: { email: 'Ya existe un cliente con ese correo electrónico.' },
    })
    expect(mapCustomerDomainError(new Error('x'))).toEqual({ message: 'No pudimos guardar el cliente. Reintenta en unos segundos.', fields: {} })
  })
})
