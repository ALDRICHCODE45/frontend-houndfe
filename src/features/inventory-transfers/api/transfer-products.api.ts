import { http } from '@/core/shared/api/http'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import { bulkScaleOf, type BulkScale } from '@/features/POS/products/utils/bulk'

/** A product of the session branch for the transfer searches (audit M3/M8): name, SKU and what it can send today. */
export interface TransferProduct {
  id: string
  name: string
  sku: string | null
  type: string
  hasVariants: boolean
  useStock: boolean
  /** `availableToSell` of GET /products (already without what is reserved), or null when the backend omits it. */
  available: number | null
  /** `availableToSellDisplay` («12.400»), or null on an older answer. */
  availableDisplay: string | null
  /** Handoff 73 §10.2: a bulk product is sent in kg / l; null = whole units. */
  bulk: BulkScale | null
}
export interface TransferProductListInput { search: string; page: number; limit: number }
type RawProduct = { id: string; name: string; sku?: string | null; type: string; hasVariants: boolean; useStock: boolean; availableToSell?: number; quantity?: number
  availableToSellDisplay?: string; quantityDisplay?: string; soldInBulk?: boolean; quantityScale?: number; displayUnit?: BulkDisplayUnit | null; unit?: string | null }

export const transferProductsApi = {
  async list(input: TransferProductListInput, signal?: AbortSignal): Promise<TransferProduct[]> {
    const { search, page, limit } = input
    const response = await http.get<RawProduct[]>('/products', { params: { search, type: 'PRODUCT', page, limit }, signal })
    return response.data.map(({ id, name, sku, type, hasVariants, useStock, availableToSell, quantity, availableToSellDisplay, quantityDisplay, soldInBulk, quantityScale, displayUnit, unit }) => ({
      id, name, sku: sku ?? null, type, hasVariants, useStock,
      available: typeof availableToSell === 'number' ? availableToSell : typeof quantity === 'number' ? quantity : null,
      availableDisplay: typeof availableToSell === 'number' ? availableToSellDisplay ?? null : typeof quantity === 'number' ? quantityDisplay ?? null : null,
      bulk: soldInBulk === true ? bulkScaleOf({ soldInBulk, quantityScale, displayUnit, unit }) : null,
    }))
  },
}
