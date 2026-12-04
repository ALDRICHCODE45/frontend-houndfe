// T3 (pos-orders-shipping, S1): «Pasar a pedido» sits next to «Pasar a cotización»
// with the same gating style. The panel only shows it and emits; SalesView owns
// the permission (update:Sale) and the order mode. Regression: without the new
// prop the cart header is exactly the one of before.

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

function makeDraft(items: SaleItem[], withCustomer: boolean): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items,
    customer: withCustomer ? { id: 'c1', firstName: 'Mariana', lastName: null } : null,
    shippingAddress: null,
    createdAt: 'x',
    updatedAt: 'x',
  }
}

function mountPanel(
  options: {
    items?: SaleItem[]
    customer?: boolean
    canConvertToQuotation?: boolean
    canConvertToOrder?: boolean
    mobileSheet?: boolean
    isMutating?: boolean
  } = {},
) {
  const draft = makeDraft(options.items ?? [ITEM], options.customer ?? true)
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
      canConvertToOrder: options.canConvertToOrder,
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
        UDropdownMenu: menuStub,
        DropdownMenu: menuStub,
        UButton: buttonStub,
        USkeleton: { template: '<div />' },
        UIcon: { template: '<i />' },
      },
    },
  })
}

const orderTrigger = (wrapper: ReturnType<typeof mountPanel>) => wrapper.find('[data-testid="sale-to-order-trigger"]')
// T4a (S5): «Pasar a cotización…» lives in the cart header's ⋯ sale menu.
type MenuItem = { label: string; disabled?: boolean; onSelect?: () => void }
const quotationItem = (wrapper: ReturnType<typeof mountPanel>) =>
  ((wrapper.findAllComponents({ name: 'DropdownMenu' }).reverse()[0]?.props('items') ?? []) as MenuItem[][])
    .flat()
    .find((item) => item.label === 'Pasar a cotización…')

type SheetMenuItem = { label: string; icon?: string; description?: string; disabled?: boolean; onSelect?: () => void }
const sheetMenuItems = (wrapper: ReturnType<typeof mountPanel>) =>
  ((wrapper.findAllComponents({ name: 'DropdownMenu' }).reverse()[0]?.props('items') ?? []) as SheetMenuItem[][]).flat()

describe('ActiveSalePanel — «Pasar a pedido»', () => {
  it('is hidden without update:Sale', () => {
    expect(orderTrigger(mountPanel({ canConvertToQuotation: true })).exists()).toBe(false)
    expect(orderTrigger(mountPanel({ canConvertToQuotation: true, canConvertToOrder: false })).exists()).toBe(false)
  })

  it('is the «Pedido» entry of the one-row header (quotation in ⋯) and emits convert-to-order', async () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, canConvertToOrder: true })
    const header = wrapper.get('[data-testid="cart-header"]')
    expect(header.find('[data-testid="sale-to-order-trigger"]').text()).toBe('Pedido')
    expect(quotationItem(wrapper)).toBeDefined()
    const button = orderTrigger(wrapper)
    expect(button.attributes('aria-disabled')).toBeUndefined()
    await button.trigger('click')
    expect(wrapper.emitted('convert-to-order')).toEqual([[]])
    expect(wrapper.emitted('convert-to-quotation')).toBeUndefined()
  })

  it('shows even without the quotation permission', () => {
    const wrapper = mountPanel({ canConvertToOrder: true })
    expect(orderTrigger(wrapper).exists()).toBe(true)
    expect(quotationItem(wrapper)).toBeUndefined()
  })

  it.each([
    ['an empty draft', { items: [] }, 'Agrega productos para pasar la venta a pedido.'],
    ['a draft without customer', { customer: false }, 'Asigna un cliente para pasar la venta a pedido.'],
    ['a pending change', { isMutating: true }, 'Espera a que se guarde el cambio en la venta.'],
  ])('stays focusable but disabled with the reason on %s', async (_, extra, reason) => {
    const wrapper = mountPanel({ canConvertToOrder: true, ...extra })
    const button = orderTrigger(wrapper)
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('aria-disabled')).toBe('true')
    const reasonId = button.attributes('aria-describedby')
    expect(wrapper.find(`#${reasonId}`).text()).toBe(reason)
    await button.trigger('click')
    expect(wrapper.emitted('convert-to-order')).toBeUndefined()
  })

  // T4g (L13, 390 sheet): one header row — «Pedido» moves into the ⋯ menu of the phone sheet.
  it('is the first ⋯ entry in the mobile sheet (no header button) and emits convert-to-order', async () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, canConvertToOrder: true, mobileSheet: true })
    expect(orderTrigger(wrapper).exists()).toBe(false)
    const items = sheetMenuItems(wrapper)
    expect(items[0]).toMatchObject({ label: 'Pasar a pedido…', icon: 'i-lucide-truck', disabled: false })
    expect(items[0]!.description).toBeUndefined()
    items[0]!.onSelect!()
    expect(wrapper.emitted('convert-to-order')).toEqual([[]])
  })

  it('the sheet ⋯ entry is disabled with the reason and does not emit', () => {
    const wrapper = mountPanel({ canConvertToOrder: true, mobileSheet: true, customer: false })
    const entry = sheetMenuItems(wrapper).find((item) => item.label === 'Pasar a pedido…')!
    expect(entry.disabled).toBe(true)
    expect(entry.description).toBe('Asigna un cliente para pasar la venta a pedido.')
    entry.onSelect!()
    expect(wrapper.emitted('convert-to-order')).toBeUndefined()
  })

  it('the desktop ⋯ menu has no order entry (the header keeps «Pedido»)', () => {
    const wrapper = mountPanel({ canConvertToOrder: true })
    expect(sheetMenuItems(wrapper).some((item) => item.label === 'Pasar a pedido…')).toBe(false)
  })
})

describe('ActiveSalePanel — counter sale regression', () => {
  it('without the order prop the header has no «Pedido» and «Pasar a cotización…» still works', async () => {
    const wrapper = mountPanel({ canConvertToQuotation: true })
    expect(orderTrigger(wrapper).exists()).toBe(false)
    quotationItem(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toEqual([[]])
  })

  it('a draft without customer can still go to quotation (the customer rule is only for orders)', async () => {
    const wrapper = mountPanel({ canConvertToQuotation: true, canConvertToOrder: true, customer: false })
    expect(quotationItem(wrapper)!.disabled).toBe(false)
    quotationItem(wrapper)!.onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toEqual([[]])
  })

  it('the mobile sheet without either permission renders no action row', () => {
    const wrapper = mountPanel({ mobileSheet: true })
    expect(wrapper.find('[data-testid="cart-quotation-action"]').exists()).toBe(false)
  })
})
