/**
 * ProductPriceMarginTable — price lists with margin and gain over the cost,
 * and the ⋮ menu (Precios por cantidad, Quitar last).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ProductPriceMarginTable, { type ProductPriceRow } from '../ProductPriceMarginTable.vue'

const rows: ProductPriceRow[] = [
  { id: 'a', name: 'Público', priceCents: 20000, removable: false },
  { id: 'b', name: 'Mayoreo', priceCents: 8000, removable: true },
]

function mountTable(props: Record<string, unknown> = {}) {
  return mount(ProductPriceMarginTable, {
    attachTo: document.body,
    props: { rows, costCents: 10000, ...props },
  })
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 50))
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
const labels = () => menuItems().map((item) => (item.textContent ?? '').trim())

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductPriceMarginTable', () => {
  it('shows margin and gain, in danger text when the price is under the cost', () => {
    const wrapper = mountTable()
    const [publico, mayoreo] = wrapper.findAll('tbody tr')
    expect(publico!.text()).toContain('50%')
    expect(publico!.text()).toContain('$100.00')
    expect(publico!.find('.text-success').exists()).toBe(true)
    expect(mayoreo!.text()).toContain('-25%')
    expect(mayoreo!.find('.text-error').exists()).toBe(true)
    wrapper.unmount()
  })

  // D7 (PRODUCTOS-02): the price includes IVA; margin and gain compare the price without IVA.
  it('computes margin and gain without the IVA of the price', () => {
    const wrapper = mountTable({
      rows: [{ id: 'a', name: 'Público', priceCents: 19990, removable: false }],
      taxes: { chargeProductTaxes: true, ivaRate: 'IVA_16', iepsRate: 'NO_APLICA' },
    })
    const row = wrapper.get('tbody tr')
    expect(row.get('[data-area="margin"]').text()).toBe('42%')
    expect(row.get('[data-area="gain"]').text()).toBe('$72.33')
    wrapper.unmount()
  })

  // D3 (PRODUCTOS-12): who cannot see the cost does not see margin or gain either.
  it('hides margin and gain when the cost is not visible', () => {
    const wrapper = mountTable({ showMargin: false })
    expect(wrapper.text()).not.toContain('Margen')
    expect(wrapper.text()).not.toContain('Ganancia')
    expect(wrapper.find('[data-area="margin"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows «—» until the cost is known', () => {
    const wrapper = mountTable({ costCents: 0 })
    const text = wrapper.findAll('tbody tr')[0]!.text()
    expect(text).toContain('—')
    expect(text).not.toContain('--')
    wrapper.unmount()
  })

  it('labels each figure cell so a row can stack as a card on a phone', () => {
    const wrapper = mountTable()
    expect(wrapper.get('table').attributes('data-stack')).toBeDefined()
    const labels = wrapper.findAll('tbody tr')[0]!.findAll('td[data-label]').map((td) => td.attributes('data-label'))
    expect(labels).toEqual(['Precio de venta con impuestos', 'Margen', 'Ganancia'])
    wrapper.unmount()
  })

  it('keeps the default list out of Quitar', async () => {
    const wrapper = mountTable()
    const triggers = wrapper.findAll('button[aria-haspopup="menu"]')
    expect(triggers[0]!.attributes('aria-label')).toBe('Acciones de la lista Público')
    await triggers[0]!.trigger('click')
    await tick()
    expect(labels()).toEqual(['Precios por cantidad'])
    wrapper.unmount()
  })

  it('puts Quitar last and emits it with the row id', async () => {
    const wrapper = mountTable()
    const triggers = wrapper.findAll('button[aria-haspopup="menu"]')
    expect(triggers[1]!.attributes('aria-label')).toBe('Acciones de la lista Mayoreo')
    await triggers[1]!.trigger('click')
    await tick()
    expect(labels()).toEqual(['Precios por cantidad', 'Quitar'])
    menuItems().find((item) => item.textContent?.trim() === 'Quitar')!.click()
    await tick()
    expect(wrapper.emitted('action')).toEqual([['remove', 'b']])
    wrapper.unmount()
  })

  it.each([
    ['99.5', 9950],
    ['70.55', 7055],
    ['70,55', 7055],
    ['1,234.50', 123450],
  ])('emits %j as %i cents when the input loses focus', async (text, cents) => {
    const wrapper = mountTable()
    const input = wrapper.get('input[inputmode="decimal"]')
    await input.setValue(text)
    await input.trigger('blur')
    expect(wrapper.emitted('update-price')).toEqual([['a', cents]])
    wrapper.unmount()
  })

  it.each([
    ['12abc', 'Escribe solo el monto en números, por ejemplo 70.55.'],
    ['1,23,4', 'Escribe el monto con punto para los centavos, por ejemplo 70.55.'],
    ['', 'Escribe el monto.'],
  ])('keeps %j unsaved and shows the error under the field', async (text, message) => {
    const wrapper = mountTable()
    const input = wrapper.get('input[inputmode="decimal"]')
    await input.setValue(text)
    await input.trigger('blur')
    expect(wrapper.emitted('update-price')).toBeUndefined()
    expect(wrapper.findAll('tbody tr')[0]!.text()).toContain(message)
    expect(input.attributes('aria-invalid')).toBe('true')
    wrapper.unmount()
  })
})
