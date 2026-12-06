/**
 * T4j (handoff 45 — POS catalog filters): `inStock` and `categoryCounts` on
 * GET /sales/pos-catalog. Kept beside `saleApi.searchPosCatalog`, which already
 * forwards its params object to axios untouched, so no transport change.
 */
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import type { PosCatalogResponse, PosCatalogSearchParams } from '../interfaces/sale.types'
import { saleApi } from './sale.api'

/** A category as the catalog filters show it (re-exported by useProductSearch). */
export interface CategoryChip {
  id: string
  name: string
  count: number
}

/** One row of `categoryCounts`: products matching q/brandId/inStock in a category. */
export interface PosCatalogCategoryCount {
  categoryId: string
  name: string
  count: number
}

/**
 * `categoryCounts` is optional on the type: an older API (before handoff 45)
 * omits it and the chips must degrade to empty, not crash.
 */
export interface PosCatalogFilteredResponse extends PosCatalogResponse {
  categoryCounts?: PosCatalogCategoryCount[]
}

export interface PosCatalogFilterParams extends PosCatalogSearchParams {
  /** «Con existencias». Sent as `inStock=true` only when on; absent otherwise. */
  inStock?: boolean
}

/** Request params: `inStock` is present only when true (absent = previous behaviour). */
export function posCatalogParams(p: PosCatalogFilterParams): PosCatalogFilterParams {
  const params: PosCatalogFilterParams = {
    q: p.q,
    limit: p.limit,
    offset: p.offset,
    categoryId: p.categoryId,
  }
  if (p.brandId !== undefined) params.brandId = p.brandId
  if (p.inStock) params.inStock = true
  return params
}

/** Every POS catalog slot of a tenant (all searches, categories and stock filters). */
export function posCatalogPrefix(tenantId: string) {
  return saleQueryKeys.posCatalog(tenantId).slice(0, 3) as ['sales', string, 'pos-catalog']
}

/** Shared pos-catalog key + the stock filter, so in-stock and full pages never share a cache slot. */
export function posCatalogQueryKey(tenantId: string, p: PosCatalogFilterParams) {
  return [...saleQueryKeys.posCatalog(tenantId, p), p.inStock ? 'in-stock' : 'all'] as const
}

export function fetchPosCatalog(p: PosCatalogFilterParams): Promise<PosCatalogFilteredResponse> {
  return saleApi.searchPosCatalog(posCatalogParams(p)) as Promise<PosCatalogFilteredResponse>
}

/**
 * Chips from the server tally, most products first (the first ones become the
 * «frequent» chips); `Array.prototype.sort` is stable, so ties keep the
 * server's name order.
 */
export function categoryCountsOf(response: PosCatalogFilteredResponse | undefined): CategoryChip[] {
  const counts = response?.categoryCounts
  if (!Array.isArray(counts)) return []
  return counts
    .map((row) => ({ id: row.categoryId, name: row.name, count: row.count }))
    .sort((a, b) => b.count - a.count)
}
