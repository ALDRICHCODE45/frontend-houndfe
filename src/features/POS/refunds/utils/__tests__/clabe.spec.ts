import { describe, expect, it } from 'vitest'
import { clabeDigits, validateClabe } from '../clabe'

describe('CLABE validation (§5.5: 18 digits, weights 3·7·1, check digit)', () => {
  it('accepts valid CLABEs', () => {
    expect(validateClabe('032180000118359719')).toBeNull()
    expect(validateClabe('002180700123456788')).toBeNull()
    expect(validateClabe('012180001234567899')).toBeNull()
  })

  // Contract gap: the §5.5 / §8.3 sample CLABEs do not pass the §5.5 check digit (expected 8 and 9).
  it('rejects the handoff sample CLABEs, whose check digit is wrong', () => {
    expect(validateClabe('002180700123456781')).toBe('La CLABE no es válida; revisa los 18 dígitos.')
    expect(validateClabe('012180001234567891')).toBe('La CLABE no es válida; revisa los 18 dígitos.')
  })

  it('reads spaces and dashes as separators', () => {
    expect(clabeDigits(' 0321-8000 0118 3597 19 ')).toBe('032180000118359719')
    expect(validateClabe('0321 8000 0118 3597 19')).toBeNull()
  })

  it('names a short, long, non-numeric or wrong-check CLABE', () => {
    expect(validateClabe('')).toBe('Escribe la CLABE de 18 dígitos.')
    expect(validateClabe('01218000123456789')).toBe('La CLABE tiene 18 dígitos; revisa que esté completa.')
    expect(validateClabe('0121800012345678911')).toBe('La CLABE tiene 18 dígitos; revisa que esté completa.')
    expect(validateClabe('01218000123456789A')).toBe('La CLABE solo lleva números.')
    expect(validateClabe('032180000118359710')).toBe('La CLABE no es válida; revisa los 18 dígitos.')
  })
})
