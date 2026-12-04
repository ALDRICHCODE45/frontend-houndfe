import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { useProductSearch } from '../useProductSearch'
import { saleApi } from '../../api/sale.api'
import type { PosCatalogResponse } from '../../interfaces/sale.types'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    searchPosCatalog: vi.fn(),
  },
}))

// Helper component to test composable in a component context
function mountComposable<T>(composable: () => T) {
  let result: T | undefined

  const TestComponent = defineComponent({
    setup() {
      result = composable()
      return () => h('div')
    },
  })

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  })

  const wrapper = mount(TestComponent, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
    },
  })

  return { result: result!, wrapper, queryClient }
}

describe('useProductSearch', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  describe('empty query loads first page', () => {
    it('should fetch first page when query is empty on mount', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [
          {
            id: 'prod-1',
            name: 'Aspirina 500mg',
            sku: 'ASP-500',
            barcode: null,
            unit: 'UNIDAD',
            hasVariants: false,
            useStock: true,
            category: null,
            brand: null,
            mainImage: null,
            images: [],
            price: {
              priceCents: 4998,
              priceDecimal: 49.98,
              priceListName: 'PUBLICO',
            },
            stock: {
              quantity: 120,
              minQuantity: 10,
            },
            variants: [],
          },
        ],
        total: 1,
        limit: 25,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(saleApi.searchPosCatalog).toHaveBeenCalledWith({
          q: undefined,
          limit: 36,
          offset: 0,
          categoryId: undefined,
        })
      })

      await vi.waitFor(() => {
        expect(result.items.value).toHaveLength(1)
        expect(result.items.value[0]?.name).toBe('Aspirina 500mg')
      })
    })

    it('should fetch first page with limit 36 and offset 0 when query is empty', async () => {
      // 14a.3 (sales-screen-redesign): unqueried page size bumped 24 → 36
      // to give the fixed 3-col grid room to fill before scrolling kicks in.
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 36,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(saleApi.searchPosCatalog).toHaveBeenCalledWith({
          q: undefined,
          limit: 36,
          offset: 0,
          categoryId: undefined,
        })
      })
    })
  })

  describe('debounced search', () => {
    it('should debounce query input for 250ms', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())

      // Clear the initial call from empty query
      vi.clearAllMocks()

      result.query.value = 'asp'
      await nextTick()
      
      // Should NOT fire immediately
      expect(saleApi.searchPosCatalog).not.toHaveBeenCalled()

      // Wait for debounce (250ms). 14a.3: queried limit bumped 30 → 42.
      await vi.waitFor(
        () => {
          expect(saleApi.searchPosCatalog).toHaveBeenCalledWith({
            q: 'asp',
            limit: 42,
            offset: 0,
            categoryId: undefined,
          })
        },
        { timeout: 300 }
      )
    })

    it('should fire only one request after multiple rapid changes', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 42,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())

      vi.clearAllMocks()

      // Rapid typing simulation
      result.query.value = 'a'
      await nextTick()
      result.query.value = 'as'
      await nextTick()
      result.query.value = 'asp'
      await nextTick()

      // Wait for debounce
      await vi.waitFor(
        () => {
          expect(saleApi.searchPosCatalog).toHaveBeenCalledTimes(1)
          expect(saleApi.searchPosCatalog).toHaveBeenCalledWith({
            q: 'asp',
            limit: 42,
            offset: 0,
            categoryId: undefined,
          })
        },
        { timeout: 300 }
      )
    })
  })

  describe('14a.3 — page size tuning (36 unqueried / 42 queried)', () => {
    // R-supp: page sizes were bumped as part of the sales-screen-redesign
    // so the fixed 3-col grid has enough rows to fill the panel without
    // scrolling immediately on mount.

    it('14a.3.2 — uses limit 36 for unqueried initial load', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 36,
        offset: 0,
      }
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(saleApi.searchPosCatalog).toHaveBeenCalledWith(
          expect.objectContaining({ q: undefined, limit: 36, offset: 0 }),
        )
      })
    })

    it('14a.3.2 — uses limit 42 once the user has typed a query', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 42,
        offset: 0,
      }
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())
      vi.clearAllMocks()

      result.query.value = 'aspirin'
      await nextTick()

      await vi.waitFor(
        () => {
          expect(saleApi.searchPosCatalog).toHaveBeenCalledWith(
            expect.objectContaining({ q: 'aspirin', limit: 42, offset: 0 }),
          )
        },
        { timeout: 300 },
      )
    })
  })

  describe('loading and error states', () => {
    it('should set isLoading=true while request is in flight', async () => {
      let resolveSearch: (value: PosCatalogResponse) => void = () => {}
      const searchPromise = new Promise<PosCatalogResponse>((resolve) => {
        resolveSearch = resolve
      })

      vi.mocked(saleApi.searchPosCatalog).mockReturnValue(searchPromise)

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.isLoading.value).toBe(true)
      })

      // Resolve the promise
      resolveSearch({
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      })

      await vi.waitFor(() => {
        expect(result.isLoading.value).toBe(false)
      })
    })

    it('should set isError=true when request fails', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockRejectedValue(new Error('Network error'))

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.isError.value).toBe(true)
      })
    })

    it('should clear isError on successful retry', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockRejectedValueOnce(new Error('Network error'))

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.isError.value).toBe(true)
      })

      // Mock successful response for retry
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValueOnce({
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      })
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValueOnce({
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      })

      result.query.value = 'retry'

      await vi.waitFor(
        () => {
          expect(result.isError.value).toBe(false)
        },
        { timeout: 300 }
      )
    })
  })

  describe('search results', () => {
    it('should return PosCatalogItem array from API response', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [
          {
            id: 'prod-1',
            name: 'Aspirina 500mg',
            sku: 'ASP-500',
            barcode: '7501234567890',
            unit: 'UNIDAD',
            hasVariants: false,
            useStock: true,
            category: { id: 'cat-1', name: 'Medicamentos' },
            brand: { id: 'brand-1', name: 'Bayer' },
            mainImage: 'https://cdn.example.com/asp-main.jpg',
            images: ['https://cdn.example.com/asp-main.jpg'],
            price: {
              priceCents: 4998,
              priceDecimal: 49.98,
              priceListName: 'PUBLICO',
            },
            stock: {
              quantity: 120,
              minQuantity: 10,
            },
            variants: [],
          },
          {
            id: 'prod-2',
            name: 'Paracetamol 500mg',
            sku: 'PAR-500',
            barcode: null,
            unit: 'UNIDAD',
            hasVariants: true,
            useStock: true,
            category: { id: 'cat-1', name: 'Medicamentos' },
            brand: null,
            mainImage: null,
            images: [],
            price: null,
            stock: null,
            variants: [
              {
                id: 'var-1',
                name: 'Caja 10',
                sku: 'PAR-500-10',
                barcode: null,
                mainImage: null,
                price: {
                  priceCents: 8000,
                  priceDecimal: 80,
                  priceListName: 'PUBLICO',
                },
                stock: {
                  quantity: 50,
                  minQuantity: 5,
                },
              },
            ],
          },
        ],
        total: 2,
        limit: 25,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.items.value).toHaveLength(2)
        expect(result.items.value[0]?.name).toBe('Aspirina 500mg')
        expect(result.items.value[1]?.hasVariants).toBe(true)
        expect(result.items.value[1]?.variants).toHaveLength(1)
      })
    })

    it('should return total count from API response', async () => {
      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 42,
        limit: 25,
        offset: 0,
      }

      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(mockResponse)

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.total.value).toBe(42)
      })
    })
  })

  describe('isEmpty computed', () => {
    it('should be true when query is not empty and results are empty', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue({
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      })

      const { result } = mountComposable(() => useProductSearch())

      result.query.value = 'nonexistent'

      await vi.waitFor(
        () => {
          expect(result.isEmpty.value).toBe(true)
        },
        { timeout: 300 }
      )
    })

    it('should be false when loading', async () => {
      let resolveSearch: (value: PosCatalogResponse) => void = () => {}
      const searchPromise = new Promise<PosCatalogResponse>((resolve) => {
        resolveSearch = resolve
      })

      vi.mocked(saleApi.searchPosCatalog).mockReturnValue(searchPromise)

      const { result } = mountComposable(() => useProductSearch())

      result.query.value = 'test'

      await nextTick()

      // While loading, isEmpty should be false (don't show "no results" yet)
      expect(result.isEmpty.value).toBe(false)

      resolveSearch({
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      })
    })

    it('should be true when query is empty and catalog has no products', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue({
        items: [],
        total: 0,
        limit: 24,
        offset: 0,
      })

      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => {
        expect(result.isEmpty.value).toBe(true)
      })
    })

    it('should be false when results are present', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue({
        items: [
          {
            id: 'prod-1',
            name: 'Test',
            sku: null,
            barcode: null,
            unit: null,
            hasVariants: false,
            useStock: false,
            category: null,
            brand: null,
            mainImage: null,
            images: [],
            price: null,
            stock: null,
            variants: [],
          },
        ],
        total: 1,
        limit: 25,
        offset: 0,
      })

      const { result } = mountComposable(() => useProductSearch())

      result.query.value = 'test'

      await vi.waitFor(
        () => {
          expect(result.isEmpty.value).toBe(false)
        },
        { timeout: 300 }
      )
    })
  })

  // T4j (handoff 45): server-side «Con existencias» + categoryCounts.
  describe('T4j — inStock and categoryCounts from GET /sales/pos-catalog', () => {
    const page = (extra: Record<string, unknown> = {}) =>
      ({ items: [], total: 0, limit: 36, offset: 0, ...extra }) as PosCatalogResponse

    it('sends inStock: true only while inStockOnly is on (and refetches: the key includes it)', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(page())
      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() => expect(saleApi.searchPosCatalog).toHaveBeenCalled())
      for (const [params] of vi.mocked(saleApi.searchPosCatalog).mock.calls) {
        expect(params).not.toHaveProperty('inStock')
      }

      vi.mocked(saleApi.searchPosCatalog).mockClear()
      result.inStockOnly.value = true
      await vi.waitFor(() =>
        expect(saleApi.searchPosCatalog).toHaveBeenCalledWith(
          expect.objectContaining({ q: undefined, limit: 36, offset: 0, inStock: true }),
        ),
      )
    })

    it('reads category counts from categoryCounts of the same response', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(
        page({
          total: 12,
          categoryCounts: [
            { categoryId: 'cat-a', name: 'Accesorios', count: 3 },
            { categoryId: 'cat-p', name: 'Perro', count: 8 },
          ],
        }),
      )
      const { result } = mountComposable(() => useProductSearch())

      await vi.waitFor(() =>
        expect(result.categories.value).toEqual([
          { id: 'cat-p', name: 'Perro', count: 8 },
          { id: 'cat-a', name: 'Accesorios', count: 3 },
        ]),
      )
    })

    it('no longer runs the separate 50-item tally query', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(page())
      mountComposable(() => useProductSearch())
      await vi.waitFor(() => expect(saleApi.searchPosCatalog).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 20))
      for (const [params] of vi.mocked(saleApi.searchPosCatalog).mock.calls) {
        expect(params.limit).not.toBe(50)
      }
      // Idle: the main, «Todas» and catalog-size queries share one key → one request.
      expect(saleApi.searchPosCatalog).toHaveBeenCalledTimes(1)
    })

    it('total comes from the server; «Todas las categorías» uses the server total without the category', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockImplementation(async (params) =>
        page(params.categoryId ? { total: 4 } : { total: 30 }),
      )
      const { result } = mountComposable(() => useProductSearch())
      await vi.waitFor(() => {
        expect(result.total.value).toBe(30)
        expect(result.allCategoriesTotal.value).toBe(30)
        expect(result.totalUnfiltered.value).toBe(30)
      })

      result.categoryId.value = 'cat-a'
      await vi.waitFor(() => expect(result.total.value).toBe(4))
      expect(result.allCategoriesTotal.value).toBe(30)
    })

    it('an old response without categoryCounts yields no chips instead of crashing', async () => {
      vi.mocked(saleApi.searchPosCatalog).mockResolvedValue(page({ total: 3 }))
      const { result } = mountComposable(() => useProductSearch())
      await vi.waitFor(() => expect(result.total.value).toBe(3))
      expect(result.categories.value).toEqual([])
    })
  })
})
