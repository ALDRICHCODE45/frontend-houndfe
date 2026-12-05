import { http } from '@/core/shared/api/http'
import type { TaxBasis } from '../interfaces/purchase-order.types'
import { centsToDecimal } from '../utils/order-money'

/** The catalog's current purchase cost, as a line would carry it. null when the catalog has none (or does not send it). */
export interface CatalogCost { amount: string; taxBasis: TaxBasis }
export interface OrderPickerProduct {
  id: string
  name: string
  type: string
  unit: string | null
  hasVariants: boolean
  useStock: boolean
  currentCost?: CatalogCost | null
}
export interface OrderPickerVariant {
  id: string
  name: string
  currentCost?: CatalogCost | null
}
export interface OrderProductListInput {
  search: string
  page: number
  limit: number
}
interface ProductPurchaseCost { mode?: 'NET' | 'GROSS'; netCents?: number | null; grossCents?: number | null }
type ProductRow = Omit<OrderPickerProduct, 'currentCost'> & { purchaseCost?: ProductPurchaseCost | null }
type VariantRow = Omit<OrderPickerVariant, 'currentCost'> & { purchaseNetCostCents?: number | null }

// A cost of 0 is the catalog's "not captured"; the cost is read in the mode it was captured (NET = sin impuestos).
function costOf(cents: number | null | undefined, taxBasis: TaxBasis): CatalogCost | null {
  return typeof cents === 'number' && cents > 0 ? { amount: centsToDecimal(cents), taxBasis } : null
}
function productCost(cost: ProductPurchaseCost | null | undefined): CatalogCost | null {
  if (!cost) return null
  return cost.mode === 'GROSS' ? costOf(cost.grossCents, 'INCLUDES_TAX') : costOf(cost.netCents, 'EXCLUDES_TAX')
}

export const purchaseOrderProductsApi = {
  async list(input: OrderProductListInput, signal?: AbortSignal): Promise<OrderPickerProduct[]> {
    const { search, page, limit } = input
    const response = await http.get<ProductRow[]>('/products', {
      params: { search, type: 'PRODUCT', page, limit }, signal,
    })
    return response.data.map(({ id, name, type, unit, hasVariants, useStock, purchaseCost }) => ({ id, name, type, unit, hasVariants, useStock, currentCost: productCost(purchaseCost) }))
  },
  async variants(productId: string, signal?: AbortSignal): Promise<OrderPickerVariant[]> {
    const response = await http.get<VariantRow[]>('/products/' + encodeURIComponent(productId) + '/variants', { signal })
    // A variant without its own cost inherits the product's: null here, so the product's proposal stays.
    return response.data.map(({ id, name, purchaseNetCostCents }) => ({ id, name, currentCost: costOf(purchaseNetCostCents, 'EXCLUDES_TAX') }))
  },
}
