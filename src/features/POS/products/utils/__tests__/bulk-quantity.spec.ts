/**
 * bulk-selling T3 (S4, handoff 73 §10): the kg / l quantity a person types on a receipt or a transfer line.
 * Up to 3 decimals, never negative, never a barcode-sized figure; returned in base units (grams) for the
 * comparisons and as the canonical kg text the wire takes. Nothing is divided outside the shared helper.
 */
import { describe, expect, it } from 'vitest'
import { bulkScaleOf, parseBulkQuantity } from '../bulk'

describe('parseBulkQuantity — kg with up to 3 decimals (§10)', () => {
  it.each([
    ['1.250', 1250, '1.250'],
    ['1.25', 1250, '1.250'],
    ['1,5', 1500, '1.500'],
    ['.5', 500, '0.500'],
    ['2', 2000, '2.000'],
    [' 0.001 ', 1, '0.001'],
    ['999999.999', 999999999, '999999.999'],
  ])('reads %j as %i g (%s kg)', (input, base, text) => {
    expect(parseBulkQuantity(input)).toEqual({ ok: true, base, text })
  })

  it.each(['1.2345', '-1', '-0.5', 'abc', '1e3', '', '.', '1.2.3', '+1'])('rejects %j', (input) => {
    const result = parseBulkQuantity(input)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toBe('Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales (por ejemplo 1.250).')
  })

  it('rejects 0 unless zero is allowed (a transfer line that did not arrive)', () => {
    expect(parseBulkQuantity('0').ok).toBe(false)
    expect(parseBulkQuantity('0.000').ok).toBe(false)
    expect(parseBulkQuantity('0', { allowZero: true })).toEqual({ ok: true, base: 0, text: '0.000' })
  })

  it.each(['7501234567893', '1234567', '75012345.5'])('rejects the barcode-sized %j with its own message', (input) => {
    expect(parseBulkQuantity(input)).toEqual({
      ok: false,
      error: 'Esa cantidad es demasiado grande. Revisa que no se haya escaneado un código de barras en este campo.',
    })
  })

  it('names the litre unit when the product is sold by the litre', () => {
    const result = parseBulkQuantity('x', { unit: 'l' })
    expect(result.ok ? '' : result.error).toBe('Escribe la cantidad en l, mayor que 0 y con hasta 3 decimales (por ejemplo 1.250).')
  })
})

describe('bulkScaleOf — the bulk reading of a product or a line', () => {
  it('is null for a product that is not bulk', () => {
    expect(bulkScaleOf({ soldInBulk: false, quantityScale: 1, displayUnit: null })).toBeNull()
    expect(bulkScaleOf({})).toBeNull()
    expect(bulkScaleOf({ quantityScale: 1 })).toBeNull()
  })

  it('reads soldInBulk or a 1000 scale, with the display unit (or the unit of KILOGRAMO / LITRO)', () => {
    expect(bulkScaleOf({ soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' })).toEqual({ scale: 1000, unit: 'kg' })
    expect(bulkScaleOf({ quantityScale: 1000, displayUnit: 'l' })).toEqual({ scale: 1000, unit: 'l' })
    expect(bulkScaleOf({ soldInBulk: true, unit: 'LITRO' })).toEqual({ scale: 1000, unit: 'l' })
  })
})
