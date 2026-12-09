// reserved-stock T1 (handoff 70 §6): physical / reserved / available, shown only when something is reserved.
import { describe, expect, it } from 'vitest'
import { readingFigure, readStock, reservedBreakdownText, stockReadingLabel, stockReadingText } from '../stockReading'

describe('readStock', () => {
  it('reads the handoff 70 figures: physical, reserved breakdown and available (= quantity)', () => {
    expect(
      readStock(790, { stockOnHand: 810, reservedForBackorders: 5, reserved: { total: 20, backorders: 5, deferredSales: 15 } }),
    ).toEqual({ onHand: 810, available: 790, reserved: { total: 20, backorders: 5, deferredSales: 15 } })
  })

  it('is null when nothing is reserved (reserved.total 0, or no fields at all)', () => {
    expect(readStock(10, { stockOnHand: 10, reservedForBackorders: 0, reserved: { total: 0, backorders: 0, deferredSales: 0 } })).toBeNull()
    expect(readStock(10, {})).toBeNull()
    expect(readStock(10, null)).toBeNull()
  })

  it('falls back to the backorder-only reading of an older response (no `reserved` object)', () => {
    expect(readStock(1, { stockOnHand: 3, reservedForBackorders: 2 })).toEqual({
      onHand: 3,
      available: 1,
      reserved: { total: 2, backorders: 2, deferredSales: 0 },
    })
    // Without stockOnHand the physical figure is available + reserved.
    expect(readStock(4, { reservedForBackorders: 2 })?.onHand).toBe(6)
  })
})

describe('texts', () => {
  const reading = { onHand: 810, available: 790, reserved: { total: 20, backorders: 5, deferredSales: 15 } }

  it('«810 · 20 apartados»', () => {
    expect(stockReadingText(reading)).toBe('810 · 20 apartados')
    expect(stockReadingText({ onHand: 5, available: 4, reserved: { total: 1, backorders: 0, deferredSales: 1 } })).toBe('5 · 1 apartado')
  })

  it('breaks the reserved units down, skipping the empty part', () => {
    expect(reservedBreakdownText(reading)).toBe('15 en ventas por entregar · 5 en pedidos por reposición')
    expect(reservedBreakdownText({ ...reading, reserved: { total: 1, backorders: 0, deferredSales: 1 } })).toBe(
      '1 en venta por entregar',
    )
    expect(reservedBreakdownText({ ...reading, reserved: { total: 1, backorders: 1, deferredSales: 0 } })).toBe(
      '1 en pedido por reposición',
    )
  })

  it('says every figure for assistive tech', () => {
    expect(stockReadingLabel(reading)).toBe('810 en almacén, 20 apartados, 790 disponibles para vender')
  })
})

// bulk-selling verify item 2 (handoff 73 §5): a bulk product reads its display texts with the unit;
// a figure without a display text goes through the one shared scale helper, never a gram integer.
describe('bulk readings', () => {
  const facts = {
    soldInBulk: true,
    quantityScale: 1000,
    displayUnit: 'kg' as const,
    stockOnHand: 12800,
    stockOnHandDisplay: '12.800',
    availableToSellDisplay: '12.400',
    reservedTotalDisplay: '0.400',
    reserved: { total: 400, backorders: 0, deferredSales: 400 },
  }

  it('reads «12.800 kg · 0.400 kg apartados» from the display texts', () => {
    const reading = readStock(12400, facts)!
    expect(stockReadingText(reading)).toBe('12.800 kg · 0.400 kg apartados')
    expect(readingFigure(reading, 'available')).toBe('12.400 kg')
    expect(stockReadingLabel(reading)).toBe('12.800 kg en almacén, 0.400 kg apartados, 12.400 kg disponibles para vender')
  })

  it('the breakdown without display texts is scaled by the shared helper', () => {
    expect(reservedBreakdownText(readStock(12400, facts)!)).toBe('0.400 kg en venta por entregar')
  })

  it('without display texts the figures are scaled by quantityScale, never shown in grams', () => {
    const reading = readStock(12400, { ...facts, stockOnHandDisplay: undefined, availableToSellDisplay: undefined, reservedTotalDisplay: undefined })!
    expect(stockReadingText(reading)).toBe('12.800 kg · 0.400 kg apartados')
  })

  it('a normal product reads exactly as before', () => {
    const reading = readStock(790, { stockOnHand: 810, reserved: { total: 20, backorders: 5, deferredSales: 15 } })!
    expect(reading).toEqual({ onHand: 810, available: 790, reserved: { total: 20, backorders: 5, deferredSales: 15 } })
    expect(readingFigure(reading, 'available')).toBe('790')
  })
})
