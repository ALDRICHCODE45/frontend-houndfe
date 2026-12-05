import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ProductSearchResults from '../ProductSearchResults.vue'
import ProductSearchResultItem from '../ProductSearchResultItem.vue'
import type { PosCatalogItem } from '../../interfaces/sale.types'

// Stub child components
vi.mock('../ProductSearchResultItem.vue', () => ({
  default: {
    name: 'ProductSearchResultItem',
    template: '<div data-testid="result-item" @click="$emit(\'select\', item)">{{ item.name }}</div>',
    props: ['item'],
    emits: ['select'],
  },
}))

describe('ProductSearchResults.vue', () => {
  const mockResults: PosCatalogItem[] = [
    {
      id: 'prod-1',
      name: 'Product 1',
      sku: null,
      barcode: null,
      unit: null,
      hasVariants: false,
      useStock: true,
      category: null,
      brand: null,
      mainImage: null,
      images: [],
      price: {
        priceCents: 1000,
        priceDecimal: 10.0,
        priceListName: 'PUBLICO',
      },
      stock: {
        quantity: 10,
        minQuantity: 5,
      },
      variants: [],
    },
    {
      id: 'prod-2',
      name: 'Product 2',
      sku: null,
      barcode: null,
      unit: null,
      hasVariants: true,
      useStock: true,
      category: null,
      brand: null,
      mainImage: null,
      images: [],
      price: {
        priceCents: 2000,
        priceDecimal: 20.0,
        priceListName: 'PUBLICO',
      },
      stock: {
        quantity: 20,
        minQuantity: 5,
      },
      variants: [],
    },
  ]

  it('shows the empty state when no query and no items (empty catalog)', () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: false, isEmpty: true, hasQuery: false },
    })

    const state = wrapper.get('.hf-empty-state')
    expect(state.attributes('data-kind')).toBe('empty')
    expect(state.text()).toContain('Aún no hay productos para vender')
  })

  it('shows loading skeletons with no state chrome while loading', () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: true, isEmpty: false, hasQuery: true },
    })

    expect(wrapper.find('.sales-pos-product-grid').exists()).toBe(true)
    expect(wrapper.find('.hf-empty-state').exists()).toBe(false)
  })

  it('shows the no-match state when a query finds nothing', () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: false, isEmpty: true, hasQuery: true },
    })

    const state = wrapper.get('.hf-empty-state')
    expect(state.attributes('data-kind')).toBe('no-match')
    expect(state.text()).toContain('Ningún resultado')
    // VENTAS-21: plain words, no «habilitados para POS» jargon.
    expect(state.text()).toContain('Ningún producto coincide con la búsqueda. Prueba con otra palabra, el SKU o el código de barras.')
    expect(state.text()).not.toContain('POS')
  })

  // T4e S3/S4: with an active category or «Con existencias», an empty result says so and offers
  // one clear way out («Quitar filtros»); the search text is the panel's, it is never cleared here.
  it('shows «Quitar filtros» on an empty filtered result and emits clear-filters', async () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: false, isEmpty: true, hasQuery: false, filtersActive: true },
    })

    const state = wrapper.get('.hf-empty-state')
    expect(state.attributes('data-kind')).toBe('no-match')
    expect(state.text()).toContain('Ningún producto con estos filtros')
    const clear = wrapper.get('[data-testid="catalog-clear-filters"]')
    expect(clear.text()).toContain('Quitar filtros')
    await clear.trigger('click')
    expect(wrapper.emitted('clear-filters')).toHaveLength(1)
  })

  it('keeps the plain no-match state (no filter action) when only the search finds nothing', () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: false, isEmpty: true, hasQuery: true, filtersActive: false },
    })

    expect(wrapper.find('[data-testid="catalog-clear-filters"]').exists()).toBe(false)
    expect(wrapper.get('.hf-empty-state').text()).toContain('Ningún resultado')
  })

  it('shows the error state with Reintentar instead of the empty design', async () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: [], isLoading: false, isEmpty: true, hasQuery: false, isError: true },
    })

    const state = wrapper.get('[data-testid="catalog-error-state"]')
    expect(state.attributes('role')).toBe('alert')
    expect(state.attributes('data-kind')).toBe('error')
    expect(state.text()).toContain('No se pudo cargar el catálogo')
    await wrapper.get('[data-testid="catalog-retry"]').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(wrapper.find('.sales-pos-catalog-empty').exists()).toBe(false)
  })

  it('keeps showing results when a background refetch fails', () => {
    const wrapper = mount(ProductSearchResults, {
      props: { items: mockResults, isLoading: false, isEmpty: false, hasQuery: false, isError: true },
    })

    expect(wrapper.find('[data-testid="catalog-error-state"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="result-item"]')).toHaveLength(2)
  })

  it('renders result items when results exist', () => {
    const wrapper = mount(ProductSearchResults, {
      props: {
        items: mockResults,
        isLoading: false,
        isEmpty: false,
        hasQuery: true,
      },
      global: {
        components: {
          ProductSearchResultItem,
        },
      },
    })

    const items = wrapper.findAll('[data-testid="result-item"]')
    expect(items).toHaveLength(2)
    expect(items[0]?.text()).toContain('Product 1')
    expect(items[1]?.text()).toContain('Product 2')
  })

  it('emits select event when result item is clicked', async () => {
    const wrapper = mount(ProductSearchResults, {
      props: {
        items: mockResults,
        isLoading: false,
        isEmpty: false,
        hasQuery: true,
      },
      global: {
        components: {
          ProductSearchResultItem,
        },
      },
    })

    const items = wrapper.findAll('[data-testid="result-item"]')
    await items[0]?.trigger('click')

    expect(wrapper.emitted('select')).toBeTruthy()
    expect(wrapper.emitted('select')?.[0]).toEqual([mockResults[0]])
  })

  it('is scrollable when results are long', () => {
    const wrapper = mount(ProductSearchResults, {
      props: {
        items: mockResults,
        isLoading: false,
        isEmpty: false,
        hasQuery: true,
      },
      global: {
        components: {
          ProductSearchResultItem,
        },
      },
    })

    expect(wrapper.classes()).toContain('overflow-y-auto')
  })

  describe('grid columns — responsive breakpoints', () => {
    it('results grid uses correct responsive column counts', () => {
      // Mobile 1 col (horizontal cards), sm 3 cols, md+ 4 cols.
      const wrapper = mount(ProductSearchResults, {
        props: {
          items: mockResults,
          isLoading: false,
          isEmpty: false,
          hasQuery: true,
        },
        global: {
          components: {
            ProductSearchResultItem,
          },
        },
      })

      const html = wrapper.html()
      expect(html).toContain('grid-cols-1')
      expect(html).not.toContain('grid-cols-2')
      expect(html).toContain('sm:grid-cols-3')
      expect(html).toContain('md:grid-cols-4')
      expect(html).toContain('xl:grid-cols-4')
      expect(html).not.toContain('xl:grid-cols-5')
    })

    it('loading skeleton grid uses same responsive columns', () => {
      const wrapper = mount(ProductSearchResults, {
        props: {
          items: [],
          isLoading: true,
          isEmpty: false,
          hasQuery: false,
        },
      })

      const html = wrapper.html()
      expect(html).toContain('grid-cols-1')
      expect(html).not.toContain('grid-cols-2')
      expect(html).toContain('sm:grid-cols-3')
      expect(html).toContain('md:grid-cols-4')
    })

    it('loading skeleton cards mirror the horizontal mobile layout', () => {
      const wrapper = mount(ProductSearchResults, {
        props: { items: [], isLoading: true, isEmpty: false, hasQuery: false },
      })

      const html = wrapper.html()
      expect(html).toContain('sm:flex-col')
      expect(html).toContain('w-28')
      expect(html).toContain('sm:w-full')
    })
  })
})
