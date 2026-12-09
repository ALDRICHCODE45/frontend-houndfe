import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import ProductSearchPanel from '../ProductSearchPanel.vue'
import type { PosCatalogItem, PosProductDetail } from '../../interfaces/sale.types'
import type { RemoteSearchResponse, RemoteSearchScope } from '@/features/global-search/remote/remote.types'

// ODD pos-barcode-scan T1 (S1–S5): Enter in «Buscar producto» resolves the
// typed code through the global search's exact-match contract (GET /search
// `exact`, handoff 47 §4). The remote source and the product detail are mocked;
// `useProductSearch` is stubbed so the visible cards can be stale on purpose.

const mockQuery = ref('')
const mockItems = ref<PosCatalogItem[]>([])

vi.mock('../../composables/useProductSearch', () => ({
  useProductSearch: () => ({
    query: mockQuery,
    items: computed(() => mockItems.value),
    total: computed(() => mockItems.value.length),
    isLoading: computed(() => false),
    isEmpty: computed(() => mockItems.value.length === 0),
    hasQuery: computed(() => mockQuery.value.length > 0),
    isError: computed(() => false),
    refetch: vi.fn(),
    categoryId: ref<string | undefined>(undefined),
    categories: computed(() => []),
    totalUnfiltered: computed(() => 0),
    inStockOnly: ref(false),
    allCategoriesTotal: computed(() => 0),
  }),
}))

type SearchRemote = (
  q: string,
  scopes: RemoteSearchScope[],
  options?: { signal?: AbortSignal; limit?: number },
) => Promise<RemoteSearchResponse>

const searchRemote = vi.fn<SearchRemote>()

vi.mock('@/features/global-search/remote/httpRemoteSource', () => ({
  createHttpSearchSources: () => ({
    remote: { available: true, searchRemote: (...args: Parameters<SearchRemote>) => searchRemote(...args) },
    recents: { list: vi.fn(), add: vi.fn(), clear: vi.fn() },
  }),
}))

const getProductDetail = vi.fn<(id: string) => Promise<PosProductDetail>>()

vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return { ...actual, saleApi: { ...actual.saleApi, getProductDetail: (id: string) => getProductDetail(id) } }
})

// barcode-assignment T2: «No encontramos ese código» checks the assign permission. This spec pins
// the scan without it (the notice alone); the assign flow lives in ProductSearchPanel.assignBarcode.
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: () => false }),
}))

const globalStubs = {
  ProductSearchResults: {
    name: 'ProductSearchResults',
    props: ['items', 'isLoading', 'isEmpty', 'hasQuery', 'isError', 'composition', 'filtersActive'],
    emits: ['select', 'view-detail', 'retry', 'clear-filters'],
    template:
      '<div data-testid="results-stub"><button v-for="i in items" :key="i.id" type="button" :data-testid="`add-${i.id}`" @click="$emit(\'select\', i)">{{ i.name }}</button></div>',
  },
  VariantPickerModal: {
    name: 'VariantPickerModal',
    props: ['open', 'productId', 'productName', 'variants', 'portalClass'],
    emits: ['update:open', 'add-variant'],
    template: '<div data-testid="variant-modal-stub" :data-open="String(open)" :data-product-id="productId" />',
  },
  ProductDetailModal: true,
  CatalogFilterBar: true,
}

function item(id: string, overrides: Partial<PosCatalogItem> = {}): PosCatalogItem {
  return {
    id,
    name: `Producto ${id}`,
    sku: null,
    barcode: null,
    unit: null,
    hasVariants: false,
    useStock: true,
    category: null,
    brand: null,
    mainImage: null,
    images: [],
    price: null,
    stock: { quantity: 5, minQuantity: 1 },
    variants: [],
    ...overrides,
  }
}

