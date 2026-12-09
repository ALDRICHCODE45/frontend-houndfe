// T4a (pos-sale-ux-redesign S5, board 01 · A): one cart header row with the
// customer (tap to change, ✕ to remove), the price list, «Pedido» and the ⋯ sale
// menu («Pasar a cotización…», «Descuento a toda la venta…», «Vaciar venta…»).
// The «Tu venta» heading band, the grey action band and the customer slot above
// the totals are gone. Only one line is open at a time.

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ActiveSalePanel from '../ActiveSalePanel.vue'
import type { Sale, SaleItem } from '../../interfaces/sale.types'
import type { Pet } from '@/features/POS/customers/pets/pet.types'
import type { CustomerCreditBlock } from '@/features/POS/customers/interfaces/customer.types'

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

type MenuItem = { label: string; color?: string; disabled?: boolean; onSelect?: () => void }

function makeDraft(items: SaleItem[], extra: Partial<Sale> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items,
    customer: null,
    shippingAddress: null,
    createdAt: 'x',
    updatedAt: 'x',
    ...extra,
  }
}

function mountPanel(
  options: {
    items?: SaleItem[]
    draft?: Partial<Sale>
    canConvertToQuotation?: boolean
    canConvertToOrder?: boolean
    isMutating?: boolean
    customerPets?: Pet[]
    customerCredit?: CustomerCreditBlock | null
  } = {},
) {
  const draft = makeDraft(options.items ?? [ITEM], options.draft)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const buttonStub = {
    inheritAttrs: false,
    props: ['label', 'disabled'],
    emits: ['click'],
    template:
      '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  }
  const menuStub = {
    name: 'DropdownMenu',
    props: ['items', 'ui'],
    template: '<div data-testid="menu-stub"><slot /></div>',
  }
  return mount(ActiveSalePanel, {
    props: {
      drafts: [draft],
      activeDraft: draft,
      activeTabId: draft.id,
      isLoadingList: false,
      isMutating: options.isMutating ?? false,
      canConvertToQuotation: options.canConvertToQuotation ?? true,
      canConvertToOrder: options.canConvertToOrder ?? true,
      customerPets: options.customerPets,
      customerCredit: options.customerCredit,
      portalClass: 'hf-theme hf-ui sales-entry-portal',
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
        SaleItemRow: {
          name: 'SaleItemRow',
          props: ['item', 'expanded'],
          emits: ['toggle'],
          template:
            '<div data-testid="row-stub" :data-expanded="String(expanded)"><button data-testid="row-toggle" @click="$emit(\'toggle\', item.id, !expanded)">t</button></div>',
        },
        SaleTotalsFooter: { name: 'SaleTotalsFooter', template: '<div data-testid="totals-stub" />' },
        GlobalDiscountModal: {
          name: 'GlobalDiscountModal',
          props: ['open'],
          template: '<div data-testid="global-discount-modal" />',
        },
        ConfirmModal: {
          name: 'ConfirmModal',
          props: ['open', 'title', 'confirmLabel'],
          emits: ['confirm', 'update:open'],
          template:
            '<div v-if="open" data-testid="confirm-stub"><p>{{ title }}</p><button data-testid="confirm-stub-ok" @click="$emit(\'confirm\')">{{ confirmLabel }}</button></div>',
        },
        PriceListSelector: {
          name: 'PriceListSelector',
          props: { activeDraft: Object, isMutating: Boolean, portalClass: String, compact: Boolean },
          template: '<div data-testid="price-list-stub" />',
        },
        PromocionesDisponiblesAccordion: { template: '<div />' },
        UTooltip: { template: '<div><slot /></div>' },
        Tooltip: { template: '<div><slot /></div>' },
        UDropdownMenu: menuStub,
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

function saleMenuItems(wrapper: ReturnType<typeof mountPanel>): MenuItem[] {
  const header = wrapper.get('[data-testid="cart-header"]')
  const menus = header.findAllComponents({ name: 'DropdownMenu' })
  const menu = menus[menus.length - 1]!
  return ((menu.props('items') ?? []) as MenuItem[][]).flat()
}

describe('ActiveSalePanel — one-row cart header (T4a S5)', () => {
  it('drops the «Tu venta» heading, the grey band and the customer slot above the totals', () => {
    const wrapper = mountPanel()

    expect(wrapper.find('[data-testid="cart-heading"]').exists()).toBe(false)
    expect(wrapper.find('.sales-pos-price-list-band').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cart-footer"] .sales-pos-customer-summary').exists()).toBe(false)
  })

  it('holds the customer, the price list, «Pedido» and ⋯ in one row', () => {
    const wrapper = mountPanel()
    const header = wrapper.get('[data-testid="cart-header"]')

    expect(header.classes()).toContain('sales-pos-cart-bar')
    expect(header.find('[data-testid="assign-customer-trigger"]').text()).toContain('Venta sin cliente')
    expect(header.findComponent({ name: 'PriceListSelector' }).props('compact')).toBe(true)
    const order = header.get('[data-testid="sale-to-order-trigger"]')
    expect(order.text()).toBe('Pedido')
    const more = header.get('[data-testid="sale-options-trigger"]')
    expect(more.attributes('aria-label')).toBe('Más opciones de la venta')
  })

  it('shows the assigned customer as the change control with a separate ✕ to remove', async () => {
    const wrapper = mountPanel({
      draft: { customer: { id: 'c1', firstName: 'Bruno', lastName: 'Hernández' } },
      customerPets: [
        { id: 'p1', name: 'Toby' },
        { id: 'p2', name: 'Nala' },
      ] as unknown as Pet[],
    })
    const header = wrapper.get('[data-testid="cart-header"]')

    const change = header.get('[data-testid="change-customer-trigger"]')
    expect(change.text()).toContain('Bruno Hernández')
    expect(change.attributes('aria-label')).toBe('Cliente: Bruno Hernández. Cambiar cliente')
    await change.trigger('click')
    expect(wrapper.emitted('open-customer-assignment')).toEqual([[]])

    const remove = header.get('[data-testid="unassign-customer-trigger"]')
    expect(remove.attributes('aria-label')).toBe('Quitar cliente Bruno Hernández')
    await remove.trigger('click')
    expect(wrapper.emitted('unassign-customer')).toEqual([[]])
  })

  it('lists «Pasar a cotización…», «Descuento a toda la venta…» and «Vaciar venta…» (last, red) in ⋯', () => {
    const labels = saleMenuItems(mountPanel())
    expect(labels.map((i) => i.label)).toEqual([
      'Pasar a cotización…',
      'Descuento a toda la venta…',
      'Vaciar venta…',
    ])
    expect(labels[labels.length - 1]?.color).toBe('error')
  })

  it('«Pasar a cotización…» emits convert-to-quotation', () => {
    const wrapper = mountPanel()
    saleMenuItems(wrapper)
      .find((i) => i.label === 'Pasar a cotización…')!
      .onSelect!()
    expect(wrapper.emitted('convert-to-quotation')).toEqual([[]])
  })

  it('hides «Pasar a cotización…» without the permission', () => {
    const labels = saleMenuItems(mountPanel({ canConvertToQuotation: false })).map((i) => i.label)
    expect(labels).not.toContain('Pasar a cotización…')
  })

  it('«Vaciar venta…» asks first and then emits clear-items', async () => {
    const wrapper = mountPanel()
    saleMenuItems(wrapper)
      .find((i) => i.label === 'Vaciar venta…')!
      .onSelect!()
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('clear-items')).toBeUndefined()
    await wrapper.get('[data-testid="confirm-stub-ok"]').trigger('click')
    expect(wrapper.emitted('clear-items')).toEqual([[]])
  })

  it('«Descuento a toda la venta…» opens the existing global discount dialog', async () => {
    const wrapper = mountPanel()
    expect(wrapper.find('[data-testid="global-discount-modal"]').exists()).toBe(false)
    saleMenuItems(wrapper)
      .find((i) => i.label === 'Descuento a toda la venta…')!
      .onSelect!()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="global-discount-modal"]').exists()).toBe(true)
  })

  it('disables every menu action on an empty sale', () => {
    const items = saleMenuItems(mountPanel({ items: [] }))
    expect(items.every((i) => i.disabled === true)).toBe(true)
  })

  it('opens one line at a time', async () => {
    const wrapper = mountPanel({ items: [ITEM, { ...ITEM, id: 'item-2' }] })
    const rows = () => wrapper.findAll('[data-testid="row-stub"]')

    await rows()[0]!.get('[data-testid="row-toggle"]').trigger('click')
    expect(rows().map((r) => r.attributes('data-expanded'))).toEqual(['true', 'false'])

    await rows()[1]!.get('[data-testid="row-toggle"]').trigger('click')
    expect(rows().map((r) => r.attributes('data-expanded'))).toEqual(['false', 'true'])
  })
})

// customer-credit T1 (handoff 72 §4): the picked customer's credit under the header row.
describe('ActiveSalePanel — customer credit', () => {
  const credit: CustomerCreditBlock = {
    enabled: true, limitCents: 10000, days: 15, note: null, openDebtCents: 5000, overdueDebtCents: 3000,
    availableCents: 5000, source: 'CUSTOMER',
  }
  const customer = { id: 'c-1', firstName: 'Ana', lastName: 'López' }

  it('shows the credit line of the picked customer, with the overdue debt in red', () => {
    const wrapper = mountPanel({ draft: { customer }, customerCredit: credit })
    const line = wrapper.get('[data-testid="cart-customer-credit"]')
    expect(line.text()).toContain('Crédito disponible: $50.00 de $100.00 (vence a 15 días)')
    expect(line.text()).not.toContain('(de la sucursal)')
    expect(wrapper.get('[data-testid="cart-customer-credit-overdue"]').text()).toBe('Deuda vencida: $30.00')
  })

  it('shows nothing without a customer or without the block', () => {
    expect(mountPanel({ customerCredit: credit }).find('[data-testid="cart-customer-credit"]').exists()).toBe(false)
    expect(mountPanel({ draft: { customer } }).find('[data-testid="cart-customer-credit"]').exists()).toBe(false)
  })
})

// Live audit L2: over the limit the cart says by how much.
describe('ActiveSalePanel — credit over the limit', () => {
  it('adds «Pasó su límite por $89.00» in warning tone', () => {
    const credit: CustomerCreditBlock = {
      enabled: true, limitCents: 10000, days: 10, note: null, openDebtCents: 18900, overdueDebtCents: 0,
      availableCents: 0, source: 'CUSTOMER',
    }
    const wrapper = mountPanel({ draft: { customer: { id: 'c-1', firstName: 'Ana', lastName: null } }, customerCredit: credit })
    expect(wrapper.get('[data-testid="cart-customer-credit-over-limit"]').text()).toBe('Pasó su límite por $89.00')
  })
})
