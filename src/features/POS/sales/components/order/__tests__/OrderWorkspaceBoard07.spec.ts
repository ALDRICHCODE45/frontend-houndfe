// T4k-B (pos-sale-ux-redesign, board 07 frame 1 + board 08 frame 3, gap table 4 and 5.3–5.6):
// the order workspace as the board draws it — header «Pedido de …», three delivery cards in one
// row with operational data, address and package in one card with icon + label buttons, and the
// rate table Servicio | Entrega | Precio with a ✓ on the chosen rate (no radios, one price).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderWorkspace from '../OrderWorkspace.vue'
import { makeDraft, makeOption, makeOrder, makeQuote } from './workspaceFixtures'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { FulfillmentResponse } from '@/features/shipping/pos-order/interfaces/pos-order.types'

vi.mock('@/features/POS/customers/api/customer.api', () => ({
  customerApi: { getAddresses: vi.fn(async () => []) },
}))
vi.mock('@/features/shipping/shipping-providers/api/shippingProviders.api', () => ({
  shippingProvidersApi: { getLocations: vi.fn(() => new Promise(() => {})) },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', async () => {
  const { ref } = await import('vue')
  return { useSafeTenantId: () => ref('tenant-1') }
})

const carrierFulfillment: FulfillmentResponse = {
  saleId: 's1',
  deliveryMethod: 'CARRIER',
  fulfillmentMode: 'DELIVERY',
  pickupBy: null,
  shippingAddressId: 'a1',
  destination: { zipCode: '01030', state: 'CDMX', municipality: 'Álvaro Obregón', neighborhood: 'Axotla' },
  zoneStatus: 'SURCHARGE',
  allowedMethods: ['CARRIER', 'OWN_ROUTE', 'STORE_PICKUP'],
  shipping: null,
}

afterEach(() => {
  document.body.innerHTML = ''
})

function mountWorkspace(order: PosOrderController, props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const wrapper = mountWithUApp(OrderWorkspace, {
    props: { order, draft: makeDraft(), canAdjustCharge: false, canReadShipment: true, canEditCustomerAddress: true, ...props },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  current = wrapper
  return wrapper
}

function carrierOrder(extra: Partial<PosOrderController> = {}) {
  const quote = makeQuote()
  return makeOrder({
    method: 'CARRIER',
    fulfillment: carrierFulfillment,
    quote,
    quoteStatus: 'ready',
    selectedOptionId: 'opt_1',
    selectedOption: quote.options[0]!,
    ...extra,
  })
}

type Mounted = ReturnType<typeof mountWithUApp>
let current: Mounted | null = null

/** The Lucide icon names drawn inside `el` (UIcon, also inside UButton), read from the Icon props. */
function iconNames(el: Element, wrapper: Mounted | null = current): string[] {
  return (wrapper?.findAllComponents({ name: 'Icon' }) ?? [])
    .filter((icon) => el.contains(icon.element))
    .map((icon) => String(icon.props('name')))
}

function hasIcon(el: Element, name: string) {
  return iconNames(el).includes(`i-lucide-${name}`)
}

describe('board 07 · header (4.1, 5.3)', () => {
  it('titles the order with the customer and says it saves itself', () => {
    const wrapper = mountWorkspace(makeOrder())
    expect(wrapper.get('#order-workspace-title').text()).toBe('Pedido de Mariana López Ortega')
    expect(wrapper.get('[data-testid="order-workspace-subtitle"]').text()).toBe('2 productos · 3 unidades · se guarda solo')
    expect(wrapper.get('[data-testid="order-exit"]').text()).toContain('Volver a la venta')
  })

  it('without a customer the title is just «Pedido»', () => {
    const wrapper = mountWorkspace(makeOrder(), { draft: makeDraft({ customer: null }) })
    expect(wrapper.get('#order-workspace-title').text()).toBe('Pedido')
  })
})

describe('board 07 · delivery methods in one row (4.2, 5.4)', () => {
  it('draws three choice cards with icon, title and operational data — no policy text', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const group = wrapper.get('[data-testid="order-methods"]')
    expect(group.attributes('role')).toBe('radiogroup')
    expect(group.classes()).toContain('sales-pos-order-methods')
    const cards = group.findAll('[role="radio"]')
    expect(cards).toHaveLength(3)
    expect(cards.map((c) => c.attributes('data-value'))).toEqual(['CARRIER', 'OWN_ROUTE', 'STORE_PICKUP'])
    expect(hasIcon(cards[0]!.element, 'package')).toBe(true)
    expect(hasIcon(cards[1]!.element, 'route')).toBe(true)
    expect(hasIcon(cards[2]!.element, 'store')).toBe(true)
    // Carrier: providers of the quote and the ETA range; own route: the zone and its charge; pickup: no cost.
    expect(cards[0]!.text()).toContain('Skydropx y Envíos Perros · 1–5 días')
    expect(cards[1]!.text()).toContain('Zona Axotla · $30.00')
    expect(cards[2]!.text()).toContain('sin costo')
    expect(group.text()).not.toContain('Se paga completo antes de generar la guía')
    expect(group.text()).not.toContain('Cargo de la zona; puede quedar saldo')
  })

  it('names the pickup branch when the server sent it', () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'STORE_PICKUP',
        fulfillment: { ...carrierFulfillment, deliveryMethod: 'STORE_PICKUP', fulfillmentMode: 'PICKUP', destination: null, zoneStatus: null, shippingAddressId: null },
        pickupLocation: { name: 'Sucursal Centro', address: null, hours: null, location: null } as never,
      }),
    )
    const pickup = wrapper.get('[data-testid="order-methods"] [data-value="STORE_PICKUP"]')
    expect(pickup.text()).toContain('Sucursal Centro · sin costo')
  })

  it('before any quote the carrier card still names the providers', () => {
    const wrapper = mountWorkspace(makeOrder())
    expect(wrapper.get('[data-testid="order-methods"] [data-value="CARRIER"]').text()).toContain('Skydropx y Envíos Perros')
  })

  it('the checked card is the only tab stop and arrows choose the next enabled card', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order)
    const cards = wrapper.findAll('[data-testid="order-methods"] [role="radio"]')
    expect(cards.map((c) => c.attributes('tabindex'))).toEqual(['0', '-1', '-1'])
    expect(cards[0]!.attributes('aria-checked')).toBe('true')
    await cards[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(order.setMethod).toHaveBeenCalledWith('OWN_ROUTE')
    expect(document.activeElement).toBe(cards[1]!.element)
  })

  it('skips a disabled card with the keyboard and keeps its reason as the description', async () => {
    const order = carrierOrder({
      isMethodAllowed: vi.fn((m: string) => m !== 'OWN_ROUTE') as never,
      methodBlockedReason: vi.fn((m: string) => (m === 'OWN_ROUTE' ? 'Zona solo paquetería' : null)) as never,
    })
    const wrapper = mountWorkspace(order)
    const cards = wrapper.findAll('[data-testid="order-methods"] [role="radio"]')
    expect(cards[1]!.attributes('aria-disabled')).toBe('true')
    expect(cards[1]!.text()).toContain('Zona solo paquetería')
    await cards[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(order.setMethod).toHaveBeenCalledWith('STORE_PICKUP')
    await cards[1]!.trigger('click')
    expect(order.setMethod).not.toHaveBeenCalledWith('OWN_ROUTE')
  })
})

