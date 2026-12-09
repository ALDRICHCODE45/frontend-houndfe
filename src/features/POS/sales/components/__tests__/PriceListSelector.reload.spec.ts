// T5 live check: after a reload the selector showed the raw list id («afc925de-a…») instead of its name,
// because the draft (with globalPriceListId) arrives before the price lists. The field must show the name
// once the lists load, and never the id meanwhile.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PriceListSelector from '../PriceListSelector.vue'
import { productApi } from '@/features/POS/products/api/product.api'
import type { GlobalPriceList } from '@/features/POS/products/interfaces/product.types'
import type { Sale } from '../../interfaces/sale.types'

const lists: GlobalPriceList[] = [
  { id: 'afc925de-aaaa-4bbb-8ccc-000000000001', name: 'Mayoreo', isDefault: false, createdAt: 'x', updatedAt: 'x' },
]
const draft = {
  id: 'sale-1', userId: 'u', status: 'DRAFT', items: [], totalCents: 0,
  globalPriceListId: lists[0]!.id, createdAt: 'x', updatedAt: 'x',
} as unknown as Sale

afterEach(() => vi.restoreAllMocks())

describe('PriceListSelector after a reload', () => {
  it('shows the list name once the lists arrive, never the raw id', async () => {
    let resolve!: (value: GlobalPriceList[]) => void
    vi.spyOn(productApi, 'getGlobalPriceLists').mockReturnValue(new Promise((r) => (resolve = r)))
    const wrapper = mount(PriceListSelector, {
      props: { activeDraft: draft, isMutating: false },
      global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
      attachTo: document.body,
    })
    await flushPromises()
    const input = () => wrapper.get('input').element as HTMLInputElement
    expect(input().value).not.toContain('afc925de')

    resolve(lists)
    await flushPromises()
    expect(input().value).toBe('Mayoreo')
    wrapper.unmount()
  })
})
