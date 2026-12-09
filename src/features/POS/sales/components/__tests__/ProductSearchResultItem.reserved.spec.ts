// Live audit H1: the POS card of a product whose units are all held by deferred sales.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import ProductSearchResultItem from '../ProductSearchResultItem.vue'
import { RESERVED_STOCK_POLICY_KEY } from '../reservedStockPolicy'
import type { PosCatalogItem } from '../../interfaces/sale.types'

const item: PosCatalogItem = {
  id: 'prod-r', name: 'Rascador de Sisal Torre 80 cm', sku: null, barcode: null, unit: null, hasVariants: false,
  useStock: true, category: null, brand: null, mainImage: null, images: [],
  price: { priceCents: 64900, priceDecimal: 649, priceListName: 'PUBLICO' },
  stock: { quantity: 0, minQuantity: 1, stockOnHand: 2, reserved: { total: 2, backorders: 0, deferredSales: 2 } },
  variants: [],
}

function mountCard(policy: 'BLOCK' | 'ALLOW_WITH_PIN' | null) {
  return mount(ProductSearchResultItem, {
    props: { item, composition: true },
    global: { provide: { [RESERVED_STOCK_POLICY_KEY as symbol]: ref(policy) }, stubs: { UIcon: true } },
  })
}

describe('ProductSearchResultItem — stock held by deferred sales', () => {
  it('ALLOW_WITH_PIN: «Agregar» enabled, reading and «Apartado · se pide PIN al cobrar»', async () => {
    const wrapper = mountCard('ALLOW_WITH_PIN')
    const add = wrapper.get('[data-testid="add-action"]')
    expect(add.attributes('disabled')).toBeUndefined()
    expect(add.text()).toContain('Agregar')
    expect(wrapper.get('[data-testid="card-stock-line"]').text()).toBe('Disponible 0 · Apartado 2')
    expect(wrapper.get('[data-testid="card-stock-line"]').attributes('data-sales-pos-stock')).toBe('reserved')
    expect(wrapper.get('[data-testid="card-stock-note"]').text()).toBe('Apartado · se pide PIN al cobrar')
    await add.trigger('click')
    expect(wrapper.emitted('select')).toHaveLength(1)
  })

  it('BLOCK: stays «Agotado» and explains the reservation', () => {
    const wrapper = mountCard('BLOCK')
    expect(wrapper.get('[data-testid="add-action"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="add-action"]').text()).toBe('Agotado')
    expect(wrapper.get('[data-testid="card-stock-note"]').text()).toBe('Apartado para ventas por entregar')
  })

  it('without a provided policy (quotations) the charge decides: enabled', () => {
    const wrapper = mount(ProductSearchResultItem, { props: { item, composition: true }, global: { stubs: { UIcon: true } } })
    expect(wrapper.get('[data-testid="add-action"]').attributes('disabled')).toBeUndefined()
  })
})
