// customer-credit T1 (handoff 72 §5–§6, §10): the credit refusals of the charge, the manager step
// summary and the warnings after charging, with the handoff's suggested copy.
import { describe, expect, it } from 'vitest'
import {
  CONCURRENT_UPDATE_CONFLICT_MESSAGE,
  creditApprovalSummary,
  creditRefusalMessage,
  creditWarningMessage,
  dueDateWarningMessage,
  isConcurrentUpdateConflict,
  readCreditChargeError,
} from '../creditCharge.utils'

const failure = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error('Request failed'), { response: { status, data } })

const LIMIT = {
  statusCode: 422,
  error: 'CREDIT_LIMIT_EXCEEDED',
  reason: 'OVER_LIMIT',
  reasons: ['OVER_LIMIT'],
  limitCents: 1000,
  openDebtCents: 0,
  requestedCents: 2000,
  overdueDebtCents: 0,
  availableCents: 1000,
  pinOverrideAllowed: true,
}

describe('readCreditChargeError', () => {
  it('reads CREDIT_LIMIT_EXCEEDED with its figures', () => {
    expect(readCreditChargeError(failure(422, LIMIT))).toEqual({
      code: 'CREDIT_LIMIT_EXCEEDED',
      reasons: ['OVER_LIMIT'],
      limitCents: 1000,
      openDebtCents: 0,
      requestedCents: 2000,
      overdueDebtCents: 0,
      availableCents: 1000,
      pinOverrideAllowed: true,
    })
  })

  it('reads CREDIT_OVERDUE and CREDIT_DISABLED (never a PIN for a disabled credit)', () => {
    expect(readCreditChargeError(failure(422, { ...LIMIT, error: 'CREDIT_OVERDUE', reasons: ['OVERDUE'], overdueDebtCents: 3000 }))).toMatchObject({
      code: 'CREDIT_OVERDUE',
      reasons: ['OVERDUE'],
      overdueDebtCents: 3000,
    })
    expect(readCreditChargeError(failure(422, { error: 'CREDIT_DISABLED', requestedCents: 500, pinOverrideAllowed: true }))).toMatchObject({
      code: 'CREDIT_DISABLED',
      requestedCents: 500,
      pinOverrideAllowed: false,
    })
  })

  it('ignores other errors', () => {
    expect(readCreditChargeError(failure(422, { error: 'APPROVAL_PIN_INVALID' }))).toBeNull()
    expect(readCreditChargeError(failure(409, LIMIT))).toBeNull()
    expect(readCreditChargeError(new Error('x'))).toBeNull()
  })
})

describe('creditApprovalSummary (modal)', () => {
  it('over the limit, with the handoff copy', () => {
    expect(creditApprovalSummary(readCreditChargeError(failure(422, LIMIT))!)).toBe(
      'El cliente supera su límite de crédito (disponible $10.00, esta venta $20.00). Autorizar con PIN de gerente',
    )
  })

  it('with overdue debt, and with both reasons', () => {
    const overdue = readCreditChargeError(failure(422, { ...LIMIT, error: 'CREDIT_OVERDUE', reasons: ['OVERDUE'], overdueDebtCents: 3000 }))!
    expect(creditApprovalSummary(overdue)).toBe('El cliente tiene deuda vencida ($30.00). Autorizar con PIN de gerente')
    const both = readCreditChargeError(failure(422, { ...LIMIT, reasons: ['OVER_LIMIT', 'OVERDUE'], overdueDebtCents: 3000 }))!
    expect(creditApprovalSummary(both)).toBe(
      'El cliente supera su límite de crédito (disponible $10.00, esta venta $20.00) y tiene deuda vencida ($30.00). Autorizar con PIN de gerente',
    )
  })
})

describe('creditRefusalMessage (no PIN offered)', () => {
  it('CREDIT_DISABLED', () => {
    expect(creditRefusalMessage(readCreditChargeError(failure(422, { error: 'CREDIT_DISABLED', requestedCents: 500 }))!)).toBe(
      'Este cliente no tiene crédito: solo puede llevarse la venta pagada completa.',
    )
  })

  it('BLOCK over the limit says the branch does not allow it and what to do', () => {
    expect(creditRefusalMessage(readCreditChargeError(failure(422, { ...LIMIT, pinOverrideAllowed: false }))!)).toBe(
      'El cliente supera su límite de crédito (disponible $10.00, esta venta $20.00). La sucursal no permite la venta: cobra más para dejar menos deuda, o cobra completo.',
    )
  })

  it('BLOCK with overdue debt', () => {
    const overdue = readCreditChargeError(failure(422, { ...LIMIT, error: 'CREDIT_OVERDUE', reasons: ['OVERDUE'], overdueDebtCents: 3000, pinOverrideAllowed: false }))!
    expect(creditRefusalMessage(overdue)).toBe(
      'El cliente tiene deuda vencida ($30.00). La sucursal no permite dejarle más deuda: cobra completo.',
    )
  })
})

describe('warnings after charging', () => {
  it('creditWarning over the limit: «Venta registrada. El cliente superó su límite de crédito ($30.00): debe $35.00»', () => {
    expect(
      creditWarningMessage({ reason: 'OVER_LIMIT', reasons: ['OVER_LIMIT'], limitCents: 3000, openDebtCents: 2000, requestedCents: 1500, overdueDebtCents: 0 }),
    ).toBe('Venta registrada. El cliente superó su límite de crédito ($30.00): debe $35.00')
  })

  it('creditWarning with overdue debt, and both', () => {
    expect(
      creditWarningMessage({ reason: 'OVERDUE', reasons: ['OVERDUE'], limitCents: null, openDebtCents: 2000, requestedCents: 1500, overdueDebtCents: 1000 }),
    ).toBe('Venta registrada. El cliente tiene deuda vencida ($10.00)')
    expect(
      creditWarningMessage({ reason: 'OVER_LIMIT', reasons: ['OVER_LIMIT', 'OVERDUE'], limitCents: 3000, openDebtCents: 2000, requestedCents: 1500, overdueDebtCents: 1000 }),
    ).toBe('Venta registrada. El cliente superó su límite de crédito ($30.00): debe $35.00. Además tiene deuda vencida ($10.00)')
  })

  it('dueDateWarning: «La fecha elegida pasa el plazo de crédito del cliente (10 días)»', () => {
    expect(
      dueDateWarningMessage({ reason: 'BEYOND_CREDIT_TERM', creditDays: 10, requestedDueDate: '2027-01-17T00:00:00.000Z', maxDueDate: '2026-12-18T18:00:00.000Z' }),
    ).toBe('La fecha elegida pasa el plazo de crédito del cliente (10 días)')
  })
})

describe('409 CONCURRENT_UPDATE_CONFLICT', () => {
  it('is recognized and explained', () => {
    expect(isConcurrentUpdateConflict(failure(409, { error: 'CONCURRENT_UPDATE_CONFLICT' }))).toBe(true)
    expect(isConcurrentUpdateConflict(failure(409, { error: 'IDEMPOTENCY_KEY_CONFLICT' }))).toBe(false)
    expect(CONCURRENT_UPDATE_CONFLICT_MESSAGE).toContain('No se cobró nada')
  })
})
