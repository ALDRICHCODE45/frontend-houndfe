// reserved-stock T1 (handoff 70 §6): physical / reserved / available, shown only when something is reserved.
import { describe, expect, it } from 'vitest'
import { readStock, reservedBreakdownText, stockReadingLabel, stockReadingText } from '../stockReading'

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
