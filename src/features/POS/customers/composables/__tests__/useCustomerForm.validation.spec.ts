/**
 * Audit CLIENTES-03: phone, postal codes and RFC are checked before saving (a México phone has 10
 * digits, a postal code 5 digits, an RFC 12 or 13 characters). Empty stays allowed: all are optional.
 */
import { describe, expect, it } from 'vitest'
import { useCustomerForm } from '../useCustomerForm'

function errorsFor(patch: Record<string, unknown>) {
  const { schema, state } = useCustomerForm()
  const result = schema.safeParse({ ...state, firstName: 'Rosa', ...patch })
  if (result.success) return {}
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]))
}

describe('customer form — phone, postal code and RFC formats (CLIENTES-03)', () => {
  it('a México phone needs 10 digits; spaces and dashes are fine', () => {
    expect(errorsFor({ phoneCountryCode: '+52', phone: '12345' }).phone).toBe(
      'El teléfono de México lleva 10 dígitos.',
    )
    expect(errorsFor({ phoneCountryCode: '+52', phone: '55 1234-5678' })).toEqual({})
    expect(errorsFor({ phone: '' })).toEqual({})
  })

  it('a phone with letters is refused; other countries accept 6 to 15 digits', () => {
    expect(errorsFor({ phoneCountryCode: '+1', phone: '555-CALL' }).phone).toBe(
      'Escribe solo números (de 6 a 15 dígitos).',
    )
    expect(errorsFor({ phoneCountryCode: '+1', phone: '2025550123' })).toEqual({})
  })

  it('fiscal and billing postal codes need 5 digits', () => {
    expect(errorsFor({ fiscalZipCode: '03A' }).fiscalZipCode).toBe('El código postal lleva 5 dígitos.')
    expect(errorsFor({ showBillingAddress: true, billingZipCode: '0310' }).billingZipCode).toBe(
      'El código postal lleva 5 dígitos.',
    )
    // A hidden billing address is not sent, so it does not block the save.
    expect(errorsFor({ showBillingAddress: false, billingZipCode: '0310' })).toEqual({})
    expect(errorsFor({ fiscalZipCode: '03100', billingZipCode: '' })).toEqual({})
  })

  it('the RFC needs 12 (empresa) or 13 (persona) characters with its date', () => {
    expect(errorsFor({ rfc: 'ABC' }).rfc).toBe(
      'El RFC lleva 12 caracteres (empresa) o 13 (persona), por ejemplo XAXX010101000.',
    )
    expect(errorsFor({ rfc: 'XAXX010101000' })).toEqual({})
    expect(errorsFor({ rfc: 'abc010101ab1' })).toEqual({})
  })
})
