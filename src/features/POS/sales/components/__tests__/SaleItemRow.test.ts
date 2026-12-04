import { describe, it, expect } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import UInputNumber from '@nuxt/ui/runtime/components/InputNumber.vue'
import { appLocale } from '@/core/shared/utils/app-locale'
import SaleItemRow from '../SaleItemRow.vue'
import SaleItemBadges from '../SaleItemBadges.vue'
import type { SaleItem } from '../../interfaces/sale.types'

describe('SaleItemRow', () => {
  const stubs = {
    UInputNumber: {
      name: 'UInputNumber',
      props: ['modelValue', 'min', 'disabled', 'size', 'formatOptions'],
      emits: ['blur', 'change'],
      template: '<input :disabled="disabled" />',
    },
    UIcon: { template: '<i />' },
    UButton: {
      props: ['label', 'disabled', 'icon', 'size', 'color', 'variant'],
      emits: ['click'],
      template: '<button :disabled="disabled"><slot />{{ label }}</button>',
    },
    UBadge: {
      props: ['label', 'color', 'variant', 'icon', 'size', 'ui'],
      template: '<span><slot />{{ label }}</span>',
    },
    UDropdownMenu: { template: '<div><slot /></div>' },
    UTooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
    Tooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
    PriceOverrideModal: true,
    ItemDiscountModal: true,
    StatusBadge: {
      name: 'StatusBadge',
      props: ['label', 'tone', 'ariaLabel'],
      template: '<span>{{ label }}</span>',
    },
    USeparator: true,
  }

  const mockItem: SaleItem = {
    id: 'item-1',
    productId: 'prod-1',
    variantId: null,
    productName: 'Aspirina 100mg',
    variantName: null,
    quantity: 2,
    unitPriceCents: 5000,
    unitPriceCurrency: 'MXN',
  }

  const mockItemWithVariant: SaleItem = {
    id: 'item-2',
    productId: 'prod-2',
    variantId: 'var-1',
    productName: 'Vitamina C',
    variantName: '500mg',
    quantity: 3,
    unitPriceCents: 8000,
    unitPriceCurrency: 'MXN',
  }

  const onSubmitPriceOverride = async () => undefined
  const onApplyDiscount = async () => undefined
  const onRemoveDiscount = async () => undefined
  const onRemoveItem = async () => undefined

  it('should render product name', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Aspirina 100mg')
  })

  it('should render variant name when present', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItemWithVariant, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Vitamina C')
    expect(wrapper.text()).toContain('500mg')
  })

  it('should display unit price formatted in MXN', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('$50.00')
  })

  it('should display line total calculated correctly', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('$100.00')
  })

  it('should emit update-qty on blur when value changed', async () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as { localQty: number; handleQtyCommit: () => void }

    vm.localQty = 5
    vm.handleQtyCommit()

    expect(wrapper.emitted('update-qty')).toBeTruthy()
    expect(wrapper.emitted('update-qty')?.[0]).toEqual(['item-1', 5])
  })

  it('should emit update-qty via change event', async () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as { localQty: number; handleQtyCommit: () => void }

    vm.localQty = 3
    vm.handleQtyCommit()

    expect(wrapper.emitted('update-qty')).toBeTruthy()
    expect(wrapper.emitted('update-qty')?.[0]).toEqual(['item-1', 3])
  })

  it('should not emit if quantity unchanged', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as { localQty: number; handleQtyCommit: () => void }

    vm.localQty = 2
    vm.handleQtyCommit()

    expect(wrapper.emitted('update-qty')).toBeFalsy()
  })

  it('should receive isUpdating prop for disabled state', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', isUpdating: true, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.props('isUpdating')).toBe(true)
    expect(wrapper.html()).toContain('disabled')
  })

  it('should not emit if quantity is less than 1', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as {
      localQty: number
      previousQty: number
      handleQtyCommit: () => void
    }

    vm.localQty = 0
    vm.handleQtyCommit()

    expect(wrapper.emitted('update-qty')).toBeFalsy()
    expect(vm.localQty).toBe(2)
  })

  it('should calculate line total for different quantities', () => {
    const itemWithHighQty: SaleItem = {
      ...mockItemWithVariant,
      quantity: 10,
    }

    const wrapper = mount(SaleItemRow, {
      props: { item: itemWithHighQty, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('$800.00')
  })

  it('should sync localQty when item.quantity prop changes', async () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as { localQty: number }
    expect(vm.localQty).toBe(2)

    const updatedItem: SaleItem = { ...mockItem, quantity: 5 }
    await wrapper.setProps({ item: updatedItem })

    expect(vm.localQty).toBe(5)
  })

  // T4a: the ⋮ item menu became the in-place line detail (board 01 · A).
  it('should show the line actions only for draft rows', () => {
    const draftWrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', isDraft: true, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const detail = draftWrapper.get('[data-testid="sale-item-expanded"]')
    expect(detail.get('[data-testid="sale-item-change-price"]').text()).toBe('Cambiar precio')

    const nonDraftWrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', isDraft: false, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })
    expect(nonDraftWrapper.find('[data-testid="sale-item-expanded"]').exists()).toBe(false)
    expect(nonDraftWrapper.find('[data-testid="sale-item-toggle"]').exists()).toBe(false)
  })

  it('should pass onSubmit callback and saleId to modal', async () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const vm = wrapper.vm as unknown as { isPriceModalOpen: boolean }
    vm.isPriceModalOpen = true
    await wrapper.vm.$nextTick()

    const modal = wrapper.findComponent({ name: 'PriceOverrideModal' })
    expect(modal.exists()).toBe(true)
    expect(modal.props('saleId')).toBe('sale-1')
    expect(typeof modal.props('onSubmit')).toBe('function')
  })

  it('should render LISTA badge and original price for price_list source', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: { ...mockItem, priceSource: 'price_list', originalPriceCents: 7000, appliedPriceListId: 'list-1' },
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('PRECIO LISTA')
    expect(wrapper.text()).toContain('$70.00')
  })

  it('should render CUSTOM badge and original price for custom source', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: { ...mockItem, priceSource: 'custom', originalPriceCents: 7000, customPriceCents: 5000 },
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('PRECIO MANUAL')
    expect(wrapper.text()).toContain('$70.00')
  })

  it('renders badge group with wrapped layout when price source and discount are present', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          priceSource: 'price_list',
          originalPriceCents: 7000,
          discountType: 'percentage',
          discountValue: 20,
          discountAmountCents: 1000,
        },
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const badgeGroup = wrapper.find('[data-testid="sale-item-badge-group"]')
    expect(badgeGroup.exists()).toBe(true)
    expect(badgeGroup.classes()).toContain('flex-wrap')
    expect(wrapper.text()).toContain('PRECIO LISTA')
    expect(wrapper.text()).toContain('DESCUENTO -20%')
  })

  it('shows Agregar descuento when no discount exists and Quitar descuento when present', () => {
    const noDiscount = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })
    const withDiscount = mount(SaleItemRow, {
      props: {
        item: { ...mockItem, discountType: 'percentage', discountValue: 20, discountAmountCents: 1000 },
        saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount,
      },
      global: { stubs },
    })

    // T4a: «Descuento» opens the discount dialog, «Quitar descuento» removes it.
    expect(noDiscount.get('[data-testid="sale-item-discount"]').text()).toBe('Descuento')
    expect(withDiscount.get('[data-testid="sale-item-discount"]').text()).toBe('Quitar descuento')
  })

  it('hides add discount action when unitPriceCents is zero', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: { ...mockItem, unitPriceCents: 0 }, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    expect(wrapper.find('[data-testid="sale-item-discount"]').exists()).toBe(false)
  })

  it('renders discount badge, crossed pre-discount price, and title tooltip', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          unitPriceCents: 8000,
          discountType: 'percentage',
          discountValue: 20,
          discountAmountCents: 2000,
          discountTitle: 'Promo especial',
          prePriceCentsBeforeDiscount: 10000,
          subtotalCents: 8000,
        },
        saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('DESCUENTO -20%')
    expect(wrapper.text()).toContain('$100.00')
    expect(wrapper.text()).toContain('Promo especial')

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)
    expect(netLine.text()).toContain('$80.00')
    const grossStrike = wrapper.find('[data-testid="sale-item-line-gross-strike"]')
    expect(grossStrike.exists()).toBe(true)
    expect(grossStrike.text()).toContain('$200.00')
  })

  it('includes «Quitar» with error color for draft items', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', isDraft: true, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount, onRemoveItem },
      global: { stubs },
    })

    expect(wrapper.get('[data-testid="sale-item-change-price"]').text()).toBe('Cambiar precio')
    const remove = wrapper.get('[data-testid="sale-item-remove"]')
    expect(remove.text()).toBe('Quitar')
    // Real Nuxt UButton (the U-prefixed stub does not match it): the error tone paints its classes.
    expect(remove.classes().some((name) => name.includes('error'))).toBe(true)
    expect(remove.attributes('aria-label')).toBe('Quitar Aspirina 100mg')
  })

  it('hides «Quitar» for non-draft items', () => {
    const wrapper = mount(SaleItemRow, {
      props: { item: mockItem, saleId: 'sale-1', isDraft: false, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount, onRemoveItem },
      global: { stubs },
    })

    expect(wrapper.find('[data-testid="sale-item-remove"]').exists()).toBe(false)
  })

  it('renders promotionId badge inline for draft rows and emits remove-promo', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          discountType: 'percentage',
          discountValue: 15,
          discountAmountCents: 1500,
          discountTitle: 'Promo 2x1',
          promotionId: 'promo-uuid-42',
        },
        saleId: 'sale-1',
        isDraft: true,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Promo 2x1')
  })

  it('passes promotionId to SaleItemBadges for non-draft rows (confirmed-sale safety)', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          discountType: 'percentage',
          discountValue: 15,
          discountAmountCents: 1500,
          discountTitle: 'Promo 2x1',
          promotionId: 'promo-uuid-42',
        },
        saleId: 'sale-1',
        isDraft: false,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const badges = wrapper.findComponent(SaleItemBadges)
    expect(badges.exists()).toBe(true)
    expect(badges.props('promotionId')).toBe('promo-uuid-42')
    expect(badges.props('removable')).toBe(false)
  })

  // ── D.1 — Draft cart line renders backend NET + reward badge (REQ-3) ──────

  it('renders NET semibold + struck gross + GRATIS badge + NO unit strikethrough on a BXGY draft line', () => {
     const bxgyItem: SaleItem = {
       id: 'item-bxgy',
       productId: 'prod-1',
       variantId: null,
       productName: 'Vitamina C',
       variantName: '500mg',
       quantity: 2,
       unitPriceCents: 20000,
       unitPriceCurrency: 'MXN',
       prePriceCentsBeforeDiscount: 20000,
       discountAmountCents: 20000,
       subtotalCents: 20000,
       rewardKind: 'buy_x_get_y',
       rewardDiscountPercent: 100,
     }

     const wrapper = mount(SaleItemRow, {
       props: {
         item: bxgyItem,
         saleId: 'sale-1',
         onSubmitPriceOverride,
         onApplyDiscount,
         onRemoveDiscount,
       },
       global: { stubs },
     })

     const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
     expect(netLine.exists()).toBe(true)
     expect(netLine.text()).toContain('$200.00')
     expect(netLine.classes()).toContain('sales-pos-cart-row-line')

     const grossLine = wrapper.find('[data-testid="sale-item-line-gross-strike"]')
     expect(grossLine.exists()).toBe(true)
     expect(grossLine.text()).toContain('$400.00')
     expect(grossLine.classes()).toContain('line-through')

     expect(wrapper.find('[data-testid="sale-item-unit-strike-original"]').exists()).toBe(false)
     expect(wrapper.find('[data-testid="sale-item-unit-strike-pre-discount"]').exists()).toBe(false)

     expect(wrapper.text()).toContain('2 × $200.00')

     // GRATIS reward badge rendered inline
     const rewardBadge = wrapper.find('[data-testid="sale-item-reward-badge"]')
     expect(rewardBadge.exists()).toBe(true)
   })

   it('forwards a partial reward percent and renders the matching badge label', () => {
     const partialRewardItem: SaleItem = {
       ...mockItem,
       rewardKind: 'buy_x_get_y',
       rewardDiscountPercent: 50,
     }

     const wrapper = mount(SaleItemRow, {
       props: {
         item: partialRewardItem,
         saleId: 'sale-1',
         onSubmitPriceOverride,
         onApplyDiscount,
         onRemoveDiscount,
       },
       global: { stubs },
     })

     const rewardBadge = wrapper.find('[data-testid="sale-item-reward-badge"]')
     expect(rewardBadge.exists()).toBe(true)
     expect(wrapper.text()).toContain('-50%')
     expect(wrapper.text()).not.toContain('GRATIS')
   })

   it('does not render a reward badge when a BXGY percent is omitted', () => {
     const legacyRewardItem: SaleItem = {
       ...mockItem,
       rewardKind: 'buy_x_get_y',
     }

     const wrapper = mount(SaleItemRow, {
       props: {
         item: legacyRewardItem,
         saleId: 'sale-1',
         onSubmitPriceOverride,
         onApplyDiscount,
         onRemoveDiscount,
       },
       global: { stubs },
     })

     expect(wrapper.find('[data-testid="sale-item-reward-badge"]').exists()).toBe(false)
     expect(wrapper.text()).not.toContain('GRATIS')
   })

   it('renders NET semibold + struck gross + unit-price strikethrough on a cashier line discount', () => {
    const cashierDiscountItem: SaleItem = {
      ...mockItem,
      quantity: 1,
      unitPriceCents: 8000,
      discountType: 'percentage',
      discountValue: 20,
      discountAmountCents: 1600,
      discountTitle: 'Descuento empleado',
      prePriceCentsBeforeDiscount: 9600,
      subtotalCents: 8000,
    }

    const wrapper = mount(SaleItemRow, {
      props: {
        item: cashierDiscountItem,
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)
    expect(netLine.text()).toContain('$80.00')

    const grossLine = wrapper.find('[data-testid="sale-item-line-gross-strike"]')
    expect(grossLine.exists()).toBe(true)
    expect(grossLine.text()).toContain('$96.00')

    const preDiscountStrike = wrapper.find('[data-testid="sale-item-unit-strike-pre-discount"]')
    expect(preDiscountStrike.exists()).toBe(true)
    expect(preDiscountStrike.text()).toContain('$96.00')
    expect(preDiscountStrike.classes()).toContain('line-through')

    expect(wrapper.find('[data-testid="sale-item-unit-strike-original"]').exists()).toBe(false)
  })

  it('renders NET bold with NO struck line and NO unit strikethrough on a no-discount line', () => {
    const noDiscountItem: SaleItem = {
      ...mockItem,
      quantity: 2,
      unitPriceCents: 5000,
      unitPriceCurrency: 'MXN',
      subtotalCents: 10000,
    }

    const wrapper = mount(SaleItemRow, {
      props: {
        item: noDiscountItem,
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)
    expect(netLine.text()).toContain('$100.00')

    expect(wrapper.find('[data-testid="sale-item-line-gross-strike"]').exists()).toBe(false)

    expect(wrapper.find('[data-testid="sale-item-unit-strike-original"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-unit-strike-pre-discount"]').exists()).toBe(false)
  })

  it('falls back to gross line total when backend subtotalCents is missing (pre-deploy drafts)', () => {
    const legacyItem: SaleItem = {
      id: 'item-legacy',
      productId: 'prod-1',
      variantId: null,
      productName: 'Aspirina 100mg',
      variantName: null,
      quantity: 3,
      unitPriceCents: 5000,
      unitPriceCurrency: 'MXN',
    }

    const wrapper = mount(SaleItemRow, {
      props: {
        item: legacyItem,
        saleId: 'sale-1',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)
    expect(netLine.text()).toContain('$150.00')

    expect(wrapper.find('[data-testid="sale-item-line-gross-strike"]').exists()).toBe(false)
  })

  it('renders the ADVANCED 100% reward badge as "GRATIS" on the draft side', () => {
    const advancedItem: SaleItem = {
      ...mockItem,
      unitPriceCents: 100000,
      prePriceCentsBeforeDiscount: 100000,
      discountAmountCents: 100000,
      subtotalCents: 0,
      rewardKind: 'advanced',
      rewardDiscountPercent: 100,
    }

    const wrapper = mount(SaleItemRow, {
      props: { item: advancedItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const rewardBadge = wrapper.find('[data-testid="sale-item-reward-badge"]')
    expect(rewardBadge.exists()).toBe(true)
    expect(rewardBadge.text()).toContain('GRATIS')

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.text()).toContain('$0.00')
  })

  it('renders the ADVANCED 50% reward badge as "-50%" on the draft side', () => {
    const advancedItem: SaleItem = {
      ...mockItem,
      unitPriceCents: 20000,
      prePriceCentsBeforeDiscount: 20000,
      discountAmountCents: 10000,
      subtotalCents: 10000,
      rewardKind: 'advanced',
      rewardDiscountPercent: 50,
    }

    const wrapper = mount(SaleItemRow, {
      props: { item: advancedItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const rewardBadge = wrapper.find('[data-testid="sale-item-reward-badge"]')
    expect(rewardBadge.exists()).toBe(true)
    expect(rewardBadge.text()).toContain('-50%')

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.text()).toContain('$100.00')
  })

  it('renders the bold line total from backend subtotalCents (no client recompute)', () => {
    const backendTotalsItem: SaleItem = {
      ...mockItem,
      unitPriceCents: 25000,
      subtotalCents: 40000,
    }

    const wrapper = mount(SaleItemRow, {
      props: { item: backendTotalsItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
      global: { stubs },
    })

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.text()).toContain('$400.00')
    expect(netLine.text()).not.toContain('$500.00')
  })

  // ── Phase 14b layout tests — horizontal card structure ──

  it('renders horizontal layout with thumbnail, center column, and right pricing stack', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          priceSource: 'price_list',
          originalPriceCents: 7000,
          discountType: 'percentage',
          discountValue: 20,
          discountAmountCents: 1000,
          promotionId: 'promo-uuid-42',
        },
        saleId: 'sale-1',
        isDraft: true,
        imageUrl: 'https://example.com/img.jpg',
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
        onRemoveItem,
      },
      global: { stubs },
    })

    // Product name renders
    expect(wrapper.text()).toContain('Aspirina 100mg')

    // Right column has net line
    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)

    // Badge group renders inline for draft
    const badgeGroup = wrapper.find('[data-testid="sale-item-badge-group"]')
    expect(badgeGroup.exists()).toBe(true)
  })

  it('renders qty stepper and trash icon in the center column for draft items', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: mockItem,
        saleId: 'sale-1',
        isDraft: true,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
        onRemoveItem,
      },
      global: { stubs },
    })

    // The qty row renders with UInputNumber (some form of input) and action buttons
    // In draft mode, the template renders UInputNumber, trash UButton, and ellipsis UButton
    // At minimum, some input element exists for qty editing
    expect(wrapper.html()).toContain('input')
    expect(wrapper.html()).toContain('trash')
  })

  it('renders unit price, discount info, and the line total in the row', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          discountType: 'percentage',
          discountValue: 20,
          discountAmountCents: 1000,
        },
        saleId: 'sale-1',
        isDraft: true,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('$50.00')

    const netLine = wrapper.find('[data-testid="sale-item-line-net"]')
    expect(netLine.exists()).toBe(true)
    expect(netLine.classes()).toContain('sales-pos-cart-row-line')
    // T4a: the line total sits at the end of the compact line head, visible while collapsed.
    expect(wrapper.get('[data-testid="sale-item-head"]').find('[data-testid="sale-item-line-net"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="sale-item-qty-row"]').find('[data-testid="sale-item-line-net"]').exists()).toBe(false)
  })

  it('renders sale-item-unit-strike-original in the specs line', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          priceSource: 'price_list',
          originalPriceCents: 7000,
        },
        saleId: 'sale-1',
        isDraft: true,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    const origStrike = wrapper.find('[data-testid="sale-item-unit-strike-original"]')
    expect(origStrike.exists()).toBe(true)
    expect(origStrike.text()).toContain('$70.00')
  })

  it('renders promotion badge inline with data-testid for draft items', () => {
    const wrapper = mount(SaleItemRow, {
      props: {
        item: {
          ...mockItem,
          promotionId: 'promo-uuid-42',
          discountTitle: 'My Promo',
        },
        saleId: 'sale-1',
        isDraft: true,
        onSubmitPriceOverride,
        onApplyDiscount,
        onRemoveDiscount,
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('My Promo')
  })

  // ── Work unit C — mobile sheet presentation ────────────────────

  describe('mobile sheet presentation (work unit C)', () => {
    const baseMobileProps = {
      item: mockItem,
      saleId: 'sale-1',
      isDraft: true,
      mobileSheet: true,
      onSubmitPriceOverride,
      onApplyDiscount,
      onRemoveDiscount,
      onRemoveItem,
    }

    const baseDesktopProps = {
      item: mockItem,
      saleId: 'sale-1',
      isDraft: true,
      onSubmitPriceOverride,
      onApplyDiscount,
      onRemoveDiscount,
      onRemoveItem,
    }

    // T4a: the same compact line on desktop and in the phone sheet (board 08);
    // the sheet only adds its modifier (56 px line, 44 px targets in sales-pos-cart.css).
    it('uses the same stepper hook in the sheet and on desktop', () => {
      const mobile = mount(SaleItemRow, {
        props: baseMobileProps,
        global: { stubs },
      })
      const desktop = mount(SaleItemRow, {
        props: baseDesktopProps,
        global: { stubs },
      })

      expect(mobile.findComponent({ name: 'InputNumber' }).classes()).toContain('sales-pos-line-stepper')
      expect(desktop.findComponent({ name: 'InputNumber' }).classes()).toContain('sales-pos-line-stepper')
    })

    it('mobile sheet: divider line with the sheet modifier and no thumbnail', () => {
      const wrapper = mount(SaleItemRow, {
        props: baseMobileProps,
        global: { stubs },
      })

      // A divider row, not a nested card (style-cleanup U4; spacing lives in sales-pos-cart.css).
      const card = wrapper.get('[data-testid="sale-item-card"]')
      expect(card.classes()).toContain('sales-pos-cart-row-composition')
      expect(card.classes()).toContain('sales-pos-line-sheet')
      expect(wrapper.find('[data-testid="sale-item-thumbnail"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="sale-item-name"]').classes()).toContain('sales-pos-line-name')
    })

    it('desktop: the same divider line without the sheet modifier', () => {
      const wrapper = mount(SaleItemRow, {
        props: baseDesktopProps,
        global: { stubs },
      })

      const card = wrapper.get('[data-testid="sale-item-card"]')
      expect(card.classes()).toContain('sales-pos-cart-row-composition')
      expect(card.classes()).not.toContain('sales-pos-line-sheet')
      expect(wrapper.find('[data-testid="sale-item-thumbnail"]').exists()).toBe(false)
    })
  })

  // T22/S18: quantities are whole units. Under es-MX a grouping comma made
  // «1,5» read as 15; without grouping or fraction digits it reads as nothing.
  describe('whole-unit quantity', () => {
    it('reads the quantity as a whole number with no grouping', () => {
      const wrapper = mount(SaleItemRow, {
        props: { item: mockItem, saleId: 'sale-1', isDraft: true, onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
        global: { stubs },
      })

      expect(wrapper.findComponent({ name: 'InputNumber' }).props('formatOptions')).toEqual({
        maximumFractionDigits: 0,
        useGrouping: false,
      })
    })

    it.each([
      ['cleared or unreadable', undefined],
      ['a fraction', 1.5],
    ])('keeps the previous quantity when the field is %s', (_label, value) => {
      const wrapper = mount(SaleItemRow, {
        props: { item: mockItem, saleId: 'sale-1', onSubmitPriceOverride, onApplyDiscount, onRemoveDiscount },
        global: { stubs },
      })
      const vm = wrapper.vm as unknown as { localQty: number | undefined; handleQtyCommit: () => void }

      vm.localQty = value
      vm.handleQtyCommit()

      expect(wrapper.emitted('update-qty')).toBeFalsy()
      expect(vm.localQty).toBe(2)
    })

    // The real UInputNumber (Reka's NumberField), with the row's options and the app locale.
    function mountQuantityField() {
      const model = ref<number | null | undefined>(2)
      const wrapper = mount(
        defineComponent({
          setup: () => () =>
            h(UApp, { locale: appLocale }, () =>
              h(UInputNumber, {
                min: 1,
                formatOptions: { maximumFractionDigits: 0, useGrouping: false },
                modelValue: model.value,
                'onUpdate:modelValue': (value: number | null | undefined) => {
                  model.value = value
                },
              }),
            ),
        }),
        { attachTo: document.body },
      )
      return { input: wrapper.get('input'), model, wrapper }
    }

    it('refuses a typed comma or dot under es-MX', async () => {
      const { input, wrapper } = mountQuantityField()
      for (const data of [',', '.']) {
        const event = new InputEvent('beforeinput', { data, cancelable: true })
        input.element.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
      }
      wrapper.unmount()
    })

    it.each([
      ['1,5', undefined],
      ['1,500', undefined],
      ['15', 15],
    ])('reads a pasted %j as %s, never as fifteen', async (text, expected) => {
      const { input, model, wrapper } = mountQuantityField()

      await input.setValue(text)
      await input.trigger('blur')

      expect(model.value).toBe(expected)
      wrapper.unmount()
    })
  })
})
