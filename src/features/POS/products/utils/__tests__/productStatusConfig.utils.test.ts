import { describe, expect, it } from 'vitest'
import {
  getProductStockCompactLabel,
  getProductStockReading,
  getProductReservedStock,
  getProductStockDisplay,
  getProductStockNote,
  getProductStockTone,
  getStockTone,
  productStatusConfig,
  stockNeedsAttention,
} from '../productStatusConfig.utils'
import type { Product } from '../../interfaces/product.types'
import { readingFigure } from '../stockReading'

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    name: 'Alpha',
    type: 'PRODUCT',
    sku: 'ALPHA',
    barcode: null,
    categoryId: 'cat-1',
    categoryName: 'Food',
    brandId: 'brand-1',
    brandName: 'Brand',
    priceCents: 1299,
    quantity: 5,
    minQuantity: 1,
    useStock: true,
    hasVariants: false,
    useLotsAndExpirations: false,
    sellInPos: true,
    includeInOnlineCatalog: true,
    requiresPrescription: false,
    chargeProductTaxes: true,
    variantStockTotal: null,
    variantCount: null,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } satisfies Product
}

describe('getStockTone', () => {
  it('returns error when stock is zero', () => {
    expect(getStockTone(0)).toBe('error')
  })

  it('returns warning at or below the minimum', () => {
    expect(getStockTone(5, 10)).toBe('warning')
    expect(getStockTone(10, 10)).toBe('warning')
  })

  it('returns success above the minimum', () => {
    expect(getStockTone(20, 10)).toBe('success')
  })
})

describe('getProductStockTone (shared source of truth)', () => {
  it('derives tone from quantity for simple products', () => {
    expect(getProductStockTone(makeProduct({ quantity: 0, minQuantity: 1 }))).toBe('error')
    expect(getProductStockTone(makeProduct({ quantity: 1, minQuantity: 5 }))).toBe('warning')
    expect(getProductStockTone(makeProduct({ quantity: 50, minQuantity: 5 }))).toBe('success')
  })

  it('derives tone from the variant total when variants have stock', () => {
    const product = makeProduct({ hasVariants: true, variantStockTotal: 0, variantCount: 3 })
    expect(getProductStockTone(product)).toBe('error')
  })

  it('falls back to info when variants exist without a known total', () => {
    const product = makeProduct({ hasVariants: true, variantStockTotal: null, variantCount: 3 })
    expect(getProductStockTone(product)).toBe('info')
  })
})

describe('getProductStockDisplay (card label) reuses the shared tone', () => {
  it('labels simple stock and matches getProductStockTone', () => {
    const product = makeProduct({ quantity: 7, minQuantity: 2 })
    const display = getProductStockDisplay(product)
    expect(display.label).toBe('7 unidades')
    expect(display.tone).toBe(getProductStockTone(product))
  })

  it('labels variant stock with the correct plural', () => {
    expect(
      getProductStockDisplay(
        makeProduct({ hasVariants: true, variantStockTotal: 12, variantCount: 1 }),
      ).label,
    ).toBe('12 · 1 variante')

    expect(
      getProductStockDisplay(
        makeProduct({ hasVariants: true, variantStockTotal: 12, variantCount: 4 }),
      ).label,
    ).toBe('12 · 4 variantes')
  })

  it('labels variants without a total as "En variantes"', () => {
    const product = makeProduct({ hasVariants: true, variantStockTotal: null, variantCount: 3 })
    const display = getProductStockDisplay(product)
    expect(display.label).toBe('En variantes')
    expect(display.tone).toBe('info')
  })
})

describe('stockNeedsAttention flags only low or empty stock', () => {
  it('healthy stock reads as plain text', () => {
    expect(stockNeedsAttention(makeProduct({ quantity: 50, minQuantity: 5 }))).toBe(false)
  })

  it('low stock and out of stock earn a badge', () => {
    expect(stockNeedsAttention(makeProduct({ quantity: 3, minQuantity: 5 }))).toBe(true)
    expect(stockNeedsAttention(makeProduct({ quantity: 0, minQuantity: 5 }))).toBe(true)
  })

  it('variants without a known total stay quiet', () => {
    expect(
      stockNeedsAttention(
        makeProduct({ hasVariants: true, variantStockTotal: null, variantCount: 3 }),
      ),
    ).toBe(false)
  })
})

describe('productStatusConfig maps the domain status to a StatusBadge tone', () => {
  it('uses success, neutral (never red) and danger', () => {
    expect(productStatusConfig.active).toEqual({ tone: 'success', label: 'Activo' })
    expect(productStatusConfig.inactive).toEqual({ tone: 'neutral', label: 'Inactivo' })
    expect(productStatusConfig.out_of_stock).toEqual({ tone: 'danger', label: 'Sin stock' })
  })
})

