// Audit wave 1: verification error copy (CAJA-01, CAJA-02, CAJA-03).
import { describe, expect, it } from 'vitest'
import { cashVerifyErrorInfo } from '../cashErrorCopy'
import { cashError } from '../../closing/__tests__/closingFixtures'

describe('cashVerifyErrorInfo', () => {
  it('CAJA-02: a missing DECLARATION note names the cashier and where to add it', () => {
    const info = cashVerifyErrorInfo(
      cashError('CASH_DISCREPANCY_NOTES_REQUIRED', { stage: 'DECLARATION' }),
      'Audit Cajero',
    )
    expect(info.message).toContain('Audit Cajero')
    expect(info.message).toContain('nota de la declaración')
    expect(info.message).toContain('«Declarar a ciegas')
  })

  it('CAJA-03: a VERIFICATION stage asks the verifier for their own note', () => {
    const info = cashVerifyErrorInfo(
      cashError('CASH_DISCREPANCY_NOTES_REQUIRED', { stage: 'VERIFICATION' }),
      'Audit Cajero',
    )
    expect(info.message).toMatch(/^Tu recuento no coincide con lo declarado: agrega una nota/)
  })

  it('CAJA-01: an already verified session says so without inviting a retry', () => {
    const info = cashVerifyErrorInfo(cashError('CASH_ALREADY_VERIFIED', {}), null)
    expect(info.code).toBe('CASH_ALREADY_VERIFIED')
    expect(info.message).toContain('ya fue verificada')
  })

  it('falls back to the shared copy for any other code', () => {
    const info = cashVerifyErrorInfo(cashError('CASH_SELF_VERIFICATION_FORBIDDEN', {}), null)
    expect(info.message).toContain('propia sesión')
  })
})
