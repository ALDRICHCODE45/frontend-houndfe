/** T4c (pos-sale-ux-redesign S6/S12, handoff 43): the line says which discount it has and why. */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleItemRow from '../SaleItemRow.vue'
import type { SaleItem } from '../../interfaces/sale.types'

const stubs = {
  UInputNumber: { template: '<input />' },
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
  UButton: {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  },
  UTooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
  Tooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
  PriceOverrideModal: true,
  ItemDiscountModal: true,
  ProductDetailModal: true,
  StatusBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
}

const base: SaleItem = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Premios de Entrenamiento Mini Hígado 200 g',
  variantName: null,
  quantity: 2,
  unitPriceCents: 7900,
  unitPriceCurrency: 'MXN',
}

/** Handoff 43 fields ride on the draft item; the shared type does not declare them yet. */
function line(extra: Record<string, unknown>): SaleItem {
  return { ...base, ...extra } as SaleItem
}

const noop = async () => undefined

function mountRow(item: SaleItem, extra: Record<string, unknown> = {}) {
  return mount(SaleItemRow, {
    props: {
      item,
      saleId: 'sale-1',
      isDraft: true,
      onSubmitPriceOverride: noop,
      onApplyDiscount: noop,
      onRemoveDiscount: noop,
      ...extra,
    },
    global: { stubs },
  })
}

