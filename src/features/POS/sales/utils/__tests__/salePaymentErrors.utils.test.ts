import { describe, it, expect } from 'vitest'
import type { ChargeDomainErrorCode } from '../../interfaces/sale.types'
import { getSalePaymentErrorAction } from '../salePaymentErrors.utils'

// TRIANGULATE (pos-sale-delivery S1): the union of valid charge error codes
// is closed via TS exhaustiveness on `Record<ChargeDomainErrorCode, ...>`,
// but this runtime loop is the safety net that catches a stale record if
// anyone adds a union member and forgets the inline entry. Every code must
// resolve to a defined action object.
const ALL_CHARGE_DOMAIN_ERROR_CODES: ChargeDomainErrorCode[] = [
  'AMBIGUOUS_PAYMENT_SHAPE',
  'TOO_MANY_PAYMENTS',
  'CREDIT_METHOD_NOT_VALID_IN_MULTI',
  'PAYMENT_AMOUNT_INSUFFICIENT',
  'PAYMENT_METHOD_NOT_SUPPORTED',
  'INVALID_CREDIT_CHARGE',
  'PAYMENT_AMOUNT_INVALID',
  'CUSTOMER_REQUIRED_FOR_CREDIT',
  'SALE_NOT_FOUND',
  'SALE_ALREADY_CONFIRMED',
  'PRICE_OUT_OF_DATE',
  'STOCK_INSUFFICIENT_AT_CONFIRM',
  'STOCK_RESERVED_FOR_BACKORDER',
  'IDEMPOTENCY_KEY_CONFLICT',
  'IDEMPOTENCY_KEY_IN_FLIGHT',
  'IDEMPOTENCY_KEY_REQUIRED',
  'SALE_NOT_CONFIRMABLE_FOR_PAYMENT',
  'NO_OUTSTANDING_DEBT',
  'PAYMENT_EXCEEDS_DEBT',
  'SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY',
  'SALE_STOCK_UNAVAILABLE',
  'CHANGE_EXCEEDS_CASH_TENDERED',
]

