import { describe, expect, it } from 'vitest'
import * as catalogFilters from '../catalogFilters'
import { productCountLabel } from '../catalogFilters'

describe('catalogFilters', () => {
  it('T4j — no client-side stock filter remains («Con existencias» is inStock=true on the server)', () => {
    expect('filterInStock' in catalogFilters).toBe(false)
    expect('isInStock' in catalogFilters).toBe(false)
  })

  it('pluralizes the count', () => {
    expect(productCountLabel(1)).toBe('1 producto')
    expect(productCountLabel(14)).toBe('14 productos')
  })
})
