import { http } from '@/core/shared/api/http'
import type { TaxBasis } from '../interfaces/purchase-order.types'

/** The catalog's current purchase cost, as a line would carry it (D30: read from GET /procurement/purchase-orders/current-cost). */
export interface CatalogCost { amount: string; taxBasis: TaxBasis }
export interface OrderPickerProduct {
  id: string
  name: string
  type: string
  unit: string | null
  hasVariants: boolean
  useStock: boolean
  // Handoff 69 §8: GET /products returns it on every item and the mapper always keeps it. Optional only so pickers
  // built elsewhere (tests, drafts) can leave it unknown, which the receipt form treats as «may capture lots».
  useLotsAndExpirations?: boolean
}
export interface OrderPickerVariant {
  id: string
  name: string
}
export interface OrderProductListInput {
  search: string
  page: number
  limit: number
}
export const purchaseOrderProductsApi = {
  async list(input: OrderProductListInput, signal?: AbortSignal): Promise<OrderPickerProduct[]> {
    const { search, page, limit } = input
    const response = await http.get<OrderPickerProduct[]>('/products', {
      params: { search, type: 'PRODUCT', page, limit }, signal,
    })
    return response.data.map(({ id, name, type, unit, hasVariants, useStock, useLotsAndExpirations }) => ({
      id, name, type, unit, hasVariants, useStock, useLotsAndExpirations: useLotsAndExpirations === true,
    }))
  },
  async variants(productId: string, signal?: AbortSignal): Promise<OrderPickerVariant[]> {
    const response = await http.get<OrderPickerVariant[]>('/products/' + encodeURIComponent(productId) + '/variants', { signal })
    return response.data.map(({ id, name }) => ({ id, name }))
  },
}