describe('SaleItemRow — discount badge (T4c)', () => {
  it('shows the promotion title and the line discount, with the original line total struck', () => {
    const wrapper = mountRow(
      line({
        promotionId: 'p1',
        discountTitle: 'Premios de temporada',
        prePriceCentsBeforeDiscount: 8900,
        subtotalCents: 15800,
        appliedPromotion: { promotionId: 'p1', title: 'Premios de temporada', discountCents: 2000 },
      }),
      { promotionRemoval: { canRemoveAutomatic: true } },
    )
    const badge = wrapper.get('[data-testid="sale-item-discount-badge"]')
    expect(badge.attributes('data-kind')).toBe('promotion')
    expect(badge.text()).toContain('Premios de temporada')
    expect(badge.text()).toContain('−$20.00')
    expect(wrapper.get('[data-testid="sale-item-line-gross-strike"]').text()).toBe('$178.00')
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$158.00')
    // The legacy chips are replaced, so the title is not repeated.
    expect(wrapper.find('[data-testid="sale-item-promo-badge"]').exists()).toBe(false)
    expect(wrapper.text().match(/Premios de temporada/g)).toHaveLength(1)
    // The automatic promotion keeps its ✕ (veto flow).
    expect(wrapper.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(true)
  })

  it('a cashier discount reads as a manual discount, not as a promotion', () => {
    const wrapper = mountRow(
      line({
        quantity: 1,
        unitPriceCents: 4600,
        discountType: 'amount',
        discountAmountCents: 300,
        discountTitle: 'Cortesía',
        prePriceCentsBeforeDiscount: 4900,
        subtotalCents: 4600,
        appliedPromotion: { promotionId: null, title: 'Cortesía', discountCents: 300 },
      }),
    )
    const badge = wrapper.get('[data-testid="sale-item-discount-badge"]')
    expect(badge.attributes('data-kind')).toBe('manual')
    expect(badge.text()).toContain('Manual')
    expect(badge.text()).toContain('Cortesía')
    expect(badge.text()).toContain('−$3.00')
    expect(badge.attributes('title')).toBe('Descuento manual «Cortesía»: −$3.00')
    expect(wrapper.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('DESCUENTO')
  })

  it('a 3 × 2 line reads as the reward of its promotion', () => {
    const wrapper = mountRow(
      line({
        productName: 'Lata alimento húmedo para gato 156 g',
        quantity: 3,
        unitPriceCents: 4600,
        prePriceCentsBeforeDiscount: 4600,
        discountAmountCents: 4600,
        subtotalCents: 9200,
        rewardKind: 'buy_x_get_y',
        rewardDiscountPercent: 100,
        promotionId: 'p3',
        appliedPromotion: { promotionId: 'p3', title: '3 × 2 en latas', discountCents: 4600 },
      }),
    )
    const badge = wrapper.get('[data-testid="sale-item-discount-badge"]')
    expect(badge.attributes('data-kind')).toBe('reward')
    expect(badge.text()).toContain('3 × 2 en latas')
    expect(badge.text()).toContain('−$46.00')
    expect(badge.attributes('title')).toBe('Recompensa de «3 × 2 en latas»: −$46.00')
    expect(wrapper.get('[data-testid="sale-item-line-gross-strike"]').text()).toBe('$138.00')
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$92.00')
  })

  it('a line priced by the fallback list says so', () => {
    const wrapper = mountRow(
      line({
        priceFallback: { requestedPriceListId: 'l1', requestedPriceListName: 'Mayoreo', usedPriceListName: 'PUBLICO' },
      }),
    )
    expect(wrapper.get('[data-testid="sale-item-price-fallback"]').text()).toBe('Sin precio en Mayoreo: se usa PUBLICO')
  })

  it('appliedPromotion null: no discount badge at all; no fallback note without the field', () => {
    const wrapper = mountRow(line({ appliedPromotion: null, priceFallback: null }))
    expect(wrapper.find('[data-testid="sale-item-discount-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-badge-group"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-price-fallback"]').exists()).toBe(false)
  })

  it('an old draft without the fields renders as before (no crash, no empty badge)', () => {
    const wrapper = mountRow(base)
    expect(wrapper.find('[data-testid="sale-item-discount-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-badge-group"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-price-fallback"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="sale-item-line-net"]').text()).toBe('$158.00')
  })
})

// T4g (L20, handoff 44 §6.2): the draft's `method` decides the line ✕; the default gate allows nothing automatic.
describe('SaleItemRow — promotion ✕ by method (T4g)', () => {
  const promoLine = (method?: unknown) =>
    line({
      promotionId: 'p1',
      prePriceCentsBeforeDiscount: 8900,
      subtotalCents: 15800,
      appliedPromotion: {
        promotionId: 'p1',
        title: 'Premios de temporada',
        discountCents: 2000,
        ...(method === undefined ? {} : { method }),
      },
    })
  const removeButton = (wrapper: ReturnType<typeof mountRow>) => wrapper.find('[data-testid="sale-item-remove-promo"]')

  it('MANUAL: ✕ always, even without delete:SalePromotion', async () => {
    const wrapper = mountRow(promoLine('MANUAL'))
    expect(removeButton(wrapper).exists()).toBe(true)
    await removeButton(wrapper).trigger('click')
    expect(wrapper.emitted('remove-promo')).toEqual([['p1']])
  })

  it('AUTOMATIC: ✕ only with delete:SalePromotion', () => {
    expect(removeButton(mountRow(promoLine('AUTOMATIC'))).exists()).toBe(false)
    expect(removeButton(mountRow(promoLine('AUTOMATIC'), { promotionRemoval: { canRemoveAutomatic: false } })).exists()).toBe(false)
    expect(removeButton(mountRow(promoLine('AUTOMATIC'), { promotionRemoval: { canRemoveAutomatic: true } })).exists()).toBe(true)
  })

  it('without `method` (old draft) the default gate hides the ✕; the real gate shows it', () => {
    expect(removeButton(mountRow(promoLine())).exists()).toBe(false)
    expect(removeButton(mountRow(promoLine(), { promotionRemoval: { canRemoveAutomatic: true } })).exists()).toBe(true)
  })

  it('a legacy line (no appliedPromotion) is not removable by default', () => {
    const legacy = line({ promotionId: 'p1', discountTitle: 'Vieja', prePriceCentsBeforeDiscount: 8900, discountType: 'percentage' })
    expect(removeButton(mountRow(legacy)).exists()).toBe(false)
    expect(removeButton(mountRow(legacy, { promotionRemoval: { canRemoveAutomatic: true } })).exists()).toBe(true)
  })
})
