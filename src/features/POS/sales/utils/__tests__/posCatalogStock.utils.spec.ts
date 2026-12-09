// Live audit H1 (handoff 70 §2, §8.1): the POS catalog reading of stock held by deferred sales. Adding a
// line over the available stock is accepted by POST /sales/drafts/:id/items with a non-blocking
// stockWarning; the charge then asks for the PIN (ALLOW_WITH_PIN) or refuses it (BLOCK).
import { describe, expect, it } from 'vitest'
import { catalogStockReading } from '../posCatalogStock.utils'

const reservedDeferred = { quantity: 0, minQuantity: 1, reserved: { total: 2, backorders: 0, deferredSales: 2 } }

describe('catalogStockReading', () => {
  it('ALLOW_WITH_PIN: 0 available + held by deferred sales can be added, marked «Apartado · se pide PIN al cobrar»', () => {
    expect(catalogStockReading(reservedDeferred, false, 'ALLOW_WITH_PIN')).toEqual({
      label: 'Disponible 0 · Apartado 2',
      tone: 'reserved',
      soldOut: false,
      note: 'Apartado · se pide PIN al cobrar',
    })
  })

  it('BLOCK: stays sold out and says why', () => {
    expect(catalogStockReading(reservedDeferred, false, 'BLOCK')).toEqual({
      label: 'Disponible 0 · Apartado 2',
      tone: 'reserved',
      soldOut: true,
      note: 'Apartado para ventas por entregar',
    })
  })

  it('unknown policy (no read:PosSettings): can be added, the charge decides', () => {
    expect(catalogStockReading(reservedDeferred, false, null)).toMatchObject({
      soldOut: false,
      note: 'Apartado · se revisa al cobrar',
    })
  })

  it('units held only by restock backorders never open the sale (no PIN for them)', () => {
    const backorders = { quantity: 0, minQuantity: 1, reservedForBackorders: 3 }
    expect(catalogStockReading(backorders, false, 'ALLOW_WITH_PIN')).toMatchObject({
      label: 'Disponible 0 · Apartado 3',
      soldOut: true,
      note: null,
    })
  })

  it('without reservations: «Agotado», «Solo 1 disponible» or «N disponibles»', () => {
    expect(catalogStockReading({ quantity: 0, minQuantity: 1 }, false, 'ALLOW_WITH_PIN')).toEqual({
      label: 'Agotado', tone: 'low', soldOut: true, note: null,
    })
    expect(catalogStockReading({ quantity: 1, minQuantity: 2 }, false, null)).toMatchObject({ label: 'Solo 1 disponible', tone: 'low' })
    expect(catalogStockReading({ quantity: 12, minQuantity: 2 }, false, null)).toMatchObject({ label: '12 disponibles', tone: 'ok' })
  })

  it('available plus reserved: the reading, no note (the charge asks only for what exceeds)', () => {
    expect(catalogStockReading({ quantity: 1, minQuantity: 0, reserved: { total: 1, backorders: 0, deferredSales: 1 } }, false, 'BLOCK'))
      .toEqual({ label: 'Disponible 1 · Apartado 1', tone: 'reserved', soldOut: false, note: null })
  })

  it('a product with variants is never sold out from the card', () => {
    expect(catalogStockReading({ quantity: 0, minQuantity: 0 }, true, 'BLOCK').soldOut).toBe(false)
  })
})

// Merge feat/customer-credit × bulk-selling: a bulk product keeps the deferred-sale PIN policy and
// reads its figures in kg (server text, else the shared scale helper), never grams.
describe('catalogStockReading — bulk product', () => {
  const kg = { unit: 'kg' as const, scale: 1000 }

  it('reserved stock reads kg and, with nothing available under ALLOW_WITH_PIN, stays addable with the PIN note', () => {
    const reading = catalogStockReading(
      { quantity: 0, minQuantity: 0, quantityDisplay: '0.000', reserved: { total: 400, backorders: 0, deferredSales: 400 } },
      false,
      'ALLOW_WITH_PIN',
      kg,
    )
    expect(reading).toEqual({
      label: 'Disponible 0.000 kg · Apartado 0.400 kg',
      tone: 'reserved',
      soldOut: false,
      note: 'Apartado · se pide PIN al cobrar',
    })
  })

  it('under BLOCK the same bulk card is sold out', () => {
    const reading = catalogStockReading(
      { quantity: 0, minQuantity: 0, reserved: { total: 400, backorders: 0, deferredSales: 400 } },
      false,
      'BLOCK',
      kg,
    )
    expect(reading.soldOut).toBe(true)
    expect(reading.label).toBe('Disponible 0.000 kg · Apartado 0.400 kg')
  })

  it('available and low stock read kg', () => {
    expect(catalogStockReading({ quantity: 12400, minQuantity: 2000, quantityDisplay: '12.400' }, false, null, kg).label).toBe(
      '12.400 kg disponibles',
    )
    expect(catalogStockReading({ quantity: 1500, minQuantity: 2000 }, false, null, kg).label).toBe('Solo 1.500 kg disponibles')
  })

  it('a unit product reads exactly as before (no bulk argument)', () => {
    expect(catalogStockReading({ quantity: 3, minQuantity: 1 }, false, null).label).toBe('3 disponibles')
  })
})
