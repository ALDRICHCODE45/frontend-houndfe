// bot-cancellations-refunds T6 (handoff 74 §7, §8.4, §11): reading the store-credit balance, the
// cap of a store-credit tender and the two charge errors of the POS.
import { describe, expect, it } from 'vitest'
import {
  readStoreCreditError,
  parseStoreCreditBalance,
  storeCreditAmountError,
  storeCreditBalanceOf,
  storeCreditErrorMessage,
  storeCreditMaxCents,
} from '../storeCredit'

const axiosError = (status: number, data: Record<string, unknown>) => ({ isAxiosError: true, response: { status, data } })

describe('parseStoreCreditBalance (§7: absent means 0)', () => {
  it.each([
    [12500, 12500],
    [0, 0],
    [undefined, 0],
    [null, 0],
    ['12500', 0],
    [-1, 0],
    [12.5, 0],
    [Number.NaN, 0],
  ])('%j → %i', (raw, expected) => {
    expect(parseStoreCreditBalance(raw)).toBe(expected)
  })

  it('reads it from a customer, 0 without customer or field', () => {
    expect(storeCreditBalanceOf({ storeCreditBalanceCents: 900 })).toBe(900)
    expect(storeCreditBalanceOf({})).toBe(0)
    expect(storeCreditBalanceOf(null)).toBe(0)
    expect(storeCreditBalanceOf(undefined)).toBe(0)
  })
})

describe('storeCreditMaxCents (§8.4: min(saldo, total pendiente))', () => {
  it('never more than the balance', () => {
    expect(storeCreditMaxCents({ balanceCents: 5000, totalCents: 20000, otherNonCashCents: 0 })).toBe(5000)
  })
  it('never more than what the other non-cash tenders leave of the total (no change)', () => {
    expect(storeCreditMaxCents({ balanceCents: 50000, totalCents: 20000, otherNonCashCents: 15000 })).toBe(5000)
  })
  it('0 when the rest already covers the total', () => {
    expect(storeCreditMaxCents({ balanceCents: 50000, totalCents: 20000, otherNonCashCents: 25000 })).toBe(0)
  })
})

describe('storeCreditAmountError', () => {
  it('null within the cap', () => {
    expect(storeCreditAmountError(5000, { balanceCents: 5000, maxCents: 5000 })).toBeNull()
    expect(storeCreditAmountError(null, { balanceCents: 5000, maxCents: 5000 })).toBeNull()
  })
  it('names the available balance when it goes over it', () => {
    expect(storeCreditAmountError(5001, { balanceCents: 5000, maxCents: 5000 })).toBe(
      'El saldo a favor disponible es $50.00.',
    )
  })
  it('says it gives no change when it goes over what is left to charge', () => {
    expect(storeCreditAmountError(3000, { balanceCents: 5000, maxCents: 2000 })).toBe(
      'El saldo a favor no da cambio: usa hasta $20.00.',
    )
  })
})

describe('charge errors (§11)', () => {
  it('reads STORE_CREDIT_INSUFFICIENT with availableCents', () => {
    const error = axiosError(422, { error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 })
    expect(storeCreditErrorMessage(readStoreCreditError(error)!)).toBe('El saldo a favor disponible es $30.00.')
  })
  it('reads availableCents nested under details too', () => {
    const error = axiosError(422, { error: 'STORE_CREDIT_INSUFFICIENT', details: { availableCents: 100 } })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 100 })
  })
  // Handoff 74 L3: details always come under `details`; the top level is only a fallback.
  it('reads `details` first when both carry the amount', () => {
    const error = axiosError(422, { error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 1, details: { availableCents: 2500 } })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 2500 })
  })
  it('without the amount it still explains', () => {
    const error = axiosError(422, { error: 'STORE_CREDIT_INSUFFICIENT' })
    expect(storeCreditErrorMessage(readStoreCreditError(error)!)).toBe(
      'El saldo a favor ya no alcanza. Revisa el monto e intenta de nuevo.',
    )
  })
  it('reads STORE_CREDIT_CUSTOMER_REQUIRED', () => {
    const error = axiosError(422, { error: 'STORE_CREDIT_CUSTOMER_REQUIRED' })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_CUSTOMER_REQUIRED' })
    expect(storeCreditErrorMessage({ code: 'STORE_CREDIT_CUSTOMER_REQUIRED' })).toBe(
      'Para cobrar con saldo a favor, asigna un cliente a la venta.',
    )
  })
  it('null for anything else', () => {
    expect(readStoreCreditError(axiosError(422, { error: 'PAYMENT_AMOUNT_INVALID' }))).toBeNull()
    expect(readStoreCreditError(new Error('x'))).toBeNull()
    expect(readStoreCreditError(null)).toBeNull()
  })
})
