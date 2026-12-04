// T4i (pos-sale-ux-redesign S11, handoff 44 §6): the panel hands the removal gate to every line and
// to the totals, and forwards «Volver a aplicar» to SalesView.
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ActiveSalePanel from '../ActiveSalePanel.vue'
import type { Sale } from '../../interfaces/sale.types'

const draft = {
  id: 'sale-1',
  userId: 'user-1',
  status: 'DRAFT',
  items: [
    {
      id: 'item-1',
      productId: 'p1',
      variantId: null,
      productName: 'A',
      variantName: null,
      quantity: 1,
      unitPriceCents: 100,
      unitPriceCurrency: 'MXN',
    },
  ],
  customer: null,
  shippingAddress: null,
  createdAt: 'x',
  updatedAt: 'x',
} as Sale

function mountPanel(props: Record<string, unknown> = {}) {
  return mount(ActiveSalePanel, {
    props: {
      drafts: [draft],
      activeDraft: draft,
      activeTabId: 'sale-1',
      isLoadingList: false,
      isMutating: false,
      onSubmitPriceOverride: vi.fn(),
      onApplyDiscount: vi.fn(),
      onRemoveDiscount: vi.fn(),
      onRemoveItem: vi.fn(),
      onApplyGlobalDiscount: vi.fn(),
      onRemoveGlobalDiscount: vi.fn(),
      ...props,
    },
    global: {
      stubs: {
        SaleItemRow: { name: 'SaleItemRow', props: ['promotionRemoval'], template: '<div />' },
        SaleTotalsFooter: {
          name: 'SaleTotalsFooter',
          props: ['sale', 'promotionRemoval'],
          emits: ['restore-promotion'],
          template: '<button data-testid="footer-restore" @click="$emit(\'restore-promotion\', \'p-9\')" />',
        },
        PriceListSelector: true,
        PromocionesDisponiblesAccordion: true,
        GlobalDiscountModal: true,
        ConfirmModal: true,
        UTooltip: { template: '<div><slot /></div>' },
        Tooltip: { template: '<div><slot /></div>' },
        UDropdownMenu: { template: '<div><slot /></div>' },
        DropdownMenu: { template: '<div><slot /></div>' },
        UButton: { template: '<button><slot /></button>' },
        UIcon: true,
      },
    },
  })
}

describe('ActiveSalePanel — promotion removal gate (§6.1)', () => {
  it('passes the gate to the lines and the totals', () => {
    const gate = { canRemoveAutomatic: true }
    const wrapper = mountPanel({ promotionRemoval: gate })
    expect(wrapper.findComponent({ name: 'SaleItemRow' }).props('promotionRemoval')).toEqual(gate)
    expect(wrapper.findComponent({ name: 'SaleTotalsFooter' }).props('promotionRemoval')).toEqual(gate)
  })

  it('T4g: without a gate the lines and the totals get «no automatic removal»', () => {
    const wrapper = mountPanel()
    expect(wrapper.findComponent({ name: 'SaleItemRow' }).props('promotionRemoval')).toEqual({ canRemoveAutomatic: false })
    expect(wrapper.findComponent({ name: 'SaleTotalsFooter' }).props('promotionRemoval')).toEqual({ canRemoveAutomatic: false })
  })

  it('forwards restore-promotion from the totals', async () => {
    const wrapper = mountPanel()
    await wrapper.get('[data-testid="footer-restore"]').trigger('click')
    expect(wrapper.emitted('restore-promotion')).toEqual([['p-9']])
  })
})