describe('board 07 · address and package in one card (4.3, 5.5)', () => {
  it('puts the address and the package in the same card', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const card = wrapper.get('[data-testid="order-address-package"]')
    expect(card.find('[data-testid="order-address"]').exists()).toBe(true)
    expect(card.find('[data-testid="order-package"]').exists()).toBe(true)
    expect(card.text()).toContain('Caja mediana')
  })

  it('own route shows the address card without the package', () => {
    const wrapper = mountWorkspace(
      makeOrder({ method: 'OWN_ROUTE', fulfillment: { ...carrierFulfillment, deliveryMethod: 'OWN_ROUTE' }, quote: makeQuote(), quoteStatus: 'ready' }),
    )
    const card = wrapper.get('[data-testid="order-address-package"]')
    expect(card.find('[data-testid="order-address"]').exists()).toBe(true)
    expect(card.find('[data-testid="order-package"]').exists()).toBe(false)
  })

  it('«Cambiar dirección» and «Cambiar paquete» are pencil + label buttons', () => {
    const wrapper = mountWorkspace(carrierOrder(), { canAdjustCharge: true })
    const address = wrapper.get('[data-testid="order-address-change"]')
    expect(address.text()).toContain('Cambiar dirección')
    expect(hasIcon(address.element, 'pencil')).toBe(true)
    const pkg = wrapper.get('[data-testid="order-package-change"]')
    expect(pkg.text()).toContain('Cambiar paquete')
    expect(hasIcon(pkg.element, 'pencil')).toBe(true)
  })

  it('«Usar caja automática» is an outline button with an icon, not a text-only button', async () => {
    const order = carrierOrder({
      packageOverride: { dimensions: { lengthCm: 40, widthCm: 30, heightCm: 25, weightGrams: 12000 }, reason: 'Medido en mostrador' },
    })
    const wrapper = mountWorkspace(order, { canAdjustCharge: true })
    const clear = wrapper.get('[data-testid="order-package-clear"]')
    expect(clear.text()).toContain('Usar caja automática')
    expect(hasIcon(clear.element, 'undo-2')).toBe(true)
    expect(clear.attributes('class')).toContain('ring')
    await clear.trigger('click')
    expect(order.clearPackageOverride).toHaveBeenCalled()
  })
})

