/**
 * D18 (owner: «Descuento parcial hasta el cupo, con aviso.»; handoff 56 §12.2): a draft response that
 * recomputed promotions carries `promotionNotices`; the cart says how many units the promotion reached.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import { readPromotionNotices } from '../discounts/saleDiscounts'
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
        productName: 'Peine',
        variantName: null,
        quantity: 5,
        unitPriceCents: 6900,
        unitPriceCurrency: 'MXN',
        appliedPromotion: null,
      },
    ],
    createdAt: 'x',
    updatedAt: 'x',
    subtotalCents: 34500,
    discountCents: 4140,
    totalCents: 30360,
    appliedOrderPromotion: null,
    ...extra,
  } as unknown as Sale
}

const PARTIAL = {
  code: 'PROMOTION_CAPACITY_PARTIAL',
  promotionId: 'promo-20',
  title: 'Audit Promo Producto 20 %',
  remainingUnits: 3,
  requestedUnits: 5,
  appliedUnits: 3,
}

describe('readPromotionNotices (D18)', () => {
  it('says how many units a partially applied promotion reached', () => {
    expect(readPromotionNotices({ promotionNotices: [PARTIAL] })).toEqual([
      { id: 'PROMOTION_CAPACITY_PARTIAL-promo-20', promotionId: 'promo-20', message: 'La promoción «Audit Promo Producto 20 %» solo alcanzó para 3 unidades' },
    ])
  })

  it('uses the singular for one unit', () => {
    const [notice] = readPromotionNotices({ promotionNotices: [{ ...PARTIAL, appliedUnits: 1, remainingUnits: 1 }] })
    expect(notice!.message).toBe('La promoción «Audit Promo Producto 20 %» solo alcanzó para 1 unidad')
  })

  it('says a promotion with no units left was not applied', () => {
    const [notice] = readPromotionNotices({
      promotionNotices: [{ code: 'PROMOTION_CAPACITY_INSUFFICIENT', promotionId: 'p', title: '2x1', remainingUnits: 0, requestedUnits: null, appliedUnits: null }],
    })
    expect(notice!.message).toBe('La promoción «2x1» ya no tiene cupo; no se aplicó')
  })

  it('reads nothing from an older draft or a malformed list', () => {
    expect(readPromotionNotices({})).toEqual([])
    expect(readPromotionNotices({ promotionNotices: 'x' })).toEqual([])
    expect(readPromotionNotices({ promotionNotices: [{ code: 'PROMOTION_CAPACITY_PARTIAL' }] })).toEqual([])
  })
})

describe('SaleTotalsFooter — promotion capacity notices (D18)', () => {
  it('shows the partial-capacity notice in the cart', () => {
    const wrapper = mount(SaleTotalsFooter, { props: { sale: makeSale({ promotionNotices: [PARTIAL] }) }, global: { stubs } })
    const notices = wrapper.findAll('[data-testid="totals-promotion-notice"]')
    expect(notices).toHaveLength(1)
    expect(notices[0]!.text()).toBe('La promoción «Audit Promo Producto 20 %» solo alcanzó para 3 unidades')
  })

  it('shows nothing when no promotion was capped', () => {
    const wrapper = mount(SaleTotalsFooter, { props: { sale: makeSale({ promotionNotices: [] }) }, global: { stubs } })
    expect(wrapper.find('[data-testid="totals-promotion-notices"]').exists()).toBe(false)
  })
})
