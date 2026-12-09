// reserved-stock T1 (handoff 70 §9): reload the stock readings after a delivery or a cancellation.
import { describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/vue-query'
import { invalidateStockReadings } from '../stockRefresh'

describe('invalidateStockReadings', () => {
  it('marks products, the inventory panel and kardex, and the POS catalog of the branch stale', () => {
    const invalidateQueries = vi.fn()
    invalidateStockReadings({ invalidateQueries } as unknown as QueryClient, 'tenant-1')
    expect(invalidateQueries.mock.calls.map(([options]) => options.queryKey)).toEqual([
      ['products', 'tenant-1'],
      ['inventory-stock'],
      ['inventory-movements'],
      ['sales', 'tenant-1', 'pos-catalog'],
    ])
  })
})
