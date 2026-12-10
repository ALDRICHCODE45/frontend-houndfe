import { describe, expect, it } from 'vitest'
import {
  customerStoreCreditBlock,
  CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE,
  isCustomerHasActiveBackordersError,
  isCustomerHasOpenDebtError,
} from '../customerDeleteError'

// ODD restock-backorder S10 / backend L11: DELETE /customers/:id → 409 CUSTOMER_HAS_ACTIVE_BACKORDERS
// with body {statusCode, error, message, timestamp}.
const http = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status, data } })

describe('isCustomerHasActiveBackordersError', () => {
  it('matches the 409 with the code in `error`', () => {
    expect(
      isCustomerHasActiveBackordersError(
        http(409, {
          statusCode: 409,
          error: 'CUSTOMER_HAS_ACTIVE_BACKORDERS',
          message: 'Customer has active backorders',
          timestamp: '2026-11-20T18:00:00.000Z',
        }),
      ),
    ).toBe(true)
  })

  it('matches the 409 with the code in `code`', () => {
    expect(isCustomerHasActiveBackordersError(http(409, { code: 'CUSTOMER_HAS_ACTIVE_BACKORDERS' }))).toBe(true)
  })

  it('does not match another 409 code, another status or a non-HTTP error', () => {
    expect(isCustomerHasActiveBackordersError(http(409, { error: 'Conflict', message: 'x' }))).toBe(false)
    expect(isCustomerHasActiveBackordersError(http(409, { error: 'VERSION_CONFLICT' }))).toBe(false)
    expect(isCustomerHasActiveBackordersError(http(500, { error: 'CUSTOMER_HAS_ACTIVE_BACKORDERS' }))).toBe(false)
    expect(isCustomerHasActiveBackordersError(http(404, {}))).toBe(false)
    expect(isCustomerHasActiveBackordersError(new Error('Network Error'))).toBe(false)
    expect(isCustomerHasActiveBackordersError(null)).toBe(false)
  })
})

describe('CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE', () => {
  it('tells what to do in Spanish', () => {
    expect(CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE).toBe(
      'No se puede eliminar: este cliente tiene un pedido por reposición en espera o apartado. Cancélalo primero en Pedidos por reposición.',
    )
  })
})

// Handoff 49 §1.1 (D14): DELETE /customers/:id → 409 CUSTOMER_HAS_OPEN_DEBT while the customer owes money.
describe('isCustomerHasOpenDebtError', () => {
  it('matches the 409 with the code', () => {
    expect(
      isCustomerHasOpenDebtError(
        http(409, { statusCode: 409, error: 'CUSTOMER_HAS_OPEN_DEBT', message: 'El cliente tiene deuda pendiente' }),
      ),
    ).toBe(true)
  })

  it('does not match the backorder 409, another status or a non-HTTP error', () => {
    expect(isCustomerHasOpenDebtError(http(409, { error: 'CUSTOMER_HAS_ACTIVE_BACKORDERS' }))).toBe(false)
    expect(isCustomerHasOpenDebtError(http(400, { error: 'CUSTOMER_HAS_OPEN_DEBT' }))).toBe(false)
    expect(isCustomerHasOpenDebtError(new Error('Network Error'))).toBe(false)
  })
})

// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 13): 409 CUSTOMER_HAS_STORE_CREDIT.
// Verify note 4: the suggested text of doc 74 «Diferencias (T4)» 13, which names «Archivar».
describe('customerStoreCreditBlock', () => {
  it('reads details.balanceCents (root as fallback) and says what to do', () => {
    const body = { statusCode: 409, error: 'CUSTOMER_HAS_STORE_CREDIT', message: 'x', timestamp: 't', balanceCents: 12500, details: { balanceCents: 12500 } }
    expect(customerStoreCreditBlock(http(409, body))).toEqual({
      balanceCents: 12500,
      message: 'El cliente tiene saldo a favor de $125.00; no se puede eliminar. Archívalo o deja su saldo en cero.',
    })
    expect(customerStoreCreditBlock(http(409, { error: 'CUSTOMER_HAS_STORE_CREDIT', balanceCents: 900 }))?.balanceCents).toBe(900)
  })

  it('without the amount it still explains', () => {
    expect(customerStoreCreditBlock(http(409, { error: 'CUSTOMER_HAS_STORE_CREDIT' }))?.message).toBe(
      'El cliente tiene saldo a favor; no se puede eliminar. Archívalo o deja su saldo en cero.',
    )
  })

  it('null for any other answer', () => {
    expect(customerStoreCreditBlock(http(409, { error: 'CUSTOMER_HAS_OPEN_DEBT' }))).toBeNull()
    expect(customerStoreCreditBlock(http(422, { error: 'CUSTOMER_HAS_STORE_CREDIT' }))).toBeNull()
  })
})