describe('board 07 · rate table Servicio | Entrega | Precio (4.4, 4.5, 5.6)', () => {
  it('titles the block «Tarifa» with the options summary and an icon «Volver a cotizar»', () => {
    const wrapper = mountWorkspace(carrierOrder({ quotedAt: '2026-12-01T18:41:00.000Z' }))
    const head = wrapper.get('[data-testid="order-rates-title"]')
    expect(head.text()).toContain('Tarifa')
    expect(head.text()).toContain('3 opciones de 2 proveedores · cotizado')
    expect(wrapper.text()).not.toContain('Elige la tarifa')
    const requote = wrapper.get('[data-testid="order-requote"]')
    expect(hasIcon(requote.element, 'refresh-cw')).toBe(true)
    expect(requote.attributes('class')).toContain('ring')
  })

  it('has exactly three columns: Servicio, Entrega, Precio', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const head = wrapper.get('[data-testid="order-rates"] .sales-pos-order-rates__head')
    const labels = head.findAll(':scope > span').map((s) => s.text().trim()).filter(Boolean)
    expect(labels).toEqual(['Servicio', 'Entrega', 'Precio'])
    expect(wrapper.find('[data-testid="order-rates"] [data-column="provider"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-rates"] [data-column="pickup"]').exists()).toBe(false)
  })

  it('shows the provider and the pickup inside Servicio as secondary text', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    const service = rows[0]!.get('[data-column="service"]')
    expect(service.text()).toContain('Estafeta · Terrestre')
    expect(service.text()).toContain('Recomendada')
    expect(service.get('[data-testid="order-rate-meta"]').text()).toBe('Envíos Perros · recolección desde 2 dic')
    expect(rows[2]!.get('[data-testid="order-rate-meta"]').text()).toBe('Skydropx · sin recolección')
    expect(rows[0]!.get('[data-column="eta"]').text()).toBe('5 días')
  })

  it('a listbox of options: ✓ on the chosen rate, aria-selected, no radio marks or inputs', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const rates = wrapper.get('[data-testid="order-rates"]')
    expect(rates.find('[role="listbox"]').exists()).toBe(true)
    expect(rates.findAll('input[type="radio"]')).toHaveLength(0)
    expect(rates.findAll('[role="radio"]')).toHaveLength(0)
    expect(rates.findAll('.hf-sel-mark')).toHaveLength(0)
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows.map((r) => r.attributes('role'))).toEqual(['option', 'option', 'option'])
    expect(rows.map((r) => r.attributes('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(rows[0]!.get('[data-testid="order-rate-check"]').attributes('data-visible')).toBe('true')
    expect(rows[2]!.get('[data-testid="order-rate-check"]').attributes('data-visible')).toBe('false')
    expect(hasIcon(rows[0]!.element, 'check')).toBe(true)
  })

  it('shows one price when cost and customer charge are the same (no «$398.50 $398.50»)', () => {
    const quote = makeQuote({
      options: [makeOption('opt_3', { provider: 'SKYDROPX', carrier: 'DHL', service: 'Express', costCents: 39850, creditCents: 0, customerChargeCents: 39850 })],
    })
    const wrapper = mountWorkspace(carrierOrder({ quote, selectedOptionId: 'opt_3', selectedOption: quote.options[0]! }))
    const row = wrapper.get('[data-testid="order-rate-row"]')
    expect(row.text().split('$398.50')).toHaveLength(2)
    expect(row.get('[data-column="price"]').text()).toBe('$398.50')
  })

  it('with apoyo the price is what the customer pays, with the cost and the apoyo under it', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const price = wrapper.findAll('[data-testid="order-rate-row"]')[0]!.get('[data-column="price"]')
    expect(price.get('[data-testid="order-rate-price"]').text()).toBe('$56.80')
    expect(price.text()).toContain('Cuesta $176.80 · apoyo −$120.00')
  })

  it('keeps the selection rules: click selects, arrows only move the focus', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order)
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows.map((r) => r.attributes('tabindex'))).toEqual(['0', '-1', '-1'])
    await rows[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1]!.element)
    expect(order.selectOption).not.toHaveBeenCalled()
    await rows[2]!.trigger('click')
    expect(order.selectOption).toHaveBeenCalledWith('opt_3')
  })
})

