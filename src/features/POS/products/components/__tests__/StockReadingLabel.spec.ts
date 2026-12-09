// reserved-stock T1 (handoff 70 §6): «810 · 20 apartados» with the breakdown and the available figure.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import StockReadingLabel from '../StockReadingLabel.vue'
import ReadOnlyStock from '../ReadOnlyStock.vue'

const reading = { onHand: 810, available: 790, reserved: { total: 20, backorders: 5, deferredSales: 15 } }

describe('StockReadingLabel', () => {
  it('shows physical · reserved, then available and the breakdown', () => {
    const wrapper = mount(StockReadingLabel, { props: { reading } })
    expect(wrapper.get('[data-testid="stock-reading-main"]').text().replace(/\s+/g, ' ')).toBe('810 · 20 apartados')
    const detail = wrapper.get('[data-testid="stock-reading-detail"]').text()
    expect(detail).toContain('Disponible 790')
    expect(detail).toContain('15 en ventas por entregar · 5 en pedidos por reposición')
    expect(wrapper.attributes('aria-label')).toBe('810 en almacén, 20 apartados, 790 disponibles para vender')
  })
})

describe('ReadOnlyStock with stock facts', () => {
  it('shows the reading when the facts carry reserved units', () => {
    const wrapper = mount(ReadOnlyStock, {
      props: { value: 790, stock: { stockOnHand: 810, reserved: reading.reserved, reservedForBackorders: 5 } },
    })
    expect(wrapper.text()).toContain('810 · 20 apartados')
    expect(wrapper.text()).toContain('Disponible 790')
  })

  it('keeps the plain figure when reserved.total is 0', () => {
    const wrapper = mount(ReadOnlyStock, {
      props: { value: 790, stock: { stockOnHand: 790, reserved: { total: 0, backorders: 0, deferredSales: 0 } } },
    })
    expect(wrapper.find('[data-testid="reserved-stock"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('790')
  })
})

// bulk-selling verify item 2 (handoff 73 §5): a bulk product with reserved stock never shows grams.
describe('StockReadingLabel and ReadOnlyStock — bulk product', () => {
  const bulkFacts = {
    soldInBulk: true,
    quantityScale: 1000,
    displayUnit: 'kg' as const,
    stockOnHand: 12800,
    stockOnHandDisplay: '12.800',
    availableToSellDisplay: '12.400',
    reservedTotalDisplay: '0.400',
    reserved: { total: 400, backorders: 0, deferredSales: 400 },
  }

  it('reads «12.800 kg · 0.400 kg apartados» and «Disponible 12.400 kg»', () => {
    const wrapper = mount(ReadOnlyStock, { props: { value: 12400, stock: bulkFacts } })
    expect(wrapper.get('[data-testid="stock-reading-main"]').text().replace(/\s+/g, ' ')).toBe('12.800 kg · 0.400 kg apartados')
    expect(wrapper.get('[data-testid="stock-reading-detail"]').text()).toContain('Disponible 12.400 kg')
    expect(wrapper.text()).not.toContain('12,800')
    expect(wrapper.text()).not.toContain('12,400')
  })
})
