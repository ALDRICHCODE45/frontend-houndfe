/**
 * T4h2 + T4i (pos-sale-ux-redesign S8/S11, handoff 44 §4.1 / §6.1):
 * - the promotion ✕ on a line follows the removal gate (delete:SalePromotion, or a manual opt-in);
 * - after a quantity change the stepper falls back to the server quantity when the change did not
 *   land (e.g. it is waiting for a manager's approval).
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleItemRow from '../SaleItemRow.vue'
import type { SaleItem } from '../../interfaces/sale.types'

const stubs = {
  UInputNumber: {
    name: 'UInputNumber',
    props: ['modelValue', 'disabled'],
    template: '<input :value="modelValue" :disabled="disabled" />',
  },
  UIcon: true,
  UButton: {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  },
  UTooltip: { props: ['text'], template: '<div><slot /></div>' },
  Tooltip: { props: ['text'], template: '<div><slot /></div>' },
  PriceOverrideModal: true,
  ItemDiscountModal: true,
  ProductDetailModal: true,
  StatusBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
}

const noop = async () => undefined

const promoLine = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Premios',
  variantName: null,
  quantity: 2,
  unitPriceCents: 7900,
  unitPriceCurrency: 'MXN',
  promotionId: 'promo-1',
  appliedPromotion: { promotionId: 'promo-1', title: 'Premios de temporada', discountCents: 2000 },
} as unknown as SaleItem

function mountRow(props: Record<string, unknown> = {}) {
  return mount(SaleItemRow, {
    props: {
      item: promoLine,
      saleId: 'sale-1',
      onSubmitPriceOverride: noop,
      onApplyDiscount: noop,
      onRemoveDiscount: noop,
      ...props,
    },
    global: { stubs },
  })
}

describe('SaleItemRow — promotion ✕ gate', () => {
  it('without delete:SalePromotion an automatic promotion has no ✕', () => {
    const wrapper = mountRow({ promotionRemoval: { canRemoveAutomatic: false } })
    expect(wrapper.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(false)
    // The badge still explains the discount.
    expect(wrapper.get('[data-testid="sale-item-discount-badge"]').text()).toContain('Premios de temporada')
  })

  it('with the permission the ✕ emits remove-promo with the promotion id', async () => {
    const wrapper = mountRow({ promotionRemoval: { canRemoveAutomatic: true } })
    await wrapper.get('[data-testid="sale-item-remove-promo"]').trigger('click')
    expect(wrapper.emitted('remove-promo')).toEqual([['promo-1']])
  })

  // T4g (L20): the draft's `method` replaces the session opt-in list.
  it('a MANUAL promotion keeps its ✕ without the permission', () => {
    const manual = {
      ...promoLine,
      appliedPromotion: { promotionId: 'promo-1', title: 'Premios de temporada', discountCents: 2000, method: 'MANUAL' },
    } as unknown as SaleItem
    const wrapper = mountRow({ item: manual, promotionRemoval: { canRemoveAutomatic: false } })
    expect(wrapper.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(true)
  })

  it('a legacy draft (no appliedPromotion) follows the same gate', () => {
    const legacy = { ...promoLine, appliedPromotion: undefined } as unknown as SaleItem
    delete (legacy as unknown as Record<string, unknown>).appliedPromotion
    const hidden = mountRow({ item: legacy, promotionRemoval: { canRemoveAutomatic: false } })
    expect(hidden.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(false)
    const shown = mountRow({ item: legacy, promotionRemoval: { canRemoveAutomatic: true } })
    expect(shown.find('[data-testid="sale-item-remove-promo"]').exists()).toBe(true)
  })
})

describe('SaleItemRow — stepper keeps the server quantity', () => {
  it('falls back to the server quantity when the update settles without changing it', async () => {
    const wrapper = mountRow({ isUpdating: false })
    const vm = wrapper.vm as unknown as { localQty: number; handleQtyCommit: () => void }
    vm.localQty = 5
    vm.handleQtyCommit()
    expect(wrapper.emitted('update-qty')).toEqual([['item-1', 5]])

    // The request starts and ends; the server still says 2 (e.g. 422 APPROVAL_REQUIRED).
    await wrapper.setProps({ isUpdating: true })
    await wrapper.setProps({ isUpdating: false })
    expect(vm.localQty).toBe(2)

    // The same 5 can be sent again afterwards.
    vm.localQty = 5
    vm.handleQtyCommit()
    expect(wrapper.emitted('update-qty')).toEqual([
      ['item-1', 5],
      ['item-1', 5],
    ])
  })

  it('shows the new quantity once the server answers with it', async () => {
    const wrapper = mountRow({ isUpdating: false })
    const vm = wrapper.vm as unknown as { localQty: number; handleQtyCommit: () => void }
    vm.localQty = 5
    vm.handleQtyCommit()
    await wrapper.setProps({ isUpdating: true })
    await wrapper.setProps({ isUpdating: false, item: { ...promoLine, quantity: 5 } })
    expect(vm.localQty).toBe(5)
  })
})
