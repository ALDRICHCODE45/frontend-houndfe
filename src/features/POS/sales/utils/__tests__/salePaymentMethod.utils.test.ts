import { describe, it, expect } from 'vitest'
import { formatPaymentMethod } from '../salePaymentMethod.utils'

describe('salePaymentMethod.utils', () => {
  it('formats CASH as Efectivo', () => {
    expect(formatPaymentMethod('CASH')).toBe('Efectivo')
  })

  it('formats card methods into spanish labels', () => {
    expect(formatPaymentMethod('CARD_CREDIT')).toBe('Tarjeta de crédito')
    expect(formatPaymentMethod('CARD_DEBIT')).toBe('Tarjeta de débito')
  })

  it('formats transfer and credit methods', () => {
    expect(formatPaymentMethod('TRANSFER')).toBe('Transferencia')
    expect(formatPaymentMethod('CREDIT')).toBe('Crédito')
  })

  it('D31: formats VOUCHER as «Vales» and OTHER as «Otro»', () => {
    expect(formatPaymentMethod('VOUCHER')).toBe('Vales')
    expect(formatPaymentMethod('OTHER')).toBe('Otro')
  })

  it('returns original value for unknown methods', () => {
    expect(formatPaymentMethod('GIFT_CARD')).toBe('GIFT_CARD')
  })
})
