import { describe, expect, it } from 'vitest'
import {
  categoryCountsOf,
  posCatalogParams,
  posCatalogQueryKey,
  type PosCatalogFilteredResponse,
} from '../posCatalog'

// T4j (handoff 45): GET /sales/pos-catalog `inStock=true` + `categoryCounts`.

describe('posCatalogParams — inStock sent only when «Con existencias» is on', () => {
  it('omits inStock entirely when the toggle is off (previous behaviour)', () => {
    const params = posCatalogParams({ q: 'collar', limit: 42, offset: 0, categoryId: 'cat-1', inStock: false })
    expect(params).toEqual({ q: 'collar', limit: 42, offset: 0, categoryId: 'cat-1' })
    expect('inStock' in params).toBe(false)
  })

  it('sends inStock: true when the toggle is on (serialized by axios as "true")', () => {
    const params = posCatalogParams({ limit: 36, offset: 0, inStock: true })
    expect(params).toEqual({ q: undefined, limit: 36, offset: 0, categoryId: undefined, inStock: true })
  })
})

describe('posCatalogQueryKey — caches never mix in-stock and full results', () => {
  it('differs only by inStock for otherwise identical params', () => {
    const base = { q: 'collar', limit: 42, offset: 0, categoryId: 'cat-1' }
    const off = posCatalogQueryKey('t1', { ...base, inStock: false })
    const on = posCatalogQueryKey('t1', { ...base, inStock: true })
    expect(on).not.toEqual(off)
    expect(on).toContain('in-stock')
  })

  it('keeps the shared pos-catalog prefix (tenant scoped)', () => {
    const key = posCatalogQueryKey('t1', { limit: 36, offset: 0 })
    expect(key.slice(0, 3)).toEqual(['sales', 't1', 'pos-catalog'])
  })
})

describe('categoryCountsOf — chips read the server tally', () => {
  const response = (extra: Partial<PosCatalogFilteredResponse> = {}): PosCatalogFilteredResponse => ({
    items: [],
    total: 5,
    limit: 36,
    offset: 0,
    ...extra,
  })

  it('maps categoryCounts to chips, most products first (ties keep the server name order)', () => {
    const chips = categoryCountsOf(
      response({
        categoryCounts: [
          { categoryId: 'a', name: 'Accesorios', count: 2 },
          { categoryId: 'b', name: 'Alimento', count: 9 },
          { categoryId: 'c', name: 'Camas', count: 2 },
        ],
      }),
    )
    expect(chips).toEqual([
      { id: 'b', name: 'Alimento', count: 9 },
      { id: 'a', name: 'Accesorios', count: 2 },
      { id: 'c', name: 'Camas', count: 2 },
    ])
  })

  it('returns [] for an old response without categoryCounts (no crash)', () => {
    expect(categoryCountsOf(response())).toEqual([])
    expect(categoryCountsOf(undefined)).toEqual([])
  })
})
