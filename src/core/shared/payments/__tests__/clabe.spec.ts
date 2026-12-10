// Handoff 74 §5.5 / §8.3: the CLABE check digit, the same rule as the backend's 422 CLABE_INVALID.
import { describe, expect, it } from 'vitest'
import { clabeDigits, isValidClabe, validateClabe } from '../clabe'

describe('validateClabe', () => {
  it.each(['012180001234567899', '002180700123456788', '0121 8000 1234 5678 99', '012-180-001234567899'])(
    'accepts %s',
    (value) => {
      expect(validateClabe(value)).toBeNull()
      expect(isValidClabe(value)).toBe(true)
    },
  )

  // The handoff's own example CLABE (012180001234567891) fails its documented check digit.
  it('rejects a wrong check digit', () => {
    expect(validateClabe('012180001234567891')).toBe('La CLABE no es válida; revisa los 18 dígitos.')
    expect(isValidClabe('012180001234567891')).toBe(false)
  })

  it('asks for 18 digits', () => {
    expect(validateClabe('01218000123456789')).toBe('La CLABE tiene 18 dígitos; revisa que esté completa.')
    expect(validateClabe('0121800012345678911')).toBe('La CLABE tiene 18 dígitos; revisa que esté completa.')
  })

  it('only digits', () => {
    expect(validateClabe('01218000123456789a')).toBe('La CLABE solo lleva números.')
  })

  it('empty', () => {
    expect(validateClabe('   ')).toBe('Escribe la CLABE de 18 dígitos.')
  })

  it('strips spaces and dashes for the wire', () => {
    expect(clabeDigits(' 0121-8000 1234 5678 99 ')).toBe('012180001234567899')
  })
})
