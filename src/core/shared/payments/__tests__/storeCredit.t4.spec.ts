// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 2, 4, 5; doc 30 §5.3, §8): the store-credit
// refusals of the charge, «Registrar pago» and «Cobrar todo», the shared tender cap, and the rule that
// a `store_credit` tender never travels with a `paymentMethodId`.
import { describe, expect, it } from 'vitest'
import {
  readStoreCreditError,
  storeCreditErrorMessage,
  storeCreditTenderErrors,
  withoutStoreCreditCatalogId,
} from '../storeCredit'

const http = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })

describe('readStoreCreditError (T4 bodies)', () => {
  it('STORE_CREDIT_INSUFFICIENT with availableCents at the root and under details (doc 30 §8)', () => {
    const error = http(422, {
      statusCode: 422,
      error: 'STORE_CREDIT_INSUFFICIENT',
      message: 'STORE_CREDIT_INSUFFICIENT',
      timestamp: '2026-12-10T18:02:33.180Z',
      availableCents: 3000,
      details: { availableCents: 3000 },
    })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 })
    expect(storeCreditErrorMessage(readStoreCreditError(error)!)).toBe('El saldo a favor disponible es $30.00.')
  })

  it('details win over the root', () => {
    const error = http(422, { error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 9999, details: { availableCents: 100 } })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 100 })
  })

  it('STORE_CREDIT_EXCEEDS_TOTAL {totalCents}', () => {
    const error = http(422, { statusCode: 422, error: 'STORE_CREDIT_EXCEEDS_TOTAL', totalCents: 20000, details: { totalCents: 20000 } })
    expect(readStoreCreditError(error)).toEqual({ code: 'STORE_CREDIT_EXCEEDS_TOTAL', totalCents: 20000 })
    expect(storeCreditErrorMessage(readStoreCreditError(error)!)).toBe(
      'El saldo a favor no puede pasar del total a cobrar ($200.00).',
    )
    expect(storeCreditErrorMessage({ code: 'STORE_CREDIT_EXCEEDS_TOTAL' })).toBe(
      'El saldo a favor no puede pasar del total a cobrar.',
    )
  })

  it('PAYMENT_METHOD_NOT_SUPPORTED', () => {
    const error = http(422, { statusCode: 422, error: 'PAYMENT_METHOD_NOT_SUPPORTED' })
    expect(readStoreCreditError(error)).toEqual({ code: 'PAYMENT_METHOD_NOT_SUPPORTED' })
    expect(storeCreditErrorMessage({ code: 'PAYMENT_METHOD_NOT_SUPPORTED' })).toBe(
      'Ese método de pago no se acepta aquí. Quítalo e intenta de nuevo.',
    )
  })

  it('STORE_CREDIT_CUSTOMER_REQUIRED is unchanged', () => {
    expect(readStoreCreditError(http(422, { error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }))).toEqual({
      code: 'STORE_CREDIT_CUSTOMER_REQUIRED',
    })
  })
})

describe('storeCreditTenderErrors (cap per store-credit tender)', () => {
  it('null for the other methods and within the cap', () => {
    expect(
      storeCreditTenderErrors(
        [
          { method: 'store_credit', amountCents: 5000 },
          { method: 'cash', amountCents: 20000 },
        ],
        { balanceCents: 5000, targetCents: 20000 },
      ),
    ).toEqual([null, null])
  })

  it('over the balance names it', () => {
    expect(
      storeCreditTenderErrors([{ method: 'store_credit', amountCents: 6000 }], { balanceCents: 5000, targetCents: 20000 }),
    ).toEqual(['El saldo a favor disponible es $50.00.'])
  })

  it('over what the other non-cash methods leave says there is no change', () => {
    expect(
      storeCreditTenderErrors(
        [
          { method: 'card_debit', amountCents: 15000 },
          { method: 'store_credit', amountCents: 8000 },
          { method: 'cash', amountCents: 5000 },
        ],
        { balanceCents: 50000, targetCents: 20000 },
      ),
    ).toEqual([null, 'El saldo a favor no da cambio: usa hasta $50.00.', null])
  })
})

describe('withoutStoreCreditCatalogId', () => {
  it('drops a paymentMethodId only from a store_credit tender', () => {
    expect(withoutStoreCreditCatalogId({ method: 'store_credit', amountCents: 100, paymentMethodId: 'x' })).toEqual({
      method: 'store_credit',
      amountCents: 100,
    })
    const card = { method: 'card_debit', amountCents: 100, paymentMethodId: 'x' }
    expect(withoutStoreCreditCatalogId(card)).toBe(card)
  })
})
