/**
 * bulk-selling T2 (handoff 73 §9.2): a weight line reads «0.400 kg × $100.00/kg», the amount it was
 * sold by and changes by Peso / Monto; a presentation line shows its name and keeps the stepper; a
 * normal unit line is unchanged.
 */
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleItemRow from '../SaleItemRow.vue'
import type { SaleItem } from '../../interfaces/sale.types'

const stepperStub = {
  name: 'UInputNumber',
  props: ['modelValue', 'disabled'],
  template: '<input data-testid="stepper" :value="modelValue" :disabled="disabled" />',
}

const stubs = {
  UInputNumber: stepperStub,
  InputNumber: stepperStub,
  UIcon: true,
  UButton: {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  },
  UTooltip: { props: ['text'], template: '<div><slot /></div>' },
  PriceOverrideModal: true,
  ItemDiscountModal: true,
  ProductDetailModal: true,
  StatusBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
  BulkQuantityDialog: {
    name: 'BulkQuantityDialog',
    props: ['open', 'mode', 'target', 'initialKg', 'initialAmountCents', 'onSubmit'],
    template: '<div data-testid="bulk-dialog-stub" :data-mode="mode" :data-kg="initialKg" />',
  },
}

const noop = async () => undefined

const base = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Croqueta granel',
  variantName: null,
  unitPriceCurrency: 'MXN',
}

const weightLine = {
  ...base,
  quantity: 400,
  unitPriceCents: 10000,
  subtotalCents: 4000,
  quantityScale: 1000,
  displayUnit: 'kg',
  quantityDisplay: '0.400',
  requestedAmountCents: null,
  presentation: null,
} as unknown as SaleItem

function mountRow(item: SaleItem) {
  return mount(SaleItemRow, {
    props: { item, saleId: 'sale-1', onSubmitPriceOverride: noop, onApplyDiscount: noop, onRemoveDiscount: noop },
    global: { stubs },
  })
}

