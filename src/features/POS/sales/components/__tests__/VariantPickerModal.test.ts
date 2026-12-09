import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import VariantPickerModal from '../VariantPickerModal.vue'
import type { PosCatalogVariant } from '../../interfaces/sale.types'

describe('VariantPickerModal.vue', () => {
  const mockVariants: PosCatalogVariant[] = [
    {
      id: 'var-1',
      name: 'Ibuprofeno 400mg',
      sku: 'IBU-400',
      barcode: null,
      mainImage: null,
      price: {
        priceCents: 8500,
        priceDecimal: 85.0,
        priceListName: 'PUBLICO',
      },
      stock: {
        quantity: 150,
        minQuantity: 10,
      },
    },
    {
      id: 'var-2',
      name: 'Ibuprofeno 600mg',
      sku: 'IBU-600',
      barcode: null,
      mainImage: 'https://example.com/ibu600.jpg',
      price: {
        priceCents: 12000,
        priceDecimal: 120.0,
        priceListName: 'PUBLICO',
      },
      stock: {
        quantity: 200,
        minQuantity: 10,
      },
    },
  ]

  beforeEach(() => {
    // No setup needed for prop-driven modal
  })

  it('renders immediately with prop variants (no API fetch)', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body, // Attach to body so teleported content is accessible
    })

    await wrapper.vm.$nextTick()

    // Verify modal renders variants immediately without loading state
    const variantRows = document.body.querySelectorAll('[data-testid^="variant-row-"]')
    expect(variantRows.length).toBe(2)

    wrapper.unmount()
  })

  it('displays variant details correctly (name, sku, price, stock)', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    const firstRow = document.body.querySelector('[data-testid="variant-row-var-1"]')
    expect(firstRow).not.toBeNull()
    expect(firstRow?.textContent).toContain('Ibuprofeno 400mg')
    expect(firstRow?.textContent).toContain('IBU-400')
    expect(firstRow?.textContent).toContain('150 unidades')

    wrapper.unmount()
  })

  // VENTAS-06 / D9: a $0.00 variant reads «Sin precio» (it cannot be charged), never «$0.00».
  it('shows «Sin precio» for a $0.00 variant', async () => {
    const zero = { ...mockVariants[0]!, price: { priceCents: 0, priceDecimal: 0, priceListName: 'PUBLICO' } }
    const wrapper = mount(VariantPickerModal, {
      props: { open: true, productId: 'prod-1', productName: 'Arnés', variants: [zero] },
      attachTo: document.body,
    })
    await wrapper.vm.$nextTick()

    const row = document.body.querySelector('[data-testid="variant-row-var-1"]')
    expect(row?.textContent).toContain('Sin precio')
    expect(row?.textContent).not.toContain('$0.00')

    wrapper.unmount()
  })

  // UX audit 3.7: a sold-out variant is blocked with «Agotado» (danger), never added to fail later.
  it('blocks a sold-out variant and says «Agotado»', async () => {
    const out = { ...mockVariants[0]!, stock: { quantity: 0, minQuantity: 2 } }
    const wrapper = mount(VariantPickerModal, {
      props: { open: true, productId: 'prod-1', productName: 'Arnés', variants: [out] },
      attachTo: document.body,
    })
    await wrapper.vm.$nextTick()

    const row = document.body.querySelector('[data-testid="variant-row-var-1"]') as HTMLButtonElement
    expect(row.disabled).toBe(true)
    expect(row.textContent).toContain('Agotado')
    expect(row.textContent).not.toContain('0 unidades')
    row.click()
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('add-variant')).toBeUndefined()
    expect(document.body.textContent).toContain('Agregar Arnés')

    wrapper.unmount()
  })

  it('emits add-variant with productId and variantId on click', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    const firstRow = document.body.querySelector('[data-testid="variant-row-var-1"]') as HTMLElement
    expect(firstRow).not.toBeNull()
    firstRow?.click()

    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('add-variant')?.[0]).toEqual(['prod-1', 'var-1'])

    wrapper.unmount()
  })

  it('displays placeholder icon when variant has no image', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    const firstRow = document.body.querySelector('[data-testid="variant-row-var-1"]')
    expect(firstRow).not.toBeNull()
    // When no image, there should be no img tag
    const img = firstRow?.querySelector('img')
    expect(img).toBeNull()

    wrapper.unmount()
  })

  it('displays image when variant has mainImage', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    const secondRow = document.body.querySelector('[data-testid="variant-row-var-2"]')
    expect(secondRow).not.toBeNull()
    const img = secondRow?.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('src')).toBe('https://example.com/ibu600.jpg')

    wrapper.unmount()
  })

  it('shows empty state when no variants provided', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: [],
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    expect(document.body.textContent).toContain('Sin resultados')

    wrapper.unmount()
  })

  // T6 / S3,S4 — optional, inert portal opt-in forwarded to the installed
  // UModal `ui.content` path; absent prop keeps the native defaults.
  const FORM_PORTAL = 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal'

  it('forwards the marker onto the installed Modal ui.content path when opted in', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
        portalClass: FORM_PORTAL,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    expect(wrapper.findComponent({ name: 'Modal' }).props('ui')).toEqual({ content: FORM_PORTAL })
    const contentRoot = document.body.querySelector('[data-slot="content"]')
    expect(contentRoot).not.toBeNull()
    expect(contentRoot!.classList.contains('quotations-workspace-portal')).toBe(true)

    wrapper.unmount()
  })

  it('leaves the installed Modal ui untouched when the prop is absent', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'prod-1',
        productName: 'Ibuprofeno',
        variants: mockVariants,
      },
      attachTo: document.body,
    })

    await wrapper.vm.$nextTick()

    expect(wrapper.findComponent({ name: 'Modal' }).props('ui')).toBeUndefined()
    const contentRoot = document.body.querySelector('[data-slot="content"]')
    expect(contentRoot).not.toBeNull()
    expect(contentRoot!.classList.contains('quotations-workspace-portal')).toBe(false)

    wrapper.unmount()
  })
})

// bulk-selling verify item 2 (handoff 73 §5): a bulk product's variants never read «12400 unidades».
describe('VariantPickerModal — bulk variants', () => {
  it('reads each variant stock in kg (display text, else scaled), reserved too', async () => {
    const wrapper = mount(VariantPickerModal, {
      props: {
        open: true,
        productId: 'g1',
        productName: 'Croqueta',
        displayUnit: 'kg',
        quantityScale: 1000,
        variants: [
          { id: 'v1', name: 'Pollo', sku: null, barcode: null, mainImage: null, price: null, stock: { quantity: 12400, minQuantity: 0, quantityDisplay: '12.400' } },
          { id: 'v2', name: 'Res', sku: null, barcode: null, mainImage: null, price: null, stock: { quantity: 3000, minQuantity: 0, reservedForBackorders: 400 } },
        ],
      },
      attachTo: document.body,
    })
    await wrapper.vm.$nextTick()
    const text = document.body.textContent ?? ''
    expect(text).toContain('12.400 kg')
    expect(text).toContain('Disponible 3.000 kg · Apartado 0.400 kg')
    expect(text).not.toContain('12400 unidades')
    wrapper.unmount()
  })
})
