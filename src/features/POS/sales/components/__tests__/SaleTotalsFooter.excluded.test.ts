/**
 * T4i (pos-sale-ux-redesign S11, handoff 44 §6.4): removed promotions in the totals, each with
 * «Volver a aplicar»; the order promotion ✕ follows the removal gate.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import type { Sale } from '../../interfaces/sale.types'

const stubs = {
  UButton: {
    props: ['disabled', 'loading', 'label'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot />{{ label }}</button>',
  },
  UTooltip: { props: ['text'], template: '<span><slot /></span>' },
  Tooltip: { props: ['text'], template: '<span><slot /></span>' },
  UIcon: true,
  UKbd: true,
}

function makeSale(extra: Record<string, unknown> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        variantId: null,
        productName: 'Alimento',
        variantName: null,
        quantity: 1,
        unitPriceCents: 10000,
        unitPriceCurrency: 'MXN',
        appliedPromotion: null,
      },
    ],
    createdAt: 'x',
    updatedAt: 'x',
    subtotalCents: 10000,
    discountCents: 0,
    totalCents: 10000,
    appliedOrderPromotion: null,
    ...extra,
  } as unknown as Sale
}

const excluded = [
  {
    promotionId: 'p-1',
    title: 'Regalo de bienvenida',
    scope: 'ORDER',
    excludedBy: { id: 'u-1', name: 'Ana López' },
    reason: 'Cliente no aplica',
    excludedAt: '2026-12-05T16:31:02.118Z',
  },
  { promotionId: 'p-2', title: '3 × 2 en latas', scope: 'LINE', excludedBy: null, reason: null, excludedAt: null },
]

describe('SaleTotalsFooter — removed promotions (§6.4)', () => {
  it('lists every removed promotion even when the sale has no discount left', () => {
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale: makeSale({ excludedPromotions: excluded }) },
      global: { stubs },
    })
    const rows = wrapper.findAll('[data-testid="totals-excluded-promotion"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Quitada: Regalo de bienvenida · por Ana López: "Cliente no aplica"')
    expect(rows[1]!.text()).toContain('Quitada antes: 3 × 2 en latas')
  })

  it('«Volver a aplicar» emits restore-promotion with the id (with delete:SalePromotion)', async () => {
    const wrapper = mount(SaleTotalsFooter, {
      props: {
        sale: makeSale({ excludedPromotions: excluded }),
        promotionRemoval: { canRemoveAutomatic: true },
      },
      global: { stubs },
    })
    const buttons = wrapper.findAll('[data-testid="totals-excluded-restore"]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]!.text()).toContain('Volver a aplicar')
    await buttons[1]!.trigger('click')
    expect(wrapper.emitted('restore-promotion')).toEqual([['p-2']])
  })

  it('without delete:SalePromotion the list stays but «Volver a aplicar» is not offered', () => {
    const wrapper = mount(SaleTotalsFooter, {
      props: {
        sale: makeSale({ excludedPromotions: excluded }),
        promotionRemoval: { canRemoveAutomatic: false },
      },
      global: { stubs },
    })
    expect(wrapper.findAll('[data-testid="totals-excluded-promotion"]')).toHaveLength(2)
    expect(wrapper.find('[data-testid="totals-excluded-restore"]').exists()).toBe(false)
  })

  it('an old draft without excludedPromotions renders no list', () => {
    const wrapper = mount(SaleTotalsFooter, { props: { sale: makeSale() }, global: { stubs } })
    expect(wrapper.find('[data-testid="totals-excluded-promotions"]').exists()).toBe(false)
  })

  it('the order promotion ✕ hides without delete:SalePromotion', () => {
    const order = {
      discountCents: 500,
      appliedOrderPromotion: {
        promotionId: 'w',
        discountType: 'percentage',
        discountValue: 5,
        discountAmountCents: 500,
        discountTitle: 'Regalo',
      },
    }
    const hidden = mount(SaleTotalsFooter, {
      props: { sale: makeSale(order), promotionRemoval: { canRemoveAutomatic: false } },
      global: { stubs },
    })
    expect(hidden.find('[data-testid="order-promo-remove"]').exists()).toBe(false)
    const shown = mount(SaleTotalsFooter, {
      props: { sale: makeSale(order), promotionRemoval: { canRemoveAutomatic: true } },
      global: { stubs },
    })
    expect(shown.find('[data-testid="order-promo-remove"]').exists()).toBe(true)
  })
})

// T4g (L20, handoff 44 §6.2): the order promotion ✕ follows the draft's `method`; the default gate allows nothing automatic.
describe('SaleTotalsFooter — order promotion ✕ by method (T4g)', () => {
  const orderWith = (method?: unknown) => ({
    discountCents: 500,
    appliedOrderPromotion: {
      promotionId: 'w',
      discountType: 'percentage',
      discountValue: 5,
      discountAmountCents: 500,
      discountTitle: 'Regalo',
      ...(method === undefined ? {} : { method }),
    },
  })
  const mountWith = (sale: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    mount(SaleTotalsFooter, { props: { sale: makeSale(sale), ...extra }, global: { stubs } })

  it('MANUAL: ✕ without delete:SalePromotion, emitting the id', async () => {
    const wrapper = mountWith(orderWith('MANUAL'), { promotionRemoval: { canRemoveAutomatic: false } })
    await wrapper.get('[data-testid="order-promo-remove"]').trigger('click')
    expect(wrapper.emitted('remove-order-promo')).toEqual([['w']])
  })

  it('AUTOMATIC: ✕ only with delete:SalePromotion', () => {
    expect(mountWith(orderWith('AUTOMATIC'), { promotionRemoval: { canRemoveAutomatic: false } }).find('[data-testid="order-promo-remove"]').exists()).toBe(false)
    expect(mountWith(orderWith('AUTOMATIC'), { promotionRemoval: { canRemoveAutomatic: true } }).find('[data-testid="order-promo-remove"]').exists()).toBe(true)
  })

  it('method null (deleted promotion): no ✕ even with the permission', () => {
    expect(mountWith(orderWith(null), { promotionRemoval: { canRemoveAutomatic: true } }).find('[data-testid="order-promo-remove"]').exists()).toBe(false)
  })

  it('default gate: no ✕ on an automatic promotion and no «Volver a aplicar»', () => {
    const wrapper = mountWith({ ...orderWith('AUTOMATIC'), excludedPromotions: excluded })
    expect(wrapper.find('[data-testid="order-promo-remove"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="totals-excluded-restore"]').exists()).toBe(false)
  })
})
