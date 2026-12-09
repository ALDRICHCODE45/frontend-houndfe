// reserved-stock T1/T2 (handoff 70 §3, §8): stock notes of a sale, the reserved-stock charge error and
// the shortage error.
import { describe, expect, it } from 'vitest'
import {
  lineStockNote,
  readReservedForDeferredSale,
  readStockShortage,
  reservedForDeferredSaleMessage,
  stockModeNote,
  stockShortageMessage,
} from '../saleStock.utils'

const httpError = (status: number, data: unknown) => Object.assign(new Error('x'), { response: { status, data } })

describe('stock notes of a sale', () => {
  it('«Descuenta al entregar» only for AT_DELIVERY', () => {
    expect(stockModeNote('AT_DELIVERY')).toBe('Descuenta al entregar')
    expect(stockModeNote('AT_SALE')).toBeNull()
    expect(stockModeNote(undefined)).toBeNull()
  })

  it('«Apartado: 3», «Apartado: 1 · Falta: 2», «Falta: 2», nothing when both are 0 or absent', () => {
    expect(lineStockNote({ reservedQuantity: 3, stockShortageQuantity: 0 })).toEqual({ text: 'Apartado: 3', shortage: 0 })
    expect(lineStockNote({ reservedQuantity: 1, stockShortageQuantity: 2 })).toEqual({ text: 'Apartado: 1 · Falta: 2', shortage: 2 })
    expect(lineStockNote({ reservedQuantity: 0, stockShortageQuantity: 2 })).toEqual({ text: 'Falta: 2', shortage: 2 })
    expect(lineStockNote({ reservedQuantity: 0, stockShortageQuantity: 0 })).toBeNull()
    expect(lineStockNote({})).toBeNull()
  })
})

describe('409 STOCK_RESERVED_FOR_DEFERRED_SALE', () => {
  it('reads available, reservedForDeferredSales and pinOverrideAllowed', () => {
    const error = httpError(409, {
      statusCode: 409, error: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 2, reservedForDeferredSales: 8, pinOverrideAllowed: true,
    })
    expect(readReservedForDeferredSale(error)).toEqual({ available: 2, reservedForDeferredSales: 8, pinOverrideAllowed: true })
  })

  it('defaults pinOverrideAllowed to false and ignores other codes', () => {
    expect(readReservedForDeferredSale(httpError(409, { error: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 0, reservedForDeferredSales: 3 })))
      .toEqual({ available: 0, reservedForDeferredSales: 3, pinOverrideAllowed: false })
    expect(readReservedForDeferredSale(httpError(409, { error: 'STOCK_RESERVED_FOR_BACKORDER', available: 1, reserved: 2 }))).toBeNull()
    expect(readReservedForDeferredSale(new Error('network'))).toBeNull()
  })

  it('explains it in plain words', () => {
    expect(reservedForDeferredSaleMessage({ available: 2, reservedForDeferredSales: 8 })).toBe(
      'Solo hay 2 disponibles; 8 están apartados para ventas por entregar.',
    )
    expect(reservedForDeferredSaleMessage({ available: 1, reservedForDeferredSales: 1 })).toBe(
      'Solo hay 1 disponible; 1 está apartado para ventas por entregar.',
    )
  })
})

describe('409 SALE_STOCK_SHORTAGE', () => {
  const details = [{ productId: 'p1', variantId: null, missing: 2, available: 0 }]

  it('reads the details from `code` or `error`', () => {
    expect(readStockShortage(httpError(409, { statusCode: 409, error: 'SALE_STOCK_SHORTAGE', code: 'SALE_STOCK_SHORTAGE', details })))
      .toEqual(details)
    expect(readStockShortage(httpError(409, { code: 'SALE_STOCK_SHORTAGE' }))).toEqual([])
    expect(readStockShortage(httpError(409, { error: 'HANDOVER_NOT_ALLOWED' }))).toBeNull()
  })

  it('names the product when the caller knows it', () => {
    expect(stockShortageMessage(details, () => 'Croquetas 20 kg')).toBe(
      'No se puede entregar: faltan 2 de Croquetas 20 kg (disponibles: 0).',
    )
  })

  it('stays clear without a name, and lists every product', () => {
    expect(stockShortageMessage([...details, { productId: 'p2', variantId: 'v1', missing: 1, available: 0 }])).toBe(
      'No se puede entregar: faltan 2 unidades de un producto (disponibles: 0); falta 1 unidad de otro producto (disponibles: 0).',
    )
    expect(stockShortageMessage([], undefined, 'No se pudo volver a apartar')).toBe(
      'No se pudo volver a apartar: no hay stock disponible suficiente.',
    )
  })
})

// bulk-selling verify item 2 (handoff 73 §9.2): reserved / shortage of a bulk line are in base unit;
// the line reads the server display text when present, else the shared scale helper.
describe('lineStockNote — bulk lines', () => {
  const weight = { quantityScale: 1000, displayUnit: 'kg' as const, presentation: null }

  it('reads reservedQuantityDisplay / stockShortageQuantityDisplay when present', () => {
    expect(
      lineStockNote({ ...weight, reservedQuantity: 400, reservedQuantityDisplay: '0.400', stockShortageQuantity: 200, stockShortageQuantityDisplay: '0.200' })?.text,
    ).toBe('Apartado: 0.400 kg · Falta: 0.200 kg')
  })

  it('without display texts scales by the line scale', () => {
    expect(lineStockNote({ ...weight, reservedQuantity: 400 })?.text).toBe('Apartado: 0.400 kg')
  })

  it('a presentation line holds grams of its product (paquetes × base): scale 1000 with the presentation unit', () => {
    const line = {
      quantityScale: 1,
      displayUnit: null,
      presentation: { id: 'p', name: 'Bolsa', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' as const },
      reservedQuantity: 800,
    }
    expect(lineStockNote(line)?.text).toBe('Apartado: 0.800 kg')
  })

  it('a normal line is unchanged', () => {
    expect(lineStockNote({ reservedQuantity: 1, stockShortageQuantity: 2 })?.text).toBe('Apartado: 1 · Falta: 2')
  })
})
