import { http } from '@/core/shared/api/http'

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
}
export interface TransferProductListInput { search: string; page: number; limit: number }
type RawProduct = { id: string; name: string; sku?: string | null; type: string; hasVariants: boolean; useStock: boolean; availableToSell?: number; quantity?: number }

export const transferProductsApi = {
  async list(input: TransferProductListInput, signal?: AbortSignal): Promise<TransferProduct[]> {
    const { search, page, limit } = input
    const response = await http.get<RawProduct[]>('/products', { params: { search, type: 'PRODUCT', page, limit }, signal })
    return response.data.map(({ id, name, sku, type, hasVariants, useStock, availableToSell, quantity }) => ({
      id, name, sku: sku ?? null, type, hasVariants, useStock,
      available: typeof availableToSell === 'number' ? availableToSell : typeof quantity === 'number' ? quantity : null,
    }))
  },
}