function productExact(meta: Record<string, unknown>, title = 'Croquetas'): RemoteSearchResponse {
  const productId = String(meta.productId)
  const variantId = (meta.variantId as string | null | undefined) ?? null
  return {
    groups: [],
    exact: {
      scope: 'products',
      item: {
        id: variantId ?? productId,
        title,
        match: { field: 'barcode', value: '7501' },
        meta: { variantId, hasVariants: false, addable: true, ...meta },
      },
    },
  }
}

const NO_EXACT: RemoteSearchResponse = { groups: [], exact: null }

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

let wrappers: VueWrapper[] = []

function mountPanel() {
  const wrapper = mount(ProductSearchPanel, { attachTo: document.body, global: { stubs: globalStubs } })
  wrappers.push(wrapper)
  return wrapper
}

function searchInput(wrapper: VueWrapper) {
  return wrapper.get('input[aria-label="Buscar producto"]')
}

async function scan(wrapper: VueWrapper, code: string) {
  const input = searchInput(wrapper)
  ;(input.element as HTMLInputElement).focus()
  await input.setValue(code)
  await input.trigger('keydown', { key: 'Enter' })
}

describe('ProductSearchPanel — barcode scan adds to the sale (pos-barcode-scan T1)', () => {
  beforeEach(() => {
    searchRemote.mockReset()
    getProductDetail.mockReset()
    mockQuery.value = ''
    mockItems.value = []
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  it('S1 — an exact product code adds it with the same add-product event as the click', async () => {
    mockItems.value = [item('p1', { mainImage: 'img-p1.webp' })]
    searchRemote.mockResolvedValue(productExact({ productId: 'p1' }))
    const wrapper = mountPanel()

    await scan(wrapper, ' 7501234567890 ')
    await flushPromises()

    expect(searchRemote).toHaveBeenCalledTimes(1)
    expect(searchRemote.mock.calls[0]![0]).toBe('7501234567890')
    expect(searchRemote.mock.calls[0]![1]).toEqual(['products'])
    expect(wrapper.emitted('add-product')).toEqual([['p1', null, 'img-p1.webp']])
  })

  it('S1 — a variant barcode adds that exact variant', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'p2', variantId: 'v2' }))
    const wrapper = mountPanel()

    await scan(wrapper, '7502')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toEqual([['p2', 'v2', null]])
  })

  it('S1 — scanning the same code twice adds two units', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'p1' }))
    const wrapper = mountPanel()

    await scan(wrapper, '7501')
    await flushPromises()
    await scan(wrapper, '7501')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toEqual([
      ['p1', null, null],
      ['p1', null, null],
    ])
  })

  it('S2 — an unknown code shows «No encontramos ese código» and adds nothing', async () => {
    mockItems.value = [item('first')]
    searchRemote.mockResolvedValue(NO_EXACT)
    const wrapper = mountPanel()

    await scan(wrapper, '0000000')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.text()).toContain('No encontramos ese código')
    // The typed text stays so the cashier can see / fix it.
    expect(mockQuery.value).toBe('0000000')
  })

  it('S2 — a name search plus Enter with no exact match never adds the first card', async () => {
    mockItems.value = [item('croq-1'), item('croq-2')]
    searchRemote.mockResolvedValue(NO_EXACT)
    const wrapper = mountPanel()

    await scan(wrapper, 'croquetas')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.find('[data-testid="variant-modal-stub"]').attributes('data-open')).toBe('false')
  })

  it('S2 — the notice goes away once the cashier types again', async () => {
    searchRemote.mockResolvedValue(NO_EXACT)
    const wrapper = mountPanel()

    await scan(wrapper, '0000000')
    await flushPromises()
    expect(wrapper.text()).toContain('No encontramos ese código')

    await searchInput(wrapper).setValue('00000001')
    expect(wrapper.text()).not.toContain('No encontramos ese código')
  })

  it('S2 — an exact match outside products (a sale folio) is not a product code', async () => {
    searchRemote.mockResolvedValue({
      groups: [],
      exact: { scope: 'sales', item: { id: 's1', title: 'A-202612-000045', meta: {} } },
    })
    const wrapper = mountPanel()

    await scan(wrapper, '45')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.text()).toContain('No encontramos ese código')
  })

  it('S2 — an exact product that cannot be added is not added and says why', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'p9', addable: false, stock: 0 }, 'Collar'))
    const wrapper = mountPanel()

    await scan(wrapper, '7509')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.text()).toContain('Collar')
  })

  it('S3 — a parent product with variants opens the variant picker (from the visible card)', async () => {
    mockItems.value = [item('pv', { hasVariants: true, variants: [] })]
    searchRemote.mockResolvedValue(productExact({ productId: 'pv', hasVariants: true, addable: false }))
    const wrapper = mountPanel()

    await scan(wrapper, 'CAMISA')
    await flushPromises()

    const modal = wrapper.get('[data-testid="variant-modal-stub"]')
    expect(modal.attributes('data-open')).toBe('true')
    expect(modal.attributes('data-product-id')).toBe('pv')
    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(getProductDetail).not.toHaveBeenCalled()
  })

  it('S3 — a parent not among the visible cards is loaded, then the picker adds the chosen variant', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'pz', hasVariants: true, addable: false }))
    getProductDetail.mockResolvedValue({
      ...item('pz', { hasVariants: true, mainImage: 'parent.webp' }),
      description: null,
      enabledForPos: true,
      stock: null,
      variants: [{ id: 'vz', name: 'Chica', sku: null, barcode: null, mainImage: 'vz.webp', price: null, stock: null }],
    })
    const wrapper = mountPanel()

    await scan(wrapper, 'PZ-001')
    await flushPromises()

    expect(getProductDetail).toHaveBeenCalledWith('pz')
    const modal = wrapper.findComponent({ name: 'VariantPickerModal' })
    expect(modal.props('open')).toBe(true)
    expect(modal.props('productId')).toBe('pz')

    modal.vm.$emit('add-variant', 'pz', 'vz')
    await nextTick()
    expect(wrapper.emitted('add-product')).toEqual([['pz', 'vz', 'vz.webp']])
  })

  it('S4 — after an add the input is cleared and keeps focus', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'p1' }))
    const wrapper = mountPanel()

    await scan(wrapper, '7501')
    await flushPromises()

    expect(mockQuery.value).toBe('')
    expect((searchInput(wrapper).element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(searchInput(wrapper).element)
  })

  it('S4 — an Enter before the answer adds only with that code’s answer, never the stale card', async () => {
    // The visible cards are still the previous search's result.
    mockItems.value = [item('stale')]
    const pending = deferred<RemoteSearchResponse>()
    searchRemote.mockReturnValue(pending.promise)
    const wrapper = mountPanel()

    await scan(wrapper, '7501')
    await flushPromises()
    expect(wrapper.emitted('add-product')).toBeUndefined()

    pending.resolve(productExact({ productId: 'fresh' }))
    await flushPromises()
    expect(wrapper.emitted('add-product')).toEqual([['fresh', null, null]])
  })

  it('S4 — two quick scans add both, in scan order, and the next scan’s text is kept', async () => {
    const first = deferred<RemoteSearchResponse>()
    const second = deferred<RemoteSearchResponse>()
    searchRemote.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = mountPanel()

    await scan(wrapper, 'AAA')
    // The scanner types the next code before the first answer arrives.
    await scan(wrapper, 'AAABBB')
    expect(searchRemote.mock.calls.map((c) => c[0])).toEqual(['AAA', 'BBB'])

    second.resolve(productExact({ productId: 'b' }))
    await flushPromises()
    expect(wrapper.emitted('add-product')).toBeUndefined()

    first.resolve(productExact({ productId: 'a' }))
    await flushPromises()
    expect(wrapper.emitted('add-product')).toEqual([
      ['a', null, null],
      ['b', null, null],
    ])
    expect(mockQuery.value).toBe('')
  })

  it('S4 — a failed lookup adds nothing', async () => {
    searchRemote.mockRejectedValue(new Error('network'))
    const wrapper = mountPanel()

    await scan(wrapper, '7501')
    await flushPromises()

    expect(wrapper.emitted('add-product')).toBeUndefined()
  })

  it('an empty Enter does not call the lookup', async () => {
    const wrapper = mountPanel()

    await scan(wrapper, '   ')
    await flushPromises()

    expect(searchRemote).not.toHaveBeenCalled()
  })

  it('S5 — Ctrl/⌘ K in the field is left alone (no lookup, no add, not prevented)', async () => {
    mockItems.value = [item('a')]
    const wrapper = mountPanel()
    const input = searchInput(wrapper)
    await input.setValue('7501')

    const ctrlK = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })
    const metaK = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true })
    input.element.dispatchEvent(ctrlK)
    input.element.dispatchEvent(metaK)
    await flushPromises()

    expect(ctrlK.defaultPrevented).toBe(false)
    expect(metaK.defaultPrevented).toBe(false)
    expect(searchRemote).not.toHaveBeenCalled()
    expect(wrapper.emitted('add-product')).toBeUndefined()
  })

  it('click-to-add still works and calls no lookup', async () => {
    mockItems.value = [item('a', { mainImage: 'a.webp' })]
    const wrapper = mountPanel()

    await wrapper.get('[data-testid="add-a"]').trigger('click')

    expect(wrapper.emitted('add-product')).toEqual([['a', null, 'a.webp']])
    expect(searchRemote).not.toHaveBeenCalled()
  })
})

