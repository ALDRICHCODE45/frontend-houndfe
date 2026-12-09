/** bulk-selling verify item 2 (handoff 73 §5): the POS product detail of a bulk product reads kg. */
import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductDetailModal from '../ProductDetailModal.vue'
import { saleApi } from '../../api/sale.api'

vi.mock('../../api/sale.api', () => ({ saleApi: { getProductDetail: vi.fn() } }))

const detail = {
  id: 'g1', name: 'Croqueta granel', description: null, sku: null, barcode: null, unit: 'KILOGRAMO',
  hasVariants: true, useStock: true, enabledForPos: true, category: null, brand: null, mainImage: null, images: [],
  price: { priceCents: 8000, priceDecimal: 80, priceListName: 'PUBLICO' },
  stock: { quantity: 12400, minQuantity: 0, location: null, quantityDisplay: '12.400', reservedForBackorders: 400 },
  soldInBulk: true, quantityScale: 1000, displayUnit: 'kg',
  variants: [
    { id: 'v1', name: 'Pollo', sku: null, barcode: null, mainImage: null, price: null, stock: { quantity: 3000, minQuantity: 0, location: null } },
  ],
}

describe('ProductDetailModal — bulk', () => {
  it('reads reserved stock and variant stock in kg, never grams', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue(detail as never)
    // The detail loads when the modal opens.
    const props = reactive({ open: false, productId: 'g1', variantId: null })
    // The detail links to the product page; no router in this unit test.
    mountWithUApp(ProductDetailModal, { attachTo: document.body, props, global: { stubs: { RouterLink: true } } })
    props.open = true
    await flushPromises()
    const text = document.body.textContent ?? ''
    expect(text).toContain('Disponible 12.400 kg · Apartado 0.400 kg')
    expect(text).toContain('3.000 kg')
    expect(text).not.toContain('3000 u')
    expect(text).not.toContain('Disponible 12400')
  })
})
