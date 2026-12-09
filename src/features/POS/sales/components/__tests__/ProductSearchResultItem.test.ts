import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ProductSearchResultItem from '../ProductSearchResultItem.vue'
import type { PosCatalogItem } from '../../interfaces/sale.types'

describe('ProductSearchResultItem.vue', () => {
  const simpleProduct: PosCatalogItem = {
    id: 'prod-1',
    name: 'Paracetamol 500mg',
    sku: 'PAR-500',
    barcode: '7501234567890',
    unit: 'UNIDAD',
    hasVariants: false,
    useStock: true,
    category: { id: 'cat-1', name: 'Medicamentos' },
    brand: { id: 'brand-1', name: 'Bayer' },
    mainImage: 'https://cdn.example.com/paracetamol.jpg',
    images: ['https://cdn.example.com/paracetamol.jpg'],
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
  }

  const variantProduct: PosCatalogItem = {
    id: 'prod-2',
    name: 'Camisa',
    sku: 'CAM-001',
    barcode: null,
    unit: 'UNIDAD',
    hasVariants: true,
    useStock: true,
    category: { id: 'cat-2', name: 'Ropa' },
    brand: null,
    mainImage: null,
    images: [],
    price: null,
    stock: null,
    variants: [
      {
        id: 'var-1',
        name: 'Roja M',
        sku: 'CAM-R-M',
        barcode: null,
        mainImage: null,
        price: {
          priceCents: 29900,
          priceDecimal: 299,
          priceListName: 'PUBLICO',
        },
        stock: {
          quantity: 5,
          minQuantity: 2,
        },
      },
      {
        id: 'var-2',
        name: 'Azul L',
        sku: 'CAM-A-L',
        barcode: null,
        mainImage: null,
        price: {
          priceCents: 29900,
          priceDecimal: 299,
          priceListName: 'PUBLICO',
        },
        stock: {
          quantity: 3,
          minQuantity: 2,
        },
      },
    ],
  }

  describe('simple product rendering', () => {
    it('should render product name', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      expect(wrapper.text()).toContain('Paracetamol 500mg')
    })

    it('should render formatted price from price.priceDecimal', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      expect(wrapper.text()).toContain('$49.98')
    })

    it('should render brand name when brand is present', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      expect(wrapper.text()).toContain('Bayer')
    })

    it('should render SKU subtitle when sku is present and no brand', () => {
      const noBrandProduct = { ...simpleProduct, brand: null }
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: noBrandProduct },
      })

      expect(wrapper.text()).toContain('PAR-500')
    })

    it('should show mainImage as thumbnail', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const img = wrapper.find('img')
      expect(img.exists()).toBe(true)
      expect(img.attributes('src')).toBe('https://cdn.example.com/paracetamol.jpg')
    })
  })

  describe('variant product rendering', () => {
    it('should show "Ver variantes" when price is null', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      expect(wrapper.text()).toContain('Ver variantes')
    })

    it('should show variant count when hasVariants is true', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      expect(wrapper.text()).toContain('2 variantes')
    })

    // Integration smoke L3: one variant is «1 variante», never «1 variantes».
    it('says «1 variante» in the singular', () => {
      const one = { ...variantProduct, variants: [variantProduct.variants[0]!] }
      const wrapper = mount(ProductSearchResultItem, { props: { item: one, composition: true } })
      expect(wrapper.get('[data-testid="variant-count-badge"]').text()).toBe('1 variante')
      const list = mount(ProductSearchResultItem, { props: { item: one } })
      expect(list.findAll('p').some((node) => node.text() === '1 variante')).toBe(true)
      expect(list.text()).not.toContain('1 variantes')
    })

    it('should show chevron icon as affordance for variant selection', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      const chevronIcon = wrapper.find('[data-testid="chevron-icon"]')
      expect(chevronIcon.exists()).toBe(true)
    })

    it('should hide stock badge when stock is null', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      const stockBadge = wrapper.find('[data-testid="stock-badge"]')
      expect(stockBadge.exists()).toBe(false)
    })
  })

  describe('null mainImage handling', () => {
    it('should show placeholder icon when mainImage is null', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      const placeholder = wrapper.find('[data-testid="placeholder-icon"]')
      expect(placeholder.exists()).toBe(true)
    })

    it('should not render img tag when mainImage is null', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      const img = wrapper.find('img')
      expect(img.exists()).toBe(false)
    })
  })

  describe('broken image URL handling', () => {
    it('should swap to placeholder when image fails to load', async () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: {
          item: {
            ...simpleProduct,
            mainImage: 'https://broken.url/image.jpg',
          },
        },
      })

      const img = wrapper.find('img')
      await img.trigger('error')

      const placeholder = wrapper.find('[data-testid="placeholder-icon"]')
      expect(placeholder.exists()).toBe(true)
    })
  })

  describe('null stock handling', () => {
    it('should hide stock badge when stock is null', () => {
      const productNoStock: PosCatalogItem = {
        ...simpleProduct,
        useStock: false,
        stock: null,
      }

      const wrapper = mount(ProductSearchResultItem, {
        props: { item: productNoStock },
      })

      const stockBadge = wrapper.find('[data-testid="stock-badge"]')
      expect(stockBadge.exists()).toBe(false)
    })
  })

  describe('14a.2 — stock badge format (#N) and useStock gating', () => {
    // R7 — stock badge MUST read `#{{ stock.quantity }}` (e.g. `#11`) and
    // MUST be visible only when `useStock === true` AND `stock != null`.

    it('14a.2 — renders stock badge as #N format (no "u" suffix)', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct }, // quantity: 120, useStock: true
      })
      const stockBadge = wrapper.find('[data-testid="stock-badge"]')
      expect(stockBadge.exists()).toBe(true)
      expect(stockBadge.text()).toBe('#120')
      // Old format must not remain.
      expect(stockBadge.text()).not.toContain('u')
      expect(stockBadge.text()).not.toMatch(/^\s*120\s*u\s*$/)
    })

    it('14a.2 — hides stock badge when useStock is false even if stock is present', () => {
      const productNoStockFlag: PosCatalogItem = {
        ...simpleProduct,
        useStock: false,
        stock: { quantity: 5, minQuantity: 1 },
      }
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: productNoStockFlag },
      })
      const stockBadge = wrapper.find('[data-testid="stock-badge"]')
      expect(stockBadge.exists()).toBe(false)
    })

    it('14a.2 — renders single-digit quantity as #N (no leading zeros)', () => {
      const productFew: PosCatalogItem = {
        ...simpleProduct,
        stock: { quantity: 11, minQuantity: 1 },
      }
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: productFew },
      })
      const stockBadge = wrapper.find('[data-testid="stock-badge"]')
      expect(stockBadge.text()).toBe('#11')
    })
  })

  describe('price display', () => {
    it('should render price right-aligned for simple product', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const price = wrapper.get('.tabular-nums')
      expect(price.text()).toContain('$49.98')
      expect(price.classes()).toContain('text-(--hf-heading)')
      expect(price.classes()).toContain('font-semibold')
    })

    it('should show variant count for products with variants', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: variantProduct },
      })

      const variantCount = wrapper.findAll('p').find((node) => node.text() === '2 variantes')
      expect(variantCount).toBeDefined()
      expect(variantCount?.classes()).toContain('text-(--hf-muted)')
    })
  })

  describe('mobile reflow — horizontal card below sm', () => {
    it('stacks image left and content right on mobile (vertical only from sm up)', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const root = wrapper.find('[data-testid="result-card"]')
      expect(root.exists()).toBe(true)
      expect(root.classes()).toContain('flex')
      expect(root.classes()).toContain('sm:flex-col')
    })

    it('fills a proportional full-height image panel on mobile', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const imageArea = wrapper.get('[data-testid="image-area"]')
      expect(imageArea.classes()).toEqual(
        expect.arrayContaining(['w-[43%]', 'min-h-28', 'sm:h-32', 'sm:w-full']),
      )
      expect(imageArea.classes()).not.toContain('h-28')
      expect(wrapper.get('img').classes()).toContain('object-cover')
    })

    it('renders a full-width mobile-only Agregar action inside content', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const addAction = wrapper.find('[data-testid="add-action"]')
      expect(addAction.exists()).toBe(true)
      expect(addAction.text()).toContain('Agregar')
      expect(addAction.classes()).toContain('w-full')
      expect(addAction.classes()).toContain('sm:hidden')
      expect(addAction.classes()).toContain('dark:bg-(--hf-action)')
      expect(addAction.classes()).toContain('dark:text-(--hf-on-action)')
    })

    it('hides the hover-revealed Agregar badge on mobile (sm+ only)', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      const badge = wrapper.find('[data-testid="add-hint"]')
      expect(badge.exists()).toBe(true)
      expect(badge.classes()).toContain('hidden')
      expect(badge.classes()).toContain('sm:flex')
    })

    it('emits select exactly once when the mobile Agregar action is clicked', async () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      await wrapper.find('[data-testid="add-action"]').trigger('click')

      expect(wrapper.emitted('select')).toHaveLength(1)
      expect(wrapper.emitted('select')?.[0]).toEqual([simpleProduct])
    })
  })

  describe('SKU subtitle handling', () => {
    it('should hide SKU subtitle when sku is null', () => {
      const noSkuProduct: PosCatalogItem = {
        ...simpleProduct,
        sku: null,
      }

      const wrapper = mount(ProductSearchResultItem, {
        props: { item: noSkuProduct },
      })

      // SKU subtitle should not be rendered
      const skuElement = wrapper.find('[data-testid="sku-subtitle"]')
      expect(skuElement.exists()).toBe(false)
    })
  })

  describe('interaction', () => {
    it('should emit select event when clicked', async () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      await wrapper.trigger('click')

      expect(wrapper.emitted('select')).toBeTruthy()
      expect(wrapper.emitted('select')?.[0]).toEqual([simpleProduct])
    })

    it('should have cursor-pointer class', () => {
      const wrapper = mount(ProductSearchResultItem, {
        props: { item: simpleProduct },
      })

      expect(wrapper.classes()).toContain('cursor-pointer')
    })
  })
})