describe('ProductSearchPanel — bulk products ask how much (bulk-selling T2, handoff 73 §9.1)', () => {
  beforeEach(() => {
    searchRemote.mockReset()
    getProductDetail.mockReset()
    mockQuery.value = ''
    mockItems.value = []
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  const bulkCard = (id: string) =>
    item(id, {
      name: 'Croqueta granel',
      unit: 'KILOGRAMO',
      soldInBulk: true,
      displayUnit: 'kg',
      price: { priceCents: 8000, priceDecimal: 80, priceListName: 'PUBLICO' },
    })

  it('tapping a bulk card emits add-bulk-product (never add-product, which would be 1 g)', async () => {
    mockItems.value = [bulkCard('g1')]
    const wrapper = mountPanel()
    await wrapper.get('[data-testid="add-g1"]').trigger('click')
    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.emitted('add-bulk-product')).toEqual([
      [
        {
          productId: 'g1',
          variantId: null,
          productName: 'Croqueta granel',
          variantName: null,
          displayUnit: 'kg',
          priceCents: 8000,
          imageUrl: null,
        },
      ],
    ])
  })

  it('tapping a normal card still emits add-product', async () => {
    mockItems.value = [item('n1')]
    const wrapper = mountPanel()
    await wrapper.get('[data-testid="add-n1"]').trigger('click')
    expect(wrapper.emitted('add-product')).toEqual([['n1', null, null]])
    expect(wrapper.emitted('add-bulk-product')).toBeUndefined()
  })

  it('scanning a bulk product off the visible cards looks it up once and asks how much', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'g2' }))
    getProductDetail.mockResolvedValue({ ...bulkCard('g2'), description: null, enabledForPos: true, stock: null, variants: [] })
    const wrapper = mountPanel()
    await scan(wrapper, '7501')
    await flushPromises()
    expect(getProductDetail).toHaveBeenCalledWith('g2')
    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.emitted('add-bulk-product')?.[0]?.[0]).toMatchObject({ productId: 'g2', displayUnit: 'kg' })
  })

  it('a scanned presentation code adds that presentation', async () => {
    searchRemote.mockResolvedValue(productExact({ productId: 'g3', presentationId: 'pr-9' }))
    const wrapper = mountPanel()
    await scan(wrapper, '7509')
    await flushPromises()
    expect(wrapper.emitted('add-presentation')).toEqual([['g3', null, 'pr-9']])
    expect(wrapper.emitted('add-product')).toBeUndefined()
  })
})
