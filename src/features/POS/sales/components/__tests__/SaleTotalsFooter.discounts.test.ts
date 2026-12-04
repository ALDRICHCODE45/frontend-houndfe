/** T4c (pos-sale-ux-redesign S6/S12, handoff 43): «Descuentos» opens a breakdown that adds up. */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import type { Sale } from '../../interfaces/sale.types'

const stubs = {
  UButton: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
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
        productName: 'Premios de Entrenamiento Mini Hígado 200 g',
        variantName: null,
        quantity: 2,
        unitPriceCents: 7900,
        unitPriceCurrency: 'MXN',
        appliedPromotion: { promotionId: 'pt', title: 'Premios de temporada', discountCents: 2000 },
      },
      {
        id: 'i2',
        productId: 'p2',
        variantId: null,
        productName: 'Alimento Premium para Perro Adulto 15 kg',
        variantName: null,
        quantity: 1,
        unitPriceCents: 124900,
        unitPriceCurrency: 'MXN',
        appliedPromotion: null,
      },
    ],
    customer: null,
    shippingAddress: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    subtotalCents: 198600,
    discountCents: 11830,
    totalCents: 186770,
    appliedOrderPromotion: {
      promotionId: 'w',
      discountType: 'percentage',
      discountValue: 5,
      discountAmountCents: 9830,
      discountTitle: 'Regalo de bienvenida para clientes registrados',
    },
    unattributedDiscountCents: 0,
    ...extra,
  } as unknown as Sale
}

function mountFooter(sale: Sale) {
  // T4g: the order ✕ needs the real gate (the default allows no automatic removal).
  return mount(SaleTotalsFooter, { props: { sale, promotionRemoval: { canRemoveAutomatic: true } }, global: { stubs } })
}

describe('SaleTotalsFooter — «Descuentos» breakdown (T4c)', () => {
  it('«Descuentos» is a collapsed toggle with a summary and the total', async () => {
    const wrapper = mountFooter(makeSale())
    const toggle = wrapper.get('[data-testid="totals-discount-toggle"]')
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toContain('Descuentos · 2 promociones')
    expect(toggle.text()).toContain('−$118.30')
    const panel = wrapper.get('[data-testid="totals-discount-breakdown"]')
    expect(toggle.attributes('aria-controls')).toBe(panel.attributes('id'))
    expect(panel.attributes('style')).toContain('display: none')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(panel.attributes('style') ?? '').not.toContain('display: none')
  })

  it('one row per line promotion and the order promotion with its value; rows add up to the total', () => {
    const wrapper = mountFooter(makeSale())
    const rows = wrapper.findAll('[data-testid="totals-discount-row"]')
    expect(rows.map((row) => row.get('[data-testid="totals-discount-row-title"]').text())).toEqual([
      'Premios de temporada',
      'Regalo de bienvenida para clientes registrados · 5 %',
    ])
    expect(rows[0]!.text()).toContain('Promoción de producto · Premios de Entrenamiento Mini Hígado 200 g')
    expect(rows[0]!.text()).toContain('−$20.00')
    expect(rows[1]!.text()).toContain('Promoción de la venta')
    expect(rows[1]!.text()).toContain('−$98.30')
    const sum = rows
      .map((row) => Number(row.get('[data-testid="totals-discount-row-amount"]').text().replace(/[^0-9.]/g, '')))
      .reduce((a, b) => a + b, 0)
    expect(sum.toFixed(2)).toBe('118.30')
    // The order promotion keeps its ✕ (veto flow) inside its row.
    expect(rows[1]!.attributes('data-kind')).toBe('order')
    expect(rows[1]!.find('[data-testid="order-promo-remove"]').exists()).toBe(true)
    expect(rows[0]!.find('[data-testid="order-promo-remove"]').exists()).toBe(false)
  })

  it('«Otros descuentos» only when unattributedDiscountCents > 0', () => {
    const none = mountFooter(makeSale())
    expect(none.find('[data-testid="totals-discount-other"]').exists()).toBe(false)

    const other = mountFooter(
      makeSale({ discountCents: 2100, appliedOrderPromotion: null, unattributedDiscountCents: 100 }),
    )
    const row = other.get('[data-testid="totals-discount-other"]')
    expect(row.text()).toContain('Otros descuentos')
    expect(row.text()).toContain('−$1.00')
    expect(row.text()).toContain('No está ligado a una promoción')
    expect(other.get('[data-testid="totals-discount-toggle"]').text()).toContain('Descuentos · Premios de temporada y otros')
  })

  it('an old draft without the fields still explains the amount (no bare number, no crash)', () => {
    const wrapper = mountFooter(
      makeSale({
        items: [],
        discountCents: 1500,
        appliedOrderPromotion: undefined,
        unattributedDiscountCents: undefined,
      }),
    )
    expect(wrapper.get('[data-testid="totals-discount-toggle"]').text()).toContain('−$15.00')
    expect(wrapper.get('[data-testid="totals-discount-other"]').text()).toContain('Otros descuentos')
  })

  it('no discount: no «Descuentos» toggle', () => {
    const wrapper = mountFooter(
      makeSale({ items: [], discountCents: 0, appliedOrderPromotion: null, unattributedDiscountCents: 0 }),
    )
    expect(wrapper.find('[data-testid="totals-discount-toggle"]').exists()).toBe(false)
  })
})
