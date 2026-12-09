/**
 * bulk-selling T5 (S7, handoff 73 §9.3): the name of the sale's list when it is not PUBLICO, so a
 * screen that only knows PUBLICO prices (POS catalog, search) can say the cart uses that list.
 */
import { describe, expect, it } from 'vitest'
import { nonPublicPriceListName } from '../salePriceList'

const lists = [
  { id: 'pub', name: 'PUBLICO', isDefault: true, createdAt: 'x', updatedAt: 'x' },
  { id: 'may', name: 'MAYOREO', isDefault: false, createdAt: 'x', updatedAt: 'x' },
]

describe('nonPublicPriceListName', () => {
  it('no list → null (PUBLICO)', () => {
    expect(nonPublicPriceListName(null, lists)).toBeNull()
    expect(nonPublicPriceListName(undefined, lists)).toBeNull()
  })

  it('the default list → null', () => {
    expect(nonPublicPriceListName('pub', lists)).toBeNull()
  })

  it('another list → its name', () => {
    expect(nonPublicPriceListName('may', lists)).toBe('MAYOREO')
  })

  it('a list not loaded yet still is not PUBLICO', () => {
    expect(nonPublicPriceListName('may', [])).toBe('la lista de la venta')
  })
})
