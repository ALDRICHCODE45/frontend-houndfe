import { describe, expect, it } from 'vitest'
import { clabeCheckDigit, isValidClabe } from '../clabe.utils'
import { CreatePaymentDetailSchema } from '../../interfaces/payment-detail.types'

// ADMIN-SISTEMA-06: the bot sends this CLABE to customers; a mistyped digit
// means transfers that never arrive.
describe('CLABE check digit', () => {
  it('computes the control digit with weights 3, 7, 1', () => {
    expect(clabeCheckDigit('00218000000000001')).toBe(2)
    expect(clabeCheckDigit('03218000011835971')).toBe(9)
  })

  it('accepts a CLABE whose last digit matches and rejects one that does not', () => {
    expect(isValidClabe('002180000000000012')).toBe(true)
    expect(isValidClabe('032180000118359719')).toBe(true)
    expect(isValidClabe('002180000000000013')).toBe(false)
  })

  it('rejects anything that is not 18 digits', () => {
    expect(isValidClabe('01218000123456789A')).toBe(false)
    expect(isValidClabe('0021800000000000')).toBe(false)
  })
})

describe('CLABE field messages', () => {
  const clabeMessage = (clabe: string) =>
    CreatePaymentDetailSchema.safeParse({ bankName: 'Banco', beneficiary: 'Ana', clabe, accountNumber: '1234567890' })
      .error?.issues.find((issue) => issue.path[0] === 'clabe')?.message

  it('says a letter is not allowed', () => {
    expect(clabeMessage('01218000123456789A')).toBe('La CLABE solo lleva números')
  })

  it('says the CLABE seems to have a wrong digit', () => {
    expect(clabeMessage('002180000000000013')).toBe('Revisa la CLABE: parece tener un dígito equivocado')
  })

  it('accepts a valid CLABE', () => {
    expect(clabeMessage('002180000000000012')).toBeUndefined()
  })
})
