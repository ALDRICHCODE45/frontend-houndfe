import { describe, expect, it } from 'vitest'
import { filterInStock, isInStock, productCountLabel } from '../catalogFilters'
import type { PosCatalogItem } from '../../../interfaces/sale.types'

function item(overrides: Partial<PosCatalogItem> = {}): PosCatalogItem {
  return {
    id: 'p',
    name: 'P',
    sku: null,
    barcode: null,
    unit: null,
    hasVariants: false,
    useStock: true,
    category: null,
    brand: null,
    mainImage: null,
    images: [],
    price: null,
    stock: { quantity: 3, minQuantity: 1 },
    variants: [],
    ...overrides,
  }
}

const variant = (quantity: number) => ({ id: `v${quantity}`, stock: { quantity, minQuantity: 0 } }) as never

describe('catalogFilters — «Con existencias» (T4e S3)', () => {
  it('keeps products that do not track stock', () => {
    expect(isInStock(item({ useStock: false, stock: { quantity: 0, minQuantity: 0 } }))).toBe(true)
  })

  it('uses the product stock when present', () => {
    expect(isInStock(item({ stock: { quantity: 1, minQuantity: 5 } }))).toBe(true)
    expect(isInStock(item({ stock: { quantity: 0, minQuantity: 0 } }))).toBe(false)
  })

  it('sums the variants when the product row has no stock', () => {
    expect(isInStock(item({ stock: null, variants: [variant(0), variant(2)] }))).toBe(true)
    expect(isInStock(item({ stock: null, variants: [variant(0), variant(0)] }))).toBe(false)
  })

  it('keeps a product with no stock facts at all (nothing says it is out)', () => {
    expect(isInStock(item({ stock: null, variants: [] }))).toBe(true)
  })

  it('filters only when the toggle is on and never mutates the source', () => {
    const list = [item({ id: 'a' }), item({ id: 'b', stock: { quantity: 0, minQuantity: 0 } })]
    expect(filterInStock(list, false).map((i) => i.id)).toEqual(['a', 'b'])
    expect(filterInStock(list, true).map((i) => i.id)).toEqual(['a'])
    expect(list).toHaveLength(2)
  })

  it('pluralizes the count', () => {
    expect(productCountLabel(1)).toBe('1 producto')
    expect(productCountLabel(14)).toBe('14 productos')
  })
})