describe('SaleItemRow — weight line (§9.2)', () => {
  it('reads «0.400 kg × $100.00 / kg» (audit B8) and its server total, never price × grams', () => {
    const wrapper = mountRow(weightLine)
    expect(wrapper.get('[data-testid="sale-item-qty-badge"]').text()).toBe('0.400 kg')
    expect(wrapper.get('[data-testid="sale-item-unit"]').text()).toContain('0.400 kg × $100.00 / kg')
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$40.00')
    expect(wrapper.find('[data-testid="sale-item-line-gross-strike"]').exists()).toBe(false)
  })

  it('a line sold by amount says what was asked', () => {
    const wrapper = mountRow({ ...weightLine, quantity: 285, quantityDisplay: '0.285', requestedAmountCents: 2000, subtotalCents: 1995 } as unknown as SaleItem)
    expect(wrapper.get('[data-testid="sale-item-requested-amount"]').text()).toBe('Pidió $20.00')
  })

  it('changes by Peso / Monto: no stepper, the dialog in edit mode emits the quantityKg body', async () => {
    const wrapper = mountRow(weightLine)
    expect(wrapper.find('[data-testid="stepper"]').exists()).toBe(false)
    await wrapper.get('[data-testid="sale-item-bulk-change"]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'BulkQuantityDialog' })
    expect(dialog.props('mode')).toBe('edit')
    expect(dialog.props('initialKg')).toBe('0.400')
    await (dialog.props('onSubmit') as (c: unknown) => Promise<void>)({ mode: 'weight', quantityKg: '1.25' })
    expect(wrapper.emitted('update-qty')).toEqual([['item-1', { quantityKg: '1.25' }]])
  })

  it('by amount emits the amountCents body', async () => {
    const wrapper = mountRow(weightLine)
    await wrapper.get('[data-testid="sale-item-bulk-change"]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'BulkQuantityDialog' })
    await (dialog.props('onSubmit') as (c: unknown) => Promise<void>)({ mode: 'amount', amountCents: 5000 })
    expect(wrapper.emitted('update-qty')).toEqual([['item-1', { amountCents: 5000 }]])
  })
})

describe('SaleItemRow — presentation line (§9.2, §9.3)', () => {
  it('shows the presentation name, «2 × $40.00» and keeps the package stepper', () => {
    const wrapper = mountRow({
      ...base,
      quantity: 2,
      unitPriceCents: 4000,
      subtotalCents: 8000,
      quantityScale: 1,
      displayUnit: null,
      quantityDisplay: '2',
      presentation: { id: 'pr1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' },
    } as unknown as SaleItem)
    expect(wrapper.get('[data-testid="sale-item-presentation"]').text()).toBe('Bolsa 400 g')
    expect(wrapper.get('[data-testid="sale-item-unit"]').text()).toContain('2 × $40.00')
    expect(wrapper.find('[data-testid="stepper"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sale-item-bulk-change"]').exists()).toBe(false)
  })
})

describe('SaleItemRow — a normal unit line is unchanged', () => {
  it('reads «3 × $10.00», keeps the stepper and emits a plain number', async () => {
    const wrapper = mountRow({ ...base, productName: 'Collar', quantity: 3, unitPriceCents: 1000 } as unknown as SaleItem)
    expect(wrapper.get('[data-testid="sale-item-qty-badge"]').text()).toBe('3')
    expect(wrapper.get('[data-testid="sale-item-unit"]').text()).toContain('3 × $10.00')
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$30.00')
    const stepper = wrapper.getComponent({ name: 'UInputNumber' })
    stepper.vm.$emit('update:modelValue', 4)
    stepper.vm.$emit('change')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update-qty')).toEqual([['item-1', 4]])
  })
})

// bulk-selling verify L3: the weight-line dialog waits for the request; a refusal stays inline.
describe('SaleItemRow — weight-line change waits for the server', () => {
  it('hands the body to onUpdateQuantity and passes its refusal back to the dialog', async () => {
    const onUpdateQuantity = vi.fn().mockRejectedValue(new Error('El monto no alcanza ni 1 g al precio de $80.00/kg.'))
    const wrapper = mount(SaleItemRow, {
      props: { item: weightLine, saleId: 'sale-1', onSubmitPriceOverride: noop, onApplyDiscount: noop, onRemoveDiscount: noop, onUpdateQuantity },
      global: { stubs },
    })
    await wrapper.get('[data-testid="sale-item-bulk-change"]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'BulkQuantityDialog' })
    await expect(
      (dialog.props('onSubmit') as (c: unknown) => Promise<void>)({ mode: 'amount', amountCents: 1 }),
    ).rejects.toThrow('El monto no alcanza')
    expect(onUpdateQuantity).toHaveBeenCalledWith('item-1', { amountCents: 1 })
    expect(wrapper.emitted('update-qty')).toBeUndefined()
  })
})

// Live bulk audit A1 + B1: the weight chip reads on one line; accessible names carry the pack and amount.
describe('SaleItemRow — audit A1 / B1', () => {
  it('a weight line marks itself so the quantity chip sizes to «0.400 kg» on one line', () => {
    const wrapper = mountRow(weightLine)
    expect(wrapper.get('[data-testid="sale-item-card"]').classes()).toContain('sales-pos-line-bulk')
    expect(mountRow({ ...base, quantity: 3, unitPriceCents: 1000 } as unknown as SaleItem).get('[data-testid="sale-item-card"]').classes()).not.toContain('sales-pos-line-bulk')
  })

  it('the accessible name says the pack and what was asked by amount', () => {
    const pack = mountRow({
      ...base, quantity: 2, unitPriceCents: 4000, subtotalCents: 8000, quantityScale: 1, displayUnit: null, quantityDisplay: '2',
      presentation: { id: 'pr1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' },
    } as unknown as SaleItem)
    expect(pack.get('[data-testid="sale-item-toggle"]').attributes('aria-label')).toContain('Bolsa 400 g')
    const amount = mountRow({ ...weightLine, requestedAmountCents: 2000 } as unknown as SaleItem)
    expect(amount.get('[data-testid="sale-item-toggle"]').attributes('aria-label')).toContain('Pidió $20.00')
  })
})