describe('getSalePaymentErrorAction', () => {
  // charge-change-cap S1-S2: the backend rejects a charge whose change is larger
  // than the cash tendered (card 1100 + cash 100 on 1000) with this 422.
  it('maps CHANGE_EXCEEDS_CASH_TENDERED to an inline action', () => {
    expect(getSalePaymentErrorAction('CHANGE_EXCEEDS_CASH_TENDERED')).toEqual({
      type: 'inline',
      message: 'El cambio no puede ser mayor que el efectivo entregado. Ajusta los montos.',
    })
  })

  it('maps inline validation errors', () => {
    const amount = getSalePaymentErrorAction('PAYMENT_AMOUNT_INVALID')
    const insufficient = getSalePaymentErrorAction('PAYMENT_AMOUNT_INSUFFICIENT')

    expect(amount.type).toBe('inline')
    expect(insufficient.type).toBe('inline')
    expect(insufficient.message).toBe(
      'Para dejar deuda, el anticipo debe incluir efectivo. Con tarjeta o transferencia cobra el total.',
    )
  })

  it('maps idempotency errors to retry/new-key actions', () => {
    const conflict = getSalePaymentErrorAction('IDEMPOTENCY_KEY_CONFLICT')
    const inFlight = getSalePaymentErrorAction('IDEMPOTENCY_KEY_IN_FLIGHT')

    expect(conflict.type).toBe('new-key')
    expect(inFlight.type).toBe('retry')
  })

  it('maps stale or sync debt errors to refetch action', () => {
    const stale = getSalePaymentErrorAction('PRICE_OUT_OF_DATE')
    const alreadyPaid = getSalePaymentErrorAction('NO_OUTSTANDING_DEBT')

    expect(stale.type).toBe('refetch')
    expect(alreadyPaid.type).toBe('refetch')
  })

  it('maps CUSTOMER_REQUIRED_FOR_CREDIT with updated actionable copy', () => {
    const customerRequired = getSalePaymentErrorAction('CUSTOMER_REQUIRED_FOR_CREDIT')

    expect(customerRequired.type).toBe('inline')
    expect(customerRequired.message).toBe('Asigna un cliente para registrar una venta con deuda')
    expect(customerRequired.message).not.toContain('próximamente')
  })

  // pos-sale-delivery S1 (CAP-DLV-2): the backend returns
  // `422 SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY` when the cashier toggles
  // "Entrega a domicilio" without an assigned shipping address. The toggle
  // gating (CAP-DLV-1) makes this a safety-net path; when it surfaces it
  // MUST map to a friendly inline action so the cashier is told what to
  // fix instead of seeing a raw error toast.
  it('maps SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY to a friendly inline action', () => {
    const action = getSalePaymentErrorAction('SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY')

    expect(action).toEqual({
      type: 'inline',
      message: 'Para entrega a domicilio asigna una dirección de envío.',
    })
  })

  it('SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY message names the actual fix (dirección de envío)', () => {
    const action = getSalePaymentErrorAction('SHIPPING_ADDRESS_REQUIRED_FOR_DELIVERY')

    expect(action.message).toContain('Para entrega a domicilio')
    expect(action.message).toContain('dirección de envío')
  })

  // O1 S7: 409 STOCK_INSUFFICIENT_AT_CONFIRM (journal charge/confirm) — the
  // draft is re-read and the cashier is told the stock fell short.
  it('pins STOCK_INSUFFICIENT_AT_CONFIRM as a refetch with its copy', () => {
    expect(getSalePaymentErrorAction('STOCK_INSUFFICIENT_AT_CONFIRM')).toEqual({
      type: 'refetch',
      message: 'No hay stock suficiente para confirmar. Recalculamos la venta.',
    })
  })

  // O1 S7: 422 SALE_STOCK_UNAVAILABLE is a fail-closed server fault (the
  // journal was not wired in). A generic error: not inline, not a retry, not a
  // refetch, and it never carries the raw server wording.
  it('maps SALE_STOCK_UNAVAILABLE to a generic, no-retry action', () => {
    const action = getSalePaymentErrorAction('SALE_STOCK_UNAVAILABLE')

    expect(action).toEqual({
      type: 'generic',
      message: 'No se pudo cobrar la venta. Avisa a soporte: reintentar no lo resuelve.',
    })
    expect(['retry', 'refetch', 'new-key', 'inline']).not.toContain(action.type)
  })

  // TRIANGULATE: every member of `ChargeDomainErrorCode` MUST resolve to a
  // defined action via `getSalePaymentErrorAction`. Catches a future
  // union-add that forgot the corresponding ERROR_ACTIONS entry.
  it.each(ALL_CHARGE_DOMAIN_ERROR_CODES)(
    'resolves a defined action for charge error code "%s"',
    (code) => {
      const action = getSalePaymentErrorAction(code)

      expect(action).toBeDefined()
      expect(typeof action.type).toBe('string')
      expect(action.type.length).toBeGreaterThan(0)
      expect(typeof action.message).toBe('string')
      expect(action.message.length).toBeGreaterThan(0)
    },
  )
})

describe('STOCK_RESERVED_FOR_BACKORDER (restock backorder S7)', () => {
  it('has its own action: reload the sale, a clear message that is not the confirm-time stock error', () => {
    const reserved = getSalePaymentErrorAction('STOCK_RESERVED_FOR_BACKORDER')
    const insufficient = getSalePaymentErrorAction('STOCK_INSUFFICIENT_AT_CONFIRM')
    expect(reserved.type).toBe('refetch')
    expect(reserved.message).toContain('apartadas para pedidos por reposición')
    expect(reserved.message).not.toBe(insufficient.message)
    expect(reserved.message).not.toMatch(/sin stock|insuficiente/i)
  })
})