// bulk-selling verify item 2 (handoff 73 §5): bulk cards read kg for reserved stock and variant sums.
describe('ProductSearchResultItem — bulk stock texts', () => {
  const bulkBase = {
    id: 'g1', name: 'Croqueta granel', sku: null, barcode: null, unit: 'KILOGRAMO', hasVariants: false, useStock: true,
    category: null, brand: null, mainImage: null, images: [], price: null, variants: [],
    soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' as const,
  }

  it('reserved stock reads «Disponible 12.400 kg · Apartado 0.400 kg»', () => {
    const wrapper = mount(ProductSearchResultItem, {
      props: { composition: true, item: { ...bulkBase, stock: { quantity: 12400, minQuantity: 0, quantityDisplay: '12.400', reservedForBackorders: 400 } } },
    })
    expect(wrapper.text()).toContain('Disponible 12.400 kg · Apartado 0.400 kg')
    expect(wrapper.text()).not.toContain('Disponible 12400')
  })

  it('a bulk product with variants sums them in grams and reads the sum in kg', () => {
    const variant = (id: string, quantity: number) => ({
      id, name: id, sku: null, barcode: null, mainImage: null, price: null, stock: { quantity, minQuantity: 0 },
    })
    const wrapper = mount(ProductSearchResultItem, {
      props: { composition: true, item: { ...bulkBase, hasVariants: true, stock: null, variants: [variant('a', 1200), variant('b', 3400)] } },
    })
    expect(wrapper.text()).toContain('4.600 kg disponibles')
    expect(wrapper.text()).not.toContain('4600')
  })
})

// Live bulk audit B3: a bulk stock badge reads «5.000 kg», never «#5.000 kg».
describe('ProductSearchResultItem — bulk stock badge (audit B3)', () => {
  it('drops the «#» in front of a kg figure; unit products keep «#120»', () => {
    const bulk = mount(ProductSearchResultItem, {
      props: {
        item: {
          id: 'g1', name: 'Croqueta', sku: null, barcode: null, unit: 'KILOGRAMO', hasVariants: false, useStock: true,
          category: null, brand: null, mainImage: null, images: [], price: null, variants: [],
          soldInBulk: true, quantityScale: 1000, displayUnit: 'kg', stock: { quantity: 5000, minQuantity: 0, quantityDisplay: '5.000' },
        },
      },
    })
    expect(bulk.get('[data-testid="stock-badge"]').text()).toBe('5.000 kg')
  })
})
