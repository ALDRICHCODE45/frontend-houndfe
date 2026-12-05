import { describe, expect, it } from 'vitest'
import { canReadProductCost } from '../product-cost-access'

// D3 (handoffs 50 §11 / 51): cost, margin and gain need read:ProductCost; manage:all implies it,
// manage:Product and the edit or inventory permissions do not.
describe('canReadProductCost', () => {
  it.each([
    [['read:ProductCost'], true],
    [['manage:all'], true],
    [['manage:Product'], false],
    [['update:Product', 'create:Product'], false],
    [['read:InventoryJournal'], false],
    [[], false],
  ])('%j → %s', (codes, expected) => {
    expect(canReadProductCost(codes)).toBe(expected)
  })
})