describe('stock labels agree in number and have a compact form for cards', () => {
  it('writes 1 unidad, never "1 unidades"', () => {
    expect(getProductStockDisplay(makeProduct({ quantity: 1, minQuantity: 0 })).label).toBe('1 unidad')
    expect(getProductStockDisplay(makeProduct({ quantity: 24 })).label).toBe('24 unidades')
    expect(
      getProductStockDisplay(
        makeProduct({ hasVariants: true, variantStockTotal: 1, variantCount: 1 }),
      ).label,
    ).toBe('1 · 1 variante')
  })

  it('shortens variants to the unit total so a card footer fits on one line', () => {
    expect(
      getProductStockCompactLabel(
        makeProduct({ hasVariants: true, variantStockTotal: 24, variantCount: 2 }),
      ),
    ).toBe('24 unidades')
    expect(
      getProductStockCompactLabel(
        makeProduct({ hasVariants: true, variantStockTotal: null, variantCount: 2 }),
      ),
    ).toBe('En variantes')
    expect(getProductStockCompactLabel(makeProduct({ quantity: 7 }))).toBe('7 unidades')
  })
})

describe('getProductReservedStock', () => {
  it('is null when nothing is reserved or the fields are absent', () => {
    expect(getProductReservedStock(makeProduct())).toBeNull()
    expect(getProductReservedStock(makeProduct({ reservedForBackorders: 0, availableToSell: 5 }))).toBeNull()
  })

  it('returns available and reserved when units are held for backorders', () => {
    const product = makeProduct({ quantity: 1, stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 })
    expect(getProductReservedStock(product)).toEqual({ available: 1, reserved: 2 })
  })

  it('falls back to the sellable quantity when availableToSell is missing', () => {
    expect(getProductReservedStock(makeProduct({ quantity: 4, reservedForBackorders: 2 }))).toEqual({
      available: 4,
      reserved: 2,
    })
  })

  it('uses the variant total as available for a product with variants', () => {
    const product = makeProduct({
      hasVariants: true,
      variantStockTotal: 7,
      variantCount: 2,
      reservedForBackorders: 3,
    })
    expect(getProductReservedStock(product)).toEqual({ available: 7, reserved: 3 })
  })
})

// PRODUCTOS-15: a service (or a product without stock control) has no stock to show.
describe('stock of what does not carry inventory', () => {
  it('reads «—» for a service, quiet, never «0 unidades»', () => {
    const service = makeProduct({ type: 'SERVICE', useStock: false, quantity: 0 })
    expect(getProductStockDisplay(service).label).toBe('—')
    expect(getProductStockCompactLabel(service)).toBe('—')
    expect(stockNeedsAttention(service)).toBe(false)
  })

  it('reads «—» for a product without stock control', () => {
    const untracked = makeProduct({ useStock: false, quantity: 0 })
    expect(getProductStockDisplay(untracked).label).toBe('—')
    expect(stockNeedsAttention(untracked)).toBe(false)
  })
})

// PRODUCTOS-17: «Queda 1 unidad», never «Quedan 1 unidad».
describe('getProductStockNote agrees in number', () => {
  it('uses the singular for one unit and the plural otherwise', () => {
    expect(getProductStockNote(makeProduct({ quantity: 1, minQuantity: 5 }))).toBe('Queda 1 unidad')
    expect(getProductStockNote(makeProduct({ quantity: 3, minQuantity: 5 }))).toBe('Quedan 3 unidades')
  })

  it('says nothing extra for healthy or empty stock', () => {
    expect(getProductStockNote(makeProduct({ quantity: 50, minQuantity: 5 }))).toBe('50 unidades')
    expect(getProductStockNote(makeProduct({ quantity: 0, minQuantity: 5 }))).toBe('0 unidades')
  })
})

// bulk-selling verify item 2: the list reading of a bulk product with reserved stock reads kg.
describe('getProductStockReading — bulk', () => {
  it('a bulk product with variants reads the variant total display as available', () => {
    const product = {
      id: 'g1', name: 'Croqueta', type: 'PRODUCT', useStock: true, hasVariants: true, quantity: 0, minQuantity: 0,
      variantStockTotal: 3000, variantStockTotalDisplay: '3.000', soldInBulk: true, quantityScale: 1000, displayUnit: 'kg',
      stockOnHand: 3400, reserved: { total: 400, backorders: 400, deferredSales: 0 },
    } as unknown as Product
    const reading = getProductStockReading(product)!
    expect(readingFigure(reading, 'available')).toBe('3.000 kg')
    expect(readingFigure(reading, 'onHand')).toBe('3.400 kg')
  })
})
