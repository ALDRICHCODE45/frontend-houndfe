/**
 * linked-products T3 (S5, handoff 75 §3.2–§3.3, §4.2): the words of the «En N sucursales» badge,
 * the stock of another branch, «Varía por sucursal» and the «Copiar a sucursales…» payload.
 */
import { describe, expect, it } from 'vitest'
import {
  branchesDifferingIn,
  differingSummary,
  linkedBranchesLabel,
  linkedFieldLabel,
  linkedStockText,
} from '../linkedBranches'
import { buildCopyItems, copyTakesStock } from '../linkedCopy'
import type { LinkedBranchProduct } from '../../interfaces/product-links.types'
import type { Product } from '../../interfaces/product.types'

const branch = (over: Partial<LinkedBranchProduct>): LinkedBranchProduct => ({
  tenantId: 't',
  name: 'Sucursal Norte',
  access: 'EDIT',
  productId: 'p',
  productName: 'Croqueta',
  archived: false,
  stock: null,
  differingFields: [],
  ...over,
})

describe('linkedBranchesLabel', () => {
  it('is hidden when the product is not linked and counts this branch otherwise', () => {
    expect(linkedBranchesLabel(0)).toBeNull()
    expect(linkedBranchesLabel(undefined)).toBeNull()
    expect(linkedBranchesLabel(2)).toBe('En 3 sucursales')
    expect(linkedBranchesLabel(1)).toBe('En 2 sucursales')
  })
})

describe('linkedStockText', () => {
  it('reads the server display texts with the bulk unit and «—» without stock', () => {
    expect(linkedStockText(null)).toBe('—')
    expect(
      linkedStockText({
        stockOnHand: 12,
        availableToSell: 10,
        stockOnHandDisplay: '12',
        availableToSellDisplay: '10',
        displayUnit: null,
        variants: [],
      }),
    ).toBe('12 en stock · 10 disponibles')
    expect(
      linkedStockText({
        stockOnHand: 12400,
        availableToSell: 12400,
        stockOnHandDisplay: '12.400',
        availableToSellDisplay: '12.400',
        displayUnit: 'kg',
        variants: [],
      }),
    ).toBe('12.400 kg en stock · 12.400 kg disponibles')
    expect(
      linkedStockText({
        stockOnHand: 0,
        availableToSell: 0,
        stockOnHandDisplay: '0',
        availableToSellDisplay: '0',
        displayUnit: null,
        variants: [],
      }),
    ).toBe('Sin stock')
  })
})

describe('«Varía por sucursal»', () => {
  const branches = [
    branch({ tenantId: 'n', name: 'Sucursal Norte', differingFields: ['priceCents', 'priceList:gpl-may'] }),
    branch({ tenantId: 's', name: 'Sucursal Sur', differingFields: ['sku', 'variant:k1:priceCents'] }),
    branch({ tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', productId: null, differingFields: [] }),
  ]

  it('names only the branches whose differing keys include the field', () => {
    expect(branchesDifferingIn(branches, ['priceCents']).map((b) => b.name)).toEqual(['Sucursal Norte'])
    expect(branchesDifferingIn(branches, ['sku', 'barcode']).map((b) => b.name)).toEqual(['Sucursal Sur'])
    expect(branchesDifferingIn(branches, ['name'])).toEqual([])
    expect(branchesDifferingIn(branches, ['images'])).toEqual([])
  })

  it('labels product, price list and variant keys in words', () => {
    const context = {
      priceListName: (id: string) => (id === 'gpl-may' ? 'Mayoreo' : null),
      variantName: (key: string) => (key === 'k1' ? 'Chico / Azul' : null),
    }
    expect(linkedFieldLabel('priceCents', context)).toBe('Precio de venta')
    expect(linkedFieldLabel('priceList:gpl-may', context)).toBe('Precio en Mayoreo')
    expect(linkedFieldLabel('variant:k1:priceCents', context)).toBe('Chico / Azul: precio')
    expect(linkedFieldLabel('variant:zz:price:gpl-may', context)).toBe('Una variante: precio en Mayoreo')
    expect(differingSummary(['priceCents', 'sku', 'images', 'quantity'], context)).toBe('Precio de venta y SKU')
  })
})

const product = (over: Partial<Product>): Product =>
  ({
    id: 'p1',
    name: 'Croqueta',
    type: 'PRODUCT',
    useStock: true,
    hasVariants: false,
    useLotsAndExpirations: false,
    soldInBulk: false,
    displayUnit: null,
    linkedBranchCount: 0,
    ...over,
  }) as Product

describe('«Copiar a sucursales…» payload', () => {
  it('copies every product to every chosen branch «Igual que aquí», without stock', () => {
    const products = [product({ id: 'a' }), product({ id: 'b' })]
    expect(copyTakesStock(products)).toBe(false)
    const { items, errors } = buildCopyItems(products, ['n', 's'], { stockMode: 'ZERO', stock: {} })
    expect(errors).toEqual({})
    expect(items).toEqual([
      { sourceProductId: 'a', targets: [{ tenantId: 'n', mode: 'SAME' }, { tenantId: 's', mode: 'SAME' }] },
      { sourceProductId: 'b', targets: [{ tenantId: 'n', mode: 'SAME' }, { tenantId: 's', mode: 'SAME' }] },
    ])
  })

  it('takes a stock per branch only for one product with its own stock', () => {
    expect(copyTakesStock([product({})])).toBe(true)
    expect(copyTakesStock([product({ hasVariants: true })])).toBe(false)
    expect(copyTakesStock([product({ useLotsAndExpirations: true })])).toBe(false)
    expect(copyTakesStock([product({ useStock: false })])).toBe(false)
    expect(copyTakesStock([product({ type: 'SERVICE' })])).toBe(false)

    const { items } = buildCopyItems([product({})], ['n', 's'], { stockMode: 'PER_BRANCH', stock: { n: '4', s: '' } })
    expect(items).toEqual([
      { sourceProductId: 'p1', targets: [{ tenantId: 'n', mode: 'SAME', initialStock: 4 }, { tenantId: 's', mode: 'SAME' }] },
    ])
  })

  it('sends a bulk product stock in base units and rejects what cannot be sent', () => {
    const bulk = product({ soldInBulk: true, displayUnit: 'kg' })
    expect(buildCopyItems([bulk], ['n'], { stockMode: 'PER_BRANCH', stock: { n: '1.5' } }).items).toEqual([
      { sourceProductId: 'p1', targets: [{ tenantId: 'n', mode: 'SAME', initialStock: 1500 }] },
    ])
    const bad = buildCopyItems([product({})], ['n'], { stockMode: 'PER_BRANCH', stock: { n: '2.5' } })
    expect(bad.errors).toEqual({ n: 'Escribe un número entero, 0 o más.' })
    expect(bad.items).toEqual([])
  })

  it('ignores typed stock when several products are copied', () => {
    const { items } = buildCopyItems([product({ id: 'a' }), product({ id: 'b' })], ['n'], {
      stockMode: 'PER_BRANCH',
      stock: { n: '9' },
    })
    expect(items.flatMap((item) => item.targets)).toEqual([
      { tenantId: 'n', mode: 'SAME' },
      { tenantId: 'n', mode: 'SAME' },
    ])
  })
})
