/**
 * bulk-selling T3 verify fixes (handoff 73 §10.1): the stepper never writes grams as kg text, and the shortages of a
 * reversal are written in kg only when the line's saved scale is known to still be the product's.
 */
import { describe, expect, it } from 'vitest'
import { stepQuantity } from '../receipt-checklist'
import { stockConsumedDetail } from '../receipt-errors'

const kg = { scale: 1000, unit: 'kg' as const }

describe('stepQuantity on a bulk line (finding 4)', () => {
  it('leaves the typed kg untouched (no ± on a weight)', () => {
    expect(stepQuantity({ quantity: '1.250', bulk: kg }, 1)).toBe('1.250')
    expect(stepQuantity({ quantity: '1.250', bulk: kg }, -1)).toBe('1.250')
  })
  it('still steps a unit line', () => {
    expect(stepQuantity({ quantity: '3' }, 1)).toBe('4')
    expect(stepQuantity({ quantity: '0', bulk: null }, -1)).toBe('0')
  })
})

describe('reversal shortages of a bulk line (finding 6)', () => {
  const error = { response: { status: 409, data: { error: 'RECEIPT_STOCK_CONSUMED', details: { shortages: [{ productId: 'p-bulk', variantId: null, lotId: null, required: 1250, available: 400 }] } } } }
  const lines = [{ productId: 'p-bulk', variantId: null, productName: 'Croqueta granel', variantName: null, lots: [], quantityScale: 1000, displayUnit: 'kg' as const }]
  it('writes kg when the product still has the scale the line saved', () => {
    expect(stockConsumedDetail(error, lines, () => 1000)).toEqual(['Croqueta granel: se necesitan 1.250 kg y hay 0.400 kg'])
  })
  it('says it without a unit it cannot vouch for when the current scale is unknown or different', () => {
    const generic = ['Croqueta granel: ya se vendió, se usó o está apartada parte de lo que entró con esta recepción']
    expect(stockConsumedDetail(error, lines)).toEqual(generic)
    expect(stockConsumedDetail(error, lines, () => 1)).toEqual(generic)
  })
  it('keeps the plain figures of a unit line', () => {
    const unit = [{ ...lines[0]!, productId: 'p-unit', quantityScale: 1, displayUnit: null }]
    const unitError = { response: { status: 409, data: { error: 'RECEIPT_STOCK_CONSUMED', details: { shortages: [{ productId: 'p-unit', variantId: null, lotId: null, required: 4, available: 1 }] } } } }
    expect(stockConsumedDetail(unitError, unit)).toEqual(['Croqueta granel: se necesitan 4 y hay 1'])
  })
})
