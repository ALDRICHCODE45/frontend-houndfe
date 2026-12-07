import { http } from '@/core/shared/api/http'

/**
 * ODD barcode-assignment (handoff 65 §3 and §7): the narrow barcode endpoints. A product without
 * variants carries its own code; a product with variants has one code per variant.
 */

export type BarcodeFormat = 'EAN_8' | 'UPC_E' | 'UPC_A' | 'EAN_13' | 'GTIN_14' | 'FREE'

/** The line that receives the code: the product (variantId null) or one variant. */
export interface BarcodeTarget {
  productId: string
  variantId: string | null
}

export interface BarcodeAssignment extends BarcodeTarget {
  name: string
  variantName: string | null
  sku: string | null
  barcode: string | null
  format: BarcodeFormat | null
}

export interface BarcodeQueueItem extends BarcodeTarget {
  name: string
  variantName: string | null
  sku: string | null
  imageUrl: string | null
  categoryId: string | null
  categoryName: string | null
}

export interface BarcodeQueuePage {
  items: BarcodeQueueItem[]
  /** Lines still without a code for these filters. */
  total: number
  page: number
  limit: number
}

export interface BarcodeQueueParams {
  page: number
  limit: number
  search?: string
  categoryId?: string | null
}

function barcodePath({ productId, variantId }: BarcodeTarget): string {
  const product = encodeURIComponent(productId)
  return variantId
    ? `/products/${product}/variants/${encodeURIComponent(variantId)}/barcode`
    : `/products/${product}/barcode`
}

export const productBarcodeApi = {
  /** Assign a code, or remove it with `null` (undo). The body carries only `barcode`. */
  async assign(target: BarcodeTarget, barcode: string | null): Promise<BarcodeAssignment> {
    const { data } = await http.patch<BarcodeAssignment>(barcodePath(target), { barcode })
    return data
  },

  async queue({ page, limit, search, categoryId }: BarcodeQueueParams): Promise<BarcodeQueuePage> {
    const params: Record<string, string | number> = { page, limit }
    const term = search?.trim()
    if (term) params.search = term
    if (categoryId) params.categoryId = categoryId
    const { data } = await http.get<BarcodeQueuePage>('/products/barcode-queue', { params })
    return data
  },
}
