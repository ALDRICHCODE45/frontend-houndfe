import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SaleItemRow from '../SaleItemRow.vue'
import type { SaleItem } from '../../interfaces/sale.types'

/**
 * T4a (pos-sale-ux-redesign S2, board 01 · A «Lista compacta»): each cart line
 * is a compact 48 px row (quantity, name, «2 × $89.00» + small badges, line
 * total). The row expands in place to show the quantity stepper, the pet, the
 * price change (the existing PriceOverrideModal, unchanged), the discount, the
 * product detail and «Quitar». Esc closes it and returns focus to the row.
 */

const stubs = {
  UInputNumber: {
    name: 'UInputNumber',
    props: ['modelValue', 'min', 'disabled', 'size', 'formatOptions'],
    emits: ['update:modelValue', 'blur', 'change'],
    template:
      '<input role="spinbutton" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" @blur="$emit(\'blur\')" />',
  },
  UIcon: { template: '<i />' },
  UButton: {
    inheritAttrs: false,
    props: ['label', 'disabled', 'icon', 'size', 'color', 'variant'],
    emits: ['click'],
    template:
      '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  },
  UTooltip: { props: ['text'], template: '<div><slot /></div>' },
  Tooltip: { props: ['text'], template: '<div><slot /></div>' },
  StatusBadge: { props: ['label', 'tone', 'ariaLabel'], template: '<span>{{ label }}</span>' },
  PriceOverrideModal: {
    name: 'PriceOverrideModal',
    props: [
      'open',
      'saleId',
      'itemId',
      'portalClass',
      'onSubmit',
      'productName',
      'quantity',
      'currentUnitPriceCents',
    ],
    template: '<div data-testid="price-override-modal" />',
  },
  ItemDiscountModal: {
    name: 'ItemDiscountModal',
    props: ['open', 'item'],
    template: '<div data-testid="item-discount-modal" />',
  },
  ProductDetailModal: {
    name: 'ProductDetailModal',
    props: ['open', 'productId', 'variantId'],
    template: '<div data-testid="product-detail-modal" />',
  },
  SaleLinePetPicker: {
    name: 'SaleLinePetPicker',
    props: ['pets', 'petId', 'currentPet', 'disabled', 'portalClass'],
    template: '<div data-testid="sale-line-pet-select" />',
  },
}

const ITEM: SaleItem = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Premios de Entrenamiento Mini Hígado 200 g',
  variantName: null,
  quantity: 2,
  unitPriceCents: 8900,
  unitPriceCurrency: 'MXN',
  subtotalCents: 17800,
}

function mountRow(props: Record<string, unknown> = {}, item: SaleItem = ITEM) {
  return mount(SaleItemRow, {
    attachTo: document.body,
    props: {
      item,
      saleId: 'sale-1',
      onSubmitPriceOverride: vi.fn(async () => undefined),
      onApplyDiscount: vi.fn(async () => undefined),
      onRemoveDiscount: vi.fn(async () => undefined),
      onRemoveItem: vi.fn(async () => undefined),
      ...props,
    },
    global: { stubs },
  })
}

