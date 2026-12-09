/**
 * bulk-selling verify item 2 (handoff 73 §5): POS stock texts of a bulk product (card, detail,
 * variant picker) read kg — the server text, else the shared scale helper — never «12400 unidades».
 */
import { describe, expect, it } from 'vitest'
import { posBulkUnitOf, posReservedStockText, posStockQuantityText } from '../posStockText'

const bulkItem = { soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' as const }

describe('posStockQuantityText', () => {
  it('a bulk stock reads its display text, else the scaled figure', () => {
    const unit = posBulkUnitOf(bulkItem)
    expect(posStockQuantityText({ quantity: 12400, quantityDisplay: '12.400' }, unit)).toBe('12.400 kg')
    expect(posStockQuantityText({ quantity: 12400 }, unit)).toBe('12.400 kg')
  })

  it('a normal stock is null (the caller keeps its own units text)', () => {
    expect(posStockQuantityText({ quantity: 7 }, posBulkUnitOf({}))).toBeNull()
  })

  it('a bulk product without quantityScale on an older payload still reads kg (scale 1000)', () => {
    expect(posBulkUnitOf({ soldInBulk: true, displayUnit: 'l' })).toEqual({ unit: 'l', scale: 1000 })
  })
})

describe('posReservedStockText', () => {
  it('bulk: «Disponible 12.400 kg · Apartado 0.400 kg»', () => {
    expect(posReservedStockText({ quantity: 12400, availableToSellDisplay: '12.400' }, 400, posBulkUnitOf(bulkItem))).toBe(
      'Disponible 12.400 kg · Apartado 0.400 kg',
    )
  })

  it('normal: the shared «Disponible 3 · Apartado 2» as before', () => {
    expect(posReservedStockText({ quantity: 3 }, 2, null)).toBe('Disponible 3 · Apartado 2')
  })
})
