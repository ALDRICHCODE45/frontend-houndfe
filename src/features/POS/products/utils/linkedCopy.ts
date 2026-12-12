/**
 * linked-products T3 (S5, handoff 75 §4.2): «Copiar a sucursales…» from the product list.
 *
 * Every selected product goes to every chosen branch «Igual que aquí» (`mode: SAME`, no
 * per-field changes here). The stock is 0 by default; a number per branch is offered only when ONE
 * product with its own stock (no variants, no lots) is copied, to keep the bulk case simple. A bulk
 * product's stock is typed in its display unit and travels in base units (handoff 73 §1).
 */
import type { LinkedCopyItemRequest, LinkedCopyTarget } from '../interfaces/product-links.types'
import type { Product } from '../interfaces/product.types'
import { linkedStockError, parseLinkedStock } from './linkedCreate'

export type CopyStockMode = 'ZERO' | 'PER_BRANCH'

export interface CopyOptions {
  stockMode: CopyStockMode
  /** Typed stock by branch tenant id; '' = 0. */
  stock: Record<string, string>
}

type StockSource = Pick<Product, 'type' | 'useStock' | 'hasVariants' | 'useLotsAndExpirations'>

/** One product whose stock is its own (not per variant, not by lots). */
export function copyTakesStock(products: readonly StockSource[]): boolean {
  if (products.length !== 1) return false
  const [product] = products as [StockSource]
  return product.type !== 'SERVICE' && product.useStock && !product.hasVariants && !product.useLotsAndExpirations
}

export interface CopyBuild {
  items: LinkedCopyItemRequest[]
  /** Branch tenant id → why its stock cannot be sent; with any error nothing should be sent. */
  errors: Record<string, string>
}

export function buildCopyItems(products: readonly Product[], tenantIds: readonly string[], options: CopyOptions): CopyBuild {
  const withStock = options.stockMode === 'PER_BRANCH' && copyTakesStock(products)
  const bulk = products[0]?.soldInBulk === true
  const errors: Record<string, string> = {}
  const targets: LinkedCopyTarget[] = tenantIds.map((tenantId) => {
    const target: LinkedCopyTarget = { tenantId, mode: 'SAME' }
    if (!withStock) return target
    const text = options.stock[tenantId] ?? ''
    const error = linkedStockError(text, bulk)
    if (error) {
      errors[tenantId] = error
      return target
    }
    const stock = parseLinkedStock(text, bulk)
    if (typeof stock === 'number' && stock > 0) target.initialStock = stock
    return target
  })
  if (Object.keys(errors).length > 0) return { items: [], errors }
  return {
    items: products.map((product) => ({ sourceProductId: product.id, targets: targets.map((target) => ({ ...target })) })),
    errors,
  }
}
