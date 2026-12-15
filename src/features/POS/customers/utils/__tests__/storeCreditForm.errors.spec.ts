// F6 (S6): store-credit write errors speak of permissions, never roles.
import { describe, expect, it } from 'vitest'
import { storeCreditWriteErrorMessage } from '../storeCreditForm'

const forbidden = { isAxiosError: true, response: { status: 403, data: { error: 'INSUFFICIENT_PERMISSIONS' } } }

describe('storeCreditWriteErrorMessage — 403', () => {
  it.each(['adjust', 'payout'] as const)('%s: names the permission, not the role', (action) => {
    const message = storeCreditWriteErrorMessage(forbidden, action)
    expect(message).toMatch(/^No tienes permiso para /)
    expect(message).not.toMatch(/rol/i)
  })
})

// ODD move-user-customer T4 (backend 95b46574): a store-credit write on a moved customer → 409 CUSTOMER_MOVED.
describe('storeCreditWriteErrorMessage — CUSTOMER_MOVED', () => {
  const moved = { isAxiosError: true, response: { status: 409, data: { statusCode: 409, error: 'CUSTOMER_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } } }
  it('says where it went for adjust and payout', () => {
    expect(storeCreditWriteErrorMessage(moved, 'adjust')).toBe('Este cliente se movió a Sucursal Norte: su saldo a favor ya no se cambia aquí. Trabaja con su ficha de allá.')
    expect(storeCreditWriteErrorMessage(moved, 'payout')).toBe('Este cliente se movió a Sucursal Norte: su saldo a favor ya no se cambia aquí. Trabaja con su ficha de allá.')
  })
  it('pins: a 409 with another code keeps the generic message', () => {
    expect(storeCreditWriteErrorMessage({ isAxiosError: true, response: { status: 409, data: { error: 'OTHER' } } }, 'adjust')).toBe('No se pudo ajustar el saldo. Revisa tu conexión e intenta de nuevo.')
  })
})
