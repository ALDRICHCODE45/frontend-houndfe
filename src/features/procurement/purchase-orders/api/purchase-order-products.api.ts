import { http } from '@/core/shared/api/http'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import { bulkScaleOf, type BulkScale } from '@/features/POS/products/utils/bulk'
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
  // Handoff 73 §5 / §10.1: present only for a bulk product, which a receipt takes in kg / l.
  soldInBulk?: boolean
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
}
type RawPickerProduct = Omit<OrderPickerProduct, 'useLotsAndExpirations'> & { useLotsAndExpirations?: boolean }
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
    const response = await http.get<RawPickerProduct[]>('/products', {
      params: { search, type: 'PRODUCT', page, limit }, signal,
    })
    return response.data.map(({ id, name, type, unit, hasVariants, useStock, useLotsAndExpirations, soldInBulk, quantityScale, displayUnit }) => ({
      id, name, type, unit, hasVariants, useStock, useLotsAndExpirations: useLotsAndExpirations === true,
      ...(soldInBulk === true ? { soldInBulk: true, quantityScale: quantityScale ?? 1000, displayUnit: displayUnit ?? null } : {}),
    }))
  },
  /**
   * Handoff 73 §10.1: whether a product of an order is received in kg / l. Purchase order lines do not carry the bulk
   * reading on an older backend (doc 69 §9.13 adds it), so the receipt falls back to GET /products/:id; null for a
   * product sold in whole units.
   */
  async bulkScale(productId: string, signal?: AbortSignal): Promise<BulkScale | null> {
    const response = await http.get<{ soldInBulk?: boolean; quantityScale?: number; displayUnit?: BulkDisplayUnit | null; unit?: string | null }>('/products/' + encodeURIComponent(productId), { signal })
    return bulkScaleOf({ soldInBulk: response.data.soldInBulk, quantityScale: response.data.quantityScale, displayUnit: response.data.displayUnit, unit: response.data.unit })
  },
  async variants(productId: string, signal?: AbortSignal): Promise<OrderPickerVariant[]> {
    const response = await http.get<OrderPickerVariant[]>('/products/' + encodeURIComponent(productId) + '/variants', { signal })
    return response.data.map(({ id, name }) => ({ id, name }))
  },
}