describe('inline panels give the focus back', () => {
  it('closing the address panel (Cerrar or Esc) returns the focus to «Cambiar dirección»', async () => {
    const wrapper = mountWorkspace(carrierOrder())
    await wrapper.get('[data-testid="order-address-change"]').trigger('click')
    await wrapper.get('[data-testid="order-address-close"]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="order-address-change"]').element)
    await wrapper.get('[data-testid="order-address-change"]').trigger('click')
    await wrapper.get('[data-testid="order-address-panel"]').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('[data-testid="order-address-panel"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="order-address-change"]').element)
  })

  it('cancelling the package form (Cancelar or Esc) returns the focus to «Cambiar paquete»', async () => {
    const wrapper = mountWorkspace(carrierOrder(), { canAdjustCharge: true })
    await wrapper.get('[data-testid="order-package-change"]').trigger('click')
    await wrapper.get('[data-testid="order-package-form"]').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('[data-testid="order-package-form"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="order-package-change"]').element)
    await wrapper.get('[data-testid="order-package-change"]').trigger('click')
    await wrapper.get('[data-testid="pkg-cancel"]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="order-package-change"]').element)
  })
})

describe('board 07 · no text-only buttons in the workspace', () => {
  it('every workspace button carries an icon', async () => {
    const quote = makeQuote()
    const order = carrierOrder({
      quote,
      packageOverride: { dimensions: { lengthCm: 40, widthCm: 30, heightCm: 25, weightGrams: 12000 }, reason: 'Medido' },
    })
    const wrapper = mountWorkspace(order, { canAdjustCharge: true })
    await wrapper.get('[data-testid="order-address-change"]').trigger('click')
    const buttons = wrapper
      .findAll('[data-testid="order-workspace"] button')
      .filter((b) => !['option', 'radio'].includes(b.attributes('role') ?? ''))
    expect(buttons.length).toBeGreaterThan(3)
    const withoutIcon = buttons.filter((b) => iconNames(b.element).length === 0).map((b) => b.text())
    expect(withoutIcon).toEqual([])
  })
})