describe('SaleItemRow — compact line (T4a S2)', () => {
  it('shows quantity, name, «unit × qty» and the line total in the collapsed row', () => {
    const wrapper = mountRow()

    const row = wrapper.get('[data-testid="sale-item-card"]')
    expect(row.classes()).toContain('sales-pos-line')
    expect(wrapper.get('[data-testid="sale-item-qty-badge"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="sale-item-name"]').text()).toBe(ITEM.productName)
    expect(wrapper.get('[data-testid="sale-item-unit"]').text()).toContain('2 × $89.00')
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$178.00')
    // No thumbnail any more: the row stays 48 px.
    expect(wrapper.find('[data-testid="sale-item-thumbnail"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('starts collapsed: the row toggle reports it and the detail is hidden', () => {
    const wrapper = mountRow()

    const toggle = wrapper.get('[data-testid="sale-item-toggle"]')
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    const detail = wrapper.get('[data-testid="sale-item-expanded"]')
    expect(toggle.attributes('aria-controls')).toBe(detail.attributes('id'))
    expect(detail.isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('expands in place on click and collapses on a second click', async () => {
    const wrapper = mountRow()
    const toggle = wrapper.get('[data-testid="sale-item-toggle"]')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-testid="sale-item-expanded"]').isVisible()).toBe(true)
    expect(wrapper.emitted('toggle')).toEqual([['item-1', true]])

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.emitted('toggle')?.[1]).toEqual(['item-1', false])
    wrapper.unmount()
  })

  it('follows the parent when it controls which line is open', async () => {
    const wrapper = mountRow({ expanded: true })
    expect(wrapper.get('[data-testid="sale-item-toggle"]').attributes('aria-expanded')).toBe('true')

    await wrapper.setProps({ expanded: false })
    expect(wrapper.get('[data-testid="sale-item-toggle"]').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('shows the stepper, «Cambiar precio», «Descuento», «Ver detalles» and «Quitar» in the open line', async () => {
    const onRemoveItem = vi.fn(async () => undefined)
    const wrapper = mountRow({ expanded: true, onRemoveItem })
    const detail = wrapper.get('[data-testid="sale-item-expanded"]')

    expect(detail.attributes('role')).toBe('group')
    expect(detail.find('input[role="spinbutton"]').exists()).toBe(true)
    expect(detail.get('[data-testid="sale-item-change-price"]').text()).toContain('Cambiar precio')
    expect(detail.get('[data-testid="sale-item-discount"]').text()).toContain('Descuento')
    expect(detail.get('[data-testid="sale-item-details"]').text()).toContain('Ver detalles')

    await detail.get('[data-testid="sale-item-remove"]').trigger('click')
    expect(onRemoveItem).toHaveBeenCalledWith('item-1')
    wrapper.unmount()
  })

  it('opens the existing PriceOverrideModal unchanged from «Cambiar precio»', async () => {
    const onSubmitPriceOverride = vi.fn(async () => undefined)
    const wrapper = mountRow({ expanded: true, onSubmitPriceOverride, portalClass: 'p' })

    expect(wrapper.find('[data-testid="price-override-modal"]').exists()).toBe(false)
    await wrapper.get('[data-testid="sale-item-change-price"]').trigger('click')

    const modal = wrapper.getComponent({ name: 'PriceOverrideModal' })
    expect(modal.props()).toMatchObject({
      open: true,
      saleId: 'sale-1',
      itemId: 'item-1',
      portalClass: 'p',
      onSubmit: onSubmitPriceOverride,
    })
    wrapper.unmount()
  })

  it('gives the price dialog the line context (T4d props: name, quantity, current unit price)', async () => {
    const wrapper = mountRow({ expanded: true })
    await wrapper.get('[data-testid="sale-item-change-price"]').trigger('click')

    expect(wrapper.getComponent({ name: 'PriceOverrideModal' }).props()).toMatchObject({
      productName: ITEM.productName,
      quantity: 2,
      currentUnitPriceCents: 8900,
    })
    wrapper.unmount()
  })

  it('closes with Esc and returns focus to the row', async () => {
    const wrapper = mountRow()
    const toggle = wrapper.get('[data-testid="sale-item-toggle"]')
    await toggle.trigger('click')

    await wrapper.get('[data-testid="sale-item-expanded"]').trigger('keydown', { key: 'Escape' })
    await nextTick()

    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })

  // T4g live check: Enter on the row opens it; Esc with the focus still on the row closes it.
  it('closes with Esc while the focus is still on the row toggle', async () => {
    const wrapper = mountRow()
    const toggle = wrapper.get('[data-testid="sale-item-toggle"]')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')

    await toggle.trigger('keydown', { key: 'Escape' })
    await nextTick()

    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })

  it('names the row for assistive tech with quantity, unit price and total', () => {
    const wrapper = mountRow()
    expect(wrapper.get('[data-testid="sale-item-toggle"]').attributes('aria-label')).toBe(
      'Premios de Entrenamiento Mini Hígado 200 g, 2 × $89.00, total $178.00',
    )
    wrapper.unmount()
  })
})
