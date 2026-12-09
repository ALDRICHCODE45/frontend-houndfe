/**
 * bulk-selling T1 (handoff 73 §3, §4): selling a product in bulk and its «armadas» presentations.
 *
 *   POST   /products/:id/bulk                          update:Product
 *   GET    /products/:id/presentations[?archived=]     read:Product
 *   POST   /products/:id/presentations                 update:Product
 *   PATCH  /products/:id/presentations/:presentationId update:Product (edit, archive, restore)
 *
 * Presentations are archived, never deleted (§12.6): archiving goes through PATCH `archived: true`
 * so restoring is the same call with `false`.
 */
import { http } from '@/core/shared/api/http'
import type {
  ConvertBulkBody,
  CreatePresentationBody,
  PresentationArchivedFilter,
  ProductPresentation,
  UpdatePresentationBody,
} from '../interfaces/bulk.types'
import type { ProductBackendResponse, ProductDetail } from '../interfaces/product.types'
import { mapProductDetailResponse } from './product.api'

export const productBulkApi = {
  /** §3: 200 with the converted product detail; asking for the current state is a no-op. */
  async convert(productId: string, body: ConvertBulkBody): Promise<ProductDetail> {
    const { data } = await http.post<ProductBackendResponse>(`/products/${productId}/bulk`, body)
    return mapProductDetailResponse(data)
  },

  async listPresentations(
    productId: string,
    archived: PresentationArchivedFilter = 'exclude',
  ): Promise<ProductPresentation[]> {
    const { data } = await http.get<ProductPresentation[]>(`/products/${productId}/presentations`, {
      params: { archived },
    })
    return data
  },

  async createPresentation(productId: string, body: CreatePresentationBody): Promise<ProductPresentation> {
    const { data } = await http.post<ProductPresentation>(`/products/${productId}/presentations`, body)
    return data
  },

  async updatePresentation(
    productId: string,
    presentationId: string,
    body: UpdatePresentationBody,
  ): Promise<ProductPresentation> {
    const { data } = await http.patch<ProductPresentation>(
      `/products/${productId}/presentations/${presentationId}`,
      body,
    )
    return data
  },

  archivePresentation(productId: string, presentationId: string): Promise<ProductPresentation> {
    return productBulkApi.updatePresentation(productId, presentationId, { archived: true })
  },

  restorePresentation(productId: string, presentationId: string): Promise<ProductPresentation> {
    return productBulkApi.updatePresentation(productId, presentationId, { archived: false })
  },
}
