import { describe, expect, it } from 'vitest'
import { addDecimals, centsToDecimal, lineSubtotalOf, multiplyDecimals, sumByBasis } from '../order-money'

describe('exact order money', () => {
  it('adds decimal strings without floating point drift', () => {
    expect(addDecimals(['0.1', '0.2'])).toBe('0.3')
    expect(addDecimals(['705.00', '84.9999'])).toBe('789.9999')
    expect(addDecimals([])).toBe('0')
  })
  it('multiplies quantity × unit cost exactly, like the server', () => {
    expect(multiplyDecimals('10', '70.50')).toBe('705.00')
    expect(multiplyDecimals('3', '28.3333')).toBe('84.9999')
    expect(multiplyDecimals('4', '29.90')).toBe('119.60')
    expect(multiplyDecimals('1.5', '0.1')).toBe('0.15')
  })
  it('gives a line subtotal only when the quantity and the cost are both valid', () => {
    expect(lineSubtotalOf('12', '780.50')).toBe('9366.00')
    expect(lineSubtotalOf('', '780.50')).toBeNull()
    expect(lineSubtotalOf('12', '')).toBeNull()
    expect(lineSubtotalOf('doce', '780.50')).toBeNull()
    expect(lineSubtotalOf('12', '7,80')).toBeNull()
    expect(lineSubtotalOf('0', '10')).toBeNull()
  })
  it('sums one total per tax basis (never mixed) and counts the lines without a subtotal', () => {
    const result = sumByBasis([
      { amount: '705.00', taxBasis: 'EXCLUDES_TAX' }, { amount: '84.9999', taxBasis: 'EXCLUDES_TAX' },
      { amount: '200.00', taxBasis: 'INCLUDES_TAX' }, null,
    ])
    expect(result.totals).toEqual([
      { amount: '789.9999', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' },
      { amount: '200.00', currency: 'MXN', taxBasis: 'INCLUDES_TAX' },
    ])
    expect(result.missing).toBe(1)
  })
  it('turns integer cents into a decimal string', () => {
    expect(centsToDecimal(7200)).toBe('72.00')
    expect(centsToDecimal(5)).toBe('0.05')
    expect(centsToDecimal(123456)).toBe('1234.56')
  })
})
