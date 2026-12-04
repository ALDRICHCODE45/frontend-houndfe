// T2 (quotation-sale-conversion, S1 + S3): the POS «Pedido» flow is a visible,
// keyboard-reachable «Pasar a cotización» action in the cart header. The
// panel only shows it and emits; SalesView owns the permission and the dialog.

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ActiveSalePanel from '../ActiveSalePanel.vue'
import type { Sale, SaleItem } from '../../interfaces/sale.types'

const ITEM: SaleItem = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Aspirina',
  variantName: null,
  quantity: 1,
  unitPriceCents: 1000,
  unitPriceCurrency: 'MXN',
}

function makeDraft(items: SaleItem[]): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items,
    customer: null,
    shippingAddress: null,
    createdAt: 'x',
    updatedAt: 'x',
  }
}

function mountPanel(
  options: { items?: SaleItem[]; canConvertToQuotation?: boolean; mobileSheet?: boolean; isMutating?: boolean } = {},
) {
  const draft = makeDraft(options.items ?? [ITEM])
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const buttonStub = {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  }
  const menuStub = { name: 'DropdownMenu', props: ['items', 'ui', 'content'], template: '<div><slot /></div>' }
  return mount(ActiveSalePanel, {
    props: {
      drafts: [draft],
      activeDraft: draft,
      activeTabId: draft.id,
      isLoadingList: false,
      isMutating: options.isMutating ?? false,
      mobileSheet: options.mobileSheet ?? false,
      canConvertToQuotation: options.canConvertToQuotation,
      onSubmitPriceOverride: vi.fn(async () => undefined),
      onApplyDiscount: vi.fn(async () => undefined),
      onRemoveDiscount: vi.fn(async () => undefined),
      onRemoveItem: vi.fn(async () => undefined),
      onApplyGlobalDiscount: vi.fn(async () => undefined),
      onRemoveGlobalDiscount: vi.fn(async () => undefined),
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        SaleItemRow: { template: '<div />' },
        SaleTotalsFooter: { template: '<div />' },
        GlobalDiscountModal: { template: '<div />' },
        ConfirmModal: { template: '<div />' },
        PriceListSelector: { template: '<div />' },
        PromocionesDisponiblesAccordion: { template: '<div />' },
        UTooltip: { template: '<div><slot /></div>' },
        UDropdownMenu: menuStub,
        Tooltip: { template: '<div><slot /></div>' },
        DropdownMenu: menuStub,
        UButton: buttonStub,
        Button: buttonStub,
        USkeleton: { template: '<div />' },
        UIcon: { template: '<i />' },
        Icon: { template: '<i />' },
      },
    },
  })
}

// T4a (S5): «Pasar a cotización…» moved from a header button into the ⋯ sale menu.
type MenuItem = { label: string; icon?: string; description?: string; disabled?: boolean; onSelect?: () => void }
const menuItems = (wrapper: ReturnType<typeof mountPanel>) =>
  ((wrapper.findAllComponents({ name: 'DropdownMenu' }).reverse()[0]?.props('items') ?? []) as MenuItem[][]).flat()
const item = (wrapper: ReturnType<typeof mountPanel>) =>
  menuItems(wrapper).find((entry) => entry.label === 'Pasar a cotización…')

describe('ActiveSalePanel — «Pasar a cotización»', () => {
  it('is hidden without the permission (create:Quotation + delete:Sale)', () => {
    expect(item(mountPanel())).toBeUndefined()
    expect(item(mountPanel({ canConvertToQuotation: false }))).toBeUndefined()
  })

  it('is the first entry of the ⋯ sale menu, with its icon', () => {
    const wrapper = mountPanel({ canConvertToQuotation: true })
    expect(menuItems(wrapper)[0]?.label).toBe('Pasar a cotización…')
    expect(menuItems(wrapper)[0]?.icon).toBe('i-lucide-file-text')
    expect(wrapper.find('[data-testid="sale-to-quotation-trigger"]').exists()).toBe(false)
  })

  it('emits convert-to-quotation for a draft with items', () => {
    const wrapper = mountPanel({ canConvertToQuotation: true })
    expect(item(wrapper)!.disabled).toBe(false)
    expect(item(wrapper)!.description).toBeUndefined()
    item(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toEqual([[]])
  })

  it('is disabled with the reason on an empty draft and does not emit', () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, items: [] })
    expect(item(wrapper)!.disabled).toBe(true)
    // T4g: the reason rides on the menu item (no orphan sr-only span with an unreferenced id).
    expect(item(wrapper)!.description).toBe('Agrega productos para pasar la venta a cotización.')
    expect(wrapper.find('[id^="sale-to-quotation-reason-"]').exists()).toBe(false)
    item(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toBeUndefined()
  })

  it('is disabled while the cart is saving a change', () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, isMutating: true })
    expect(item(wrapper)!.disabled).toBe(true)
    expect(item(wrapper)!.description).toBe('Espera a que se guarde el cambio en la venta.')
    item(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toBeUndefined()
  })

  it('is reachable in the mobile sheet too (same header menu)', () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, mobileSheet: true })
    item(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toEqual([[]])
  })
})
