// ODD owner-decisions-permissions T4 — handoff 63: pure rules of the driver cash custody UI.
import { describe, expect, it } from 'vitest'
import {
  createAttemptKeys,
  driverCashErrorMessage,
  receiptNeedsNotes,
  routeCashPendingWarning,
} from '../driver-cash.utils'

describe('createAttemptKeys — one Idempotency-Key per attempt', () => {
  const counter = () => {
    let n = 0
    return () => `attempt-${++n}`
  }

  it('every new attempt gets a new key, even with the same body', () => {
    const attempts = createAttemptKeys(counter())
    const first = attempts.keyFor({ declaredCents: 100 })
    attempts.succeeded()
    const second = attempts.keyFor({ declaredCents: 100 })
    expect(first).toBe('attempt-1')
    expect(second).toBe('attempt-2')
  })

  it('an answered failure ends the attempt: the next try gets a new key', () => {
    const attempts = createAttemptKeys(counter())
    attempts.keyFor({ declaredCents: 100 })
    expect(attempts.failed({ response: { status: 422 } })).toBe(false)
    expect(attempts.keyFor({ declaredCents: 100 })).toBe('attempt-2')
  })

  it('an unanswered failure (network) resends the SAME body with the SAME key', () => {
    const attempts = createAttemptKeys(counter())
    attempts.keyFor({ declaredCents: 100 })
    expect(attempts.failed(new Error('Network Error'))).toBe(true)
    expect(attempts.keyFor({ declaredCents: 100 })).toBe('attempt-1')
  })

  it('an unanswered failure followed by a DIFFERENT body is a new attempt', () => {
    const attempts = createAttemptKeys(counter())
    attempts.keyFor({ declaredCents: 100 })
    attempts.failed(new Error('Network Error'))
    expect(attempts.keyFor({ declaredCents: 90 })).toBe('attempt-2')
  })
})

describe('receiptNeedsNotes — notes on ANY difference (63 §3.5)', () => {
  const handover = { declaredCents: 34500, expectedCents: 35000 }

  it('received ≠ expected needs notes even when it matches the declaration', () => {
    expect(receiptNeedsNotes(handover, 34500)).toBe(true)
  })

  it('received ≠ declared needs notes', () => {
    expect(receiptNeedsNotes({ declaredCents: 35000, expectedCents: 35000 }, 34000)).toBe(true)
  })

  it('received = declared = expected needs none', () => {
    expect(receiptNeedsNotes({ declaredCents: 35000, expectedCents: 35000 }, 35000)).toBe(false)
  })

  it('receiving 0 of a non-zero handover needs notes', () => {
    expect(receiptNeedsNotes({ declaredCents: 35000, expectedCents: 35000 }, 0)).toBe(true)
  })
})

describe('routeCashPendingWarning — «con aviso», never a block (L3, 63 §5)', () => {
  it('a completed route with cash pending warns in neutral Spanish (no voseo)', () => {
    const text = routeCashPendingWarning({ status: 'COMPLETED', pendingCashCents: 35000 })
    expect(text).toBe('Todavía tienes $350.00 por entregar')
    expect(text).not.toMatch(/tenés/)
  })

  it('no warning without pending cash, before completion or when the field is missing', () => {
    expect(routeCashPendingWarning({ status: 'COMPLETED', pendingCashCents: 0 })).toBeNull()
    expect(routeCashPendingWarning({ status: 'ACTIVE', pendingCashCents: 35000 })).toBeNull()
    expect(routeCashPendingWarning({ status: 'COMPLETED' })).toBeNull()
  })
})

describe('driverCashErrorMessage (63 §4)', () => {
  const answered = (status: number, error?: string) => ({ response: { status, data: error ? { error } : {} } })

  it.each([
    ['DRIVER_CASH_HANDOVER_ALREADY_RECEIVED', /ya recibió/],
    ['DRIVER_CASH_NOTHING_TO_HAND_OVER', /no tienes efectivo/i],
    ['DRIVER_CASH_SELF_RECEIPT', /propia entrega/],
    ['DRIVER_CASH_RECEIPT_NOTES_REQUIRED', /nota/],
    ['CASH_SESSION_NOT_OWNED', /caja abierta/],
    ['CASH_SESSION_NOT_WRITABLE', /caja/],
  ])('%s has its own Spanish reason', (code, pattern) => {
    expect(driverCashErrorMessage(answered(422, code), 'fallback')).toMatch(pattern)
  })

  it('also reads the code from `code`', () => {
    expect(driverCashErrorMessage({ response: { status: 409, data: { code: 'DRIVER_CASH_HANDOVER_ALREADY_RECEIVED' } } }, 'x')).toMatch(/ya recibió/)
  })

  it('a 403 names the missing permission, never the raw server text', () => {
    expect(driverCashErrorMessage(answered(403), 'fallback')).toMatch(/permiso/)
  })

  it('anything else falls back to the caller copy', () => {
    expect(driverCashErrorMessage(new Error('boom'), 'No se pudo entregar')).toBe('No se pudo entregar')
  })
})
