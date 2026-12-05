// T3 (direction B, 02-espacio-de-pedido): the order workspace that replaces the
// catalog — method, address, package, rate table, unavailable providers, quote problems.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { CalendarDate } from '@internationalized/date'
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

describe('OrderWorkspace — header and method', () => {
  // T4k-B (board 07): «Pedido de …» and «… · se guarda solo»; the exit reads «Volver a la venta».
  it('titles the order with the customer and item count and leaves with «Volver a la venta»', async () => {
    const order = makeOrder()
    const wrapper = mountWorkspace(order)
    expect(wrapper.text()).toContain('Pedido de Mariana López Ortega')
    expect(wrapper.text()).toContain('2 productos · 3 unidades · se guarda solo')
    expect(wrapper.get('[data-testid="order-exit"]').attributes('aria-label')).toBe('Volver a la venta')
    await wrapper.get('[data-testid="order-exit"]').trigger('click')
    expect(order.exit).toHaveBeenCalled()
  })

  it('offers the three methods and sends the chosen one', async () => {
    const order = makeOrder()
    const wrapper = mountWorkspace(order)
    const cards = wrapper.findAll('[data-testid="order-methods"] [role="radio"]')
    expect(cards.map((c) => c.text())).toEqual([
      expect.stringContaining('Paquetería'),
      expect.stringContaining('Reparto propio'),
      expect.stringContaining('Recoger en tienda'),
    ])
    await cards[2]!.trigger('click')
    expect(order.setMethod).toHaveBeenCalledWith('STORE_PICKUP')
  })

  it('disables a method the zone does not allow, with the reason', () => {
    const order = makeOrder({
      isMethodAllowed: vi.fn((m: string) => m !== 'OWN_ROUTE') as never,
      methodBlockedReason: vi.fn((m: string) => (m === 'OWN_ROUTE' ? 'Zona solo paquetería' : null)) as never,
    })
    const wrapper = mountWorkspace(order)
    const own = wrapper.findAll('[data-testid="order-methods"] [role="radio"]')[1]!
    expect(own.attributes('aria-disabled')).toBe('true')
    expect(own.text()).toContain('Zona solo paquetería')
  })

  it('shows the method error as an alert', () => {
    const wrapper = mountWorkspace(makeOrder({ methodError: 'La dirección está en una zona sin reparto propio.' }))
    expect(wrapper.get('[data-testid="order-method-error"]').attributes('role')).toBe('alert')
    expect(wrapper.get('[data-testid="order-method-error"]').text()).toContain('sin reparto propio')
  })

  it('asks to choose a method before anything else', () => {
    const wrapper = mountWorkspace(makeOrder())
    expect(wrapper.find('[data-testid="order-rates"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Elige cómo se entrega el pedido')
  })
})

describe('OrderWorkspace — address and package', () => {
  it('shows the destination of the order', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const block = wrapper.get('[data-testid="order-address"]')
    expect(block.text()).toContain('Av. Universidad #1450')
    expect(block.text()).toContain('Axotla')
    expect(block.text()).toContain('01030')
  })

  it('shows the package: box, weight and measures', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const pkg = wrapper.get('[data-testid="order-package"]')
    expect(pkg.text()).toContain('Caja mediana')
    expect(pkg.text()).toContain('17.8 kg')
    expect(pkg.text()).toContain('40 × 30 × 30 cm')
  })

  it('locks «Cambiar paquete» for a cashier', () => {
    const wrapper = mountWorkspace(carrierOrder())
    expect(wrapper.find('[data-testid="order-package-change"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-package-locked"]').text()).toContain('Solo gerente')
  })

  it('a manager overrides the package with a mandatory reason', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order, { canAdjustCharge: true })
    await wrapper.get('[data-testid="order-package-change"]').trigger('click')
    await wrapper.get('[data-testid="pkg-length"]').setValue('50')
    await wrapper.get('[data-testid="pkg-width"]').setValue('35')
    await wrapper.get('[data-testid="pkg-height"]').setValue('30')
    await wrapper.get('[data-testid="pkg-weight"]').setValue('22.4')
    await wrapper.get('[data-testid="pkg-submit"]').trigger('click')
    expect(order.setPackageOverride).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe el motivo para usar este paquete.')
    await wrapper.get('[data-testid="pkg-reason"]').setValue('Medido en mostrador')
    await wrapper.get('[data-testid="pkg-submit"]').trigger('click')
    expect(order.setPackageOverride).toHaveBeenCalledWith(
      { lengthCm: 50, widthCm: 35, heightCm: 30, weightGrams: 22400 },
      'Medido en mostrador',
    )
  })
})

// Handoff 48 §6 (ENVIOS-02): an own-route order without package data has no parcel (`source: 'NONE'`),
// and a quote that skipped the carriers says why in «Tarifa».
describe('OrderWorkspace — no parcel and carriers skipped (handoff 48 §6)', () => {
  it('says there is no package for an own-route quote without package data', () => {
    const quote = makeQuote({ package: { source: 'NONE', boxId: null, boxName: null, lengthCm: 0, widthCm: 0, heightCm: 0, weightGrams: 0 } })
    const wrapper = mountWorkspace(carrierOrder({ quote }))
    const pkg = wrapper.get('[data-testid="order-package"]')
    expect(pkg.text()).toContain('Sin paquete (reparto propio)')
    expect(pkg.text()).not.toContain('0 × 0 × 0')
  })

  it('shows why paquetería is not available in «Tarifa»', () => {
    const message = 'Paquetería no disponible: ninguna caja configurada alcanza para estos productos. Usa «Reparto propio» o pide a un gerente «Cambiar paquete».'
    const wrapper = mountWorkspace(carrierOrder({ carrierBlockedMessage: message, selectedOptionId: null, selectedOption: null }))
    expect(wrapper.get('[data-testid="order-carrier-blocked"]').text()).toBe(message)
  })

  it('says it instead of the generic «no rates» line when no carrier was asked', () => {
    const message = 'Paquetería no disponible para este pedido. Usa «Reparto propio».'
    const quote = makeQuote({ options: [] })
    const wrapper = mountWorkspace(carrierOrder({ quote, carrierBlockedMessage: message, selectedOptionId: null, selectedOption: null }))
    expect(wrapper.text()).toContain(message)
    expect(wrapper.text()).not.toContain('Ninguna paquetería ofreció tarifa para esta dirección.')
  })

  it('shows nothing extra while the carriers answered', () => {
    const wrapper = mountWorkspace(carrierOrder())
    expect(wrapper.find('[data-testid="order-carrier-blocked"]').exists()).toBe(false)
  })
})

describe('OrderWorkspace — rate table', () => {
  it('lists every option with carrier, service, provider, ETA, pickup and price', () => {
    const wrapper = mountWorkspace(carrierOrder())
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('Estafeta')
    expect(rows[0]!.text()).toContain('Terrestre')
    expect(rows[0]!.text()).toContain('Envíos Perros')
    expect(rows[0]!.text()).toContain('5 días')
    expect(rows[0]!.text()).toContain('recolección desde 2 dic')
    expect(rows[0]!.text()).toContain('$56.80')
    expect(rows[0]!.text()).toContain('Recomendada')
    expect(rows[1]!.text()).toContain('recolección al comprar la guía')
    expect(rows[2]!.text()).toContain('Skydropx')
    expect(rows[2]!.text()).toContain('1 día')
    expect(rows[2]!.text()).toContain('sin recolección')
    expect(wrapper.text()).toContain('3 opciones de 2 proveedores')
  })

  // Shipping support T3 (design 04): compare what each option really costs the customer.
  // T4k-B (board 07 pin 4): ONE «Precio» = what the customer pays; cost and apoyo under it only with apoyo.
  it('shows what the customer pays per option, with the cost and the apoyo under it', () => {
    const quote = makeQuote({
      options: [
        makeOption('opt_1', { recommended: true }),
        makeOption('opt_3', { provider: 'SKYDROPX', carrier: 'DHL', service: 'Express', costCents: 39850, creditCents: 0, customerChargeCents: 39850 }),
      ],
    })
    const wrapper = mountWorkspace(carrierOrder({ quote }))
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows[0]!.get('[data-testid="order-rate-price"]').text()).toBe('$56.80')
    expect(rows[0]!.get('[data-testid="order-rate-support"]').text()).toBe('Cuesta $176.80 · apoyo −$120.00')
    expect(rows[1]!.find('[data-testid="order-rate-support"]').exists()).toBe(false)
    expect(rows[1]!.get('[data-column="price"]').text()).toBe('$398.50')
  })

  it('marks the selected option and selects another one on click', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order)
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows[0]!.attributes('aria-selected')).toBe('true')
    expect(rows[2]!.attributes('aria-selected')).toBe('false')
    await rows[2]!.trigger('click')
    expect(order.selectOption).toHaveBeenCalledWith('opt_3')
  })

  // L17/L18: Envíos Perros «Económica con Recolección» (pickup required at purchase) cannot be
  // bought from the POS in v1 (422 PICKUP_REQUIRED_AT_PURCHASE): disabled here, with the reason.
  it('disables a pickup-required option with the reason and never selects it', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order)
    const rows = wrapper.findAll('[data-testid="order-rate-row"]')
    expect(rows[1]!.attributes('aria-disabled')).toBe('true')
    expect(rows[1]!.attributes('data-blocked')).toBe('true')
    expect(rows[1]!.get('[data-testid="order-rate-block-reason"]').text()).toContain('Pide agendar la recolección al comprar la guía')
    expect(rows[0]!.find('[data-testid="order-rate-block-reason"]').exists()).toBe(false)
    expect(rows[0]!.attributes('aria-disabled')).toBeUndefined()
    await rows[1]!.trigger('click')
    await rows[1]!.trigger('keydown', { key: 'Enter' })
    expect(order.selectOption).not.toHaveBeenCalled()
  })

  it('keeps the old options visible marked «Actualizando…» while re-quoting', () => {
    const wrapper = mountWorkspace(carrierOrder({ quoteStatus: 'loading', isQuoteUpdating: true }))
    expect(wrapper.findAll('[data-testid="order-rate-row"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="order-rates"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.text()).toContain('Actualizando…')
  })

  it('shows a quoting state on the first quote', () => {
    const wrapper = mountWorkspace(makeOrder({ method: 'CARRIER', fulfillment: carrierFulfillment, quoteStatus: 'loading' }))
    expect(wrapper.text()).toContain('Cotizando con Skydropx y Envíos Perros…')
  })

  it('«Volver a cotizar» re-quotes', async () => {
    const order = carrierOrder()
    const wrapper = mountWorkspace(order)
    await wrapper.get('[data-testid="order-requote"]').trigger('click')
    expect(order.requote).toHaveBeenCalled()
  })

  it('after too many automatic re-quotes it stops and offers «Volver a cotizar»', async () => {
    const order = carrierOrder({ requoteLimitMessage: 'La cotización cambió varias veces. Vuelve a cotizar.' })
    const wrapper = mountWorkspace(order)
    const notice = wrapper.get('[data-testid="order-requote-limit"]')
    expect(notice.text()).toContain('La cotización cambió varias veces. Vuelve a cotizar.')
    await notice.get('[data-testid="order-requote-limit-retry"]').trigger('click')
    expect(order.requote).toHaveBeenCalled()
  })

  it('shows no re-quote limit notice normally', () => {
    const wrapper = mountWorkspace(carrierOrder())
    expect(wrapper.find('[data-testid="order-requote-limit"]').exists()).toBe(false)
  })
})

describe('OrderWorkspace — unavailable providers', () => {
  it('lists each unavailable provider in Spanish without failing the quote', () => {
    const quote = makeQuote({
      options: [makeOption('opt_1', { recommended: true })],
      unavailableProviders: [
        { provider: 'SKYDROPX', reason: 'PROVIDER_TIMEOUT' },
        { provider: 'SKYDROPX', reason: 'PRODUCTION_BLOCKED_IN_NON_PRODUCTION' },
      ],
    })
    const wrapper = mountWorkspace(carrierOrder({ quote }))
    const rows = wrapper.findAll('[data-testid="order-unavailable"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Skydropx no disponible')
    expect(rows[0]!.text()).toContain('No respondió a tiempo.')
    expect(rows[1]!.text()).toContain('no se cotiza con ella')
    expect(wrapper.findAll('[data-testid="order-rate-row"]')).toHaveLength(1)
  })

  // T8 (EP audit, handoff 35 §3): PROVIDER_ERROR with the provider's own text.
  it('shows the provider text of an unavailable provider under the Spanish summary', () => {
    const quote = makeQuote({
      options: [makeOption('opt_1', { recommended: true })],
      unavailableProviders: [
        { provider: 'ENVIOS_PERROS', reason: 'PROVIDER_ERROR', details: { status: 422, message: 'El campo peso del paquete debe ser de al menos 1.' } },
        { provider: 'SKYDROPX', reason: 'PROVIDER_ERROR' },
      ] as never,
    })
    const wrapper = mountWorkspace(carrierOrder({ quote }))
    const rows = wrapper.findAll('[data-testid="order-unavailable"]')
    expect(rows[0]!.text()).toContain('Envíos Perros no disponible')
    expect(rows[0]!.text()).toContain('Respondió con un error.')
    expect(rows[0]!.get('[data-testid="order-unavailable-provider-message"]').text()).toContain('El campo peso del paquete debe ser de al menos 1.')
    expect(rows[1]!.find('[data-testid="order-unavailable-provider-message"]').exists()).toBe(false)
  })

  it('offers the colonia suggestions and applies the chosen one', async () => {
    const quote = makeQuote({
      unavailableProviders: [
        { provider: 'ENVIOS_PERROS', reason: 'NEIGHBORHOOD_NOT_RECOGNIZED', neighborhood: 'Axotla', suggestions: ['Axotla Pueblo', 'Florida'] },
      ],
    })
    const order = carrierOrder({ quote })
    const wrapper = mountWorkspace(order)
    const row = wrapper.get('[data-testid="order-unavailable"]')
    expect(row.text()).toContain('Envíos Perros no disponible')
    expect(row.text()).toContain('No reconoce la colonia «Axotla».')
    const chips = row.findAll('[data-testid="order-suggestion"]')
    expect(chips.map((c) => c.text())).toEqual(['Axotla Pueblo', 'Florida'])
    await chips[0]!.trigger('click')
    expect(order.correctNeighborhood).toHaveBeenCalledWith('Axotla Pueblo')
  })

  it('without permission to edit customers the suggestions are text only', () => {
    const quote = makeQuote({
      unavailableProviders: [
        { provider: 'ENVIOS_PERROS', reason: 'NEIGHBORHOOD_NOT_RECOGNIZED', neighborhood: 'Axotla', suggestions: ['Axotla Pueblo'] },
      ],
    })
    const wrapper = mountWorkspace(carrierOrder({ quote }), { canEditCustomerAddress: false })
    expect(wrapper.find('[data-testid="order-suggestion"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-unavailable"]').text()).toContain('Axotla Pueblo')
  })
})

describe('OrderWorkspace — NO_RATES (live quote, unverified Envíos Perros account)', () => {
  const unverified = 'Tu cuenta no está verificada, verifica tu identidad para seguir enviando.'
  const skydropxOnly = Array.from({ length: 10 }, (_, i) =>
    makeOption(`opt_${i + 1}`, { provider: 'SKYDROPX', carrier: `Carrier ${i + 1}`, recommended: i === 0 }),
  )

  function noRatesOrder() {
    const quote = makeQuote({
      options: skydropxOnly,
      unavailableProviders: [
        {
          provider: 'ENVIOS_PERROS',
          reason: 'NO_RATES',
          details: {
            rejections: [
              { service: 'Estafeta Terrestre', message: unverified },
              { service: 'J&T Estándar', message: unverified },
            ],
          },
        },
      ],
    })
    return carrierOrder({ quote, quotedAt: '2026-12-01T18:41:00.000Z', selectedOption: quote.options[0]! })
  }

  it('names the provider that returned no rates and lists the deduped rejections verbatim', () => {
    const wrapper = mountWorkspace(noRatesOrder())
    const row = wrapper.get('[data-testid="order-unavailable"]')
    expect(row.text()).toContain('Envíos Perros no devolvió tarifas')
    expect(row.text()).not.toContain('NO_RATES')
    const items = row.findAll('[data-testid="order-unavailable-rejection"]')
    expect(items.map((i) => i.text())).toEqual([`Estafeta Terrestre, J&T Estándar: ${unverified}`])
  })

  it('renders the unavailable block right below the rate rows, inside the table', () => {
    const wrapper = mountWorkspace(noRatesOrder())
    const table = wrapper.get('[data-testid="order-rates"]').element
    const last = table.lastElementChild as HTMLElement
    expect(last.dataset.testid).toBe('order-unavailable')
    // The rows live in the listbox; the unavailable block follows it (never inside the listbox).
    const listbox = last.previousElementSibling as HTMLElement
    expect(listbox.getAttribute('role')).toBe('listbox')
    expect((listbox.lastElementChild as HTMLElement).dataset.testid).toBe('order-rate-row')
  })

  it('counts options per provider and the providers without rates in the header', () => {
    const wrapper = mountWorkspace(noRatesOrder())
    expect(wrapper.text()).toContain('10 opciones de 1 proveedor · 1 sin tarifas')
  })

  it('without any option the header says how many providers had no rates', () => {
    const quote = makeQuote({
      options: [],
      unavailableProviders: [
        { provider: 'ENVIOS_PERROS', reason: 'NO_RATES', details: { rejections: [{ service: 'Estafeta', message: unverified }] } },
        { provider: 'SKYDROPX', reason: 'PROVIDER_TIMEOUT' },
      ],
    })
    const wrapper = mountWorkspace(carrierOrder({ quote, quotedAt: '2026-12-01T18:41:00.000Z', selectedOption: null, selectedOptionId: null }))
    expect(wrapper.text()).toContain('2 proveedores sin tarifas')
    expect(wrapper.findAll('[data-testid="order-unavailable"]')).toHaveLength(2)
  })

  it('the header without unavailable providers stays as before', () => {
    const wrapper = mountWorkspace(carrierOrder({ quotedAt: '2026-12-01T18:41:00.000Z' }))
    expect(wrapper.text()).toContain('3 opciones de 2 proveedores · cotizado')
    expect(wrapper.text()).not.toContain('sin tarifas')
  })
})

describe('OrderWorkspace — own route apoyo', () => {
  it('hides the apoyo row when the own-route credit is 0', () => {
    const quote = makeQuote({ ownRoute: { costCents: 15000, creditCents: 0, customerChargeCents: 15000 } })
    const wrapper = mountWorkspace(
      makeOrder({ method: 'OWN_ROUTE', fulfillment: { ...carrierFulfillment, deliveryMethod: 'OWN_ROUTE' }, quote, quoteStatus: 'ready' }),
    )
    const block = wrapper.get('[data-testid="order-own-route"]')
    expect(block.text()).toContain('Cargo de la zona')
    expect(block.text()).not.toContain('Apoyo de envío')
    expect(block.text()).not.toContain('−$0.00')
  })
})

describe('OrderWorkspace — quote problems', () => {
  it('PACKAGING_DATA_MISSING lists the products and missing fields', () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'CARRIER',
        fulfillment: carrierFulfillment,
        quoteStatus: 'error',
        quoteError: {
          status: 422,
          code: 'PACKAGING_DATA_MISSING',
          details: { items: [{ productId: 'p2', variantId: null, name: 'Arena aglomerante 10 kg', missing: ['weight', 'length'] }] },
          aborted: false,
        },
        quoteErrorMessage: 'Faltan datos de empaque: «Arena aglomerante 10 kg» (peso, largo).',
      }),
    )
    const problem = wrapper.get('[data-testid="order-quote-problem"]')
    expect(problem.text()).toContain('Faltan medidas o peso')
    expect(problem.text()).toContain('Arena aglomerante 10 kg')
    expect(problem.text()).toContain('peso, largo')
  })

  // ENVIOS-02: own route blocked by missing packaging data — a manager captures the package right
  // there with «Cambiar paquete» (the quote route takes the same package override for every method).
  it('offers «Cambiar paquete» to a manager when the own-route quote lacks packaging data', async () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'OWN_ROUTE',
        fulfillment: { ...carrierFulfillment, deliveryMethod: 'OWN_ROUTE' as const },
        quoteStatus: 'error',
        quoteError: {
          status: 422,
          code: 'PACKAGING_DATA_MISSING',
          details: { items: [{ productId: 'p2', variantId: null, name: 'Arena aglomerante 10 kg', missing: ['weight'] }] },
          aborted: false,
        },
        quoteErrorMessage: 'Faltan datos de empaque',
      }),
      { canAdjustCharge: true },
    )

    await wrapper.get('[data-testid="order-quote-change-package"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="order-package"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Cambiar paquete')
  })

  it('SALE_HAS_NO_ITEMS and the 503 have their own message and Reintentar', async () => {
    const order = makeOrder({
      method: 'CARRIER',
      fulfillment: carrierFulfillment,
      quoteStatus: 'error',
      quoteError: {
        status: 503,
        code: 'SHIPPING_QUOTE_UNAVAILABLE',
        details: { unavailableProviders: [{ provider: 'SKYDROPX', reason: 'PROVIDER_TIMEOUT' }, { provider: 'ENVIOS_PERROS', reason: 'PROVIDER_ERROR' }] },
        aborted: false,
      },
      quoteErrorMessage: 'Ningún proveedor respondió.',
    })
    const wrapper = mountWorkspace(order)
    const problem = wrapper.get('[data-testid="order-quote-problem"]')
    expect(problem.text()).toContain('Ningún proveedor respondió')
    expect(problem.text()).toContain('Skydropx: No respondió a tiempo.')
    expect(problem.text()).toContain('Envíos Perros: Respondió con un error.')
    await problem.get('[data-testid="order-quote-retry"]').trigger('click')
    expect(order.requote).toHaveBeenCalled()
  })
})

describe('OrderWorkspace — own route and store pickup', () => {
  it('own route shows the zone charge instead of carrier rates', () => {
    const quote = makeQuote()
    const wrapper = mountWorkspace(
      makeOrder({ method: 'OWN_ROUTE', fulfillment: { ...carrierFulfillment, deliveryMethod: 'OWN_ROUTE' }, quote, quoteStatus: 'ready' }),
    )
    expect(wrapper.find('[data-testid="order-rates"]').exists()).toBe(false)
    const own = wrapper.get('[data-testid="order-own-route"]')
    expect(own.text()).toContain('$150.00')
    expect(own.text()).toContain('−$120.00')
    expect(own.text()).toContain('$30.00')
  })

  it('store pickup asks no address and sends the informative «Recoger antes de» date', async () => {
    const order = makeOrder({
      method: 'STORE_PICKUP',
      fulfillment: { ...carrierFulfillment, deliveryMethod: 'STORE_PICKUP', fulfillmentMode: 'PICKUP', destination: null, zoneStatus: null, shippingAddressId: null },
    })
    const wrapper = mountWorkspace(order)
    expect(wrapper.find('[data-testid="order-address"]').exists()).toBe(false)
    // The system date field (UInputDate), never a native date input (S7 guard).
    const field = wrapper.findComponent({ name: 'InputDate' })
    expect(wrapper.find('[data-testid="order-pickup-by"]').exists()).toBe(true)
    expect(wrapper.find('input[type="date"]:not([aria-hidden="true"])').exists()).toBe(false)
    field.vm.$emit('update:modelValue', new CalendarDate(2026, 12, 8))
    await flushPromises()
    expect(order.setPickupBy).toHaveBeenCalledWith('2026-12-08')
    expect(wrapper.text()).toContain('no se cancela solo')
  })
})

// Slice 3 (handoff 36 §3, §5): contact (owner Q3), branch for store pickup, reopened order.
describe('OrderWorkspace — contact for the label (owner Q3)', () => {
  it('without customer email says the carrier will notify the store email', () => {
    const wrapper = mountWorkspace(carrierOrder({ contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: true } }))
    const contact = wrapper.get('[data-testid="order-contact"]')
    expect(contact.text()).toContain('El cliente no tiene correo; la paquetería avisará al correo de la tienda')
    expect(wrapper.find('[data-testid="order-contact-origin"]').exists()).toBe(false)
  })

  it('without the store email configured warns and links to Envíos → Origen', async () => {
    const wrapper = mountWorkspace(carrierOrder({ contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: false } }))
    const contact = wrapper.get('[data-testid="order-contact"]')
    expect(contact.text()).toContain('Envíos → Origen')
    await wrapper.get('[data-testid="order-contact-origin"]').trigger('click')
    expect(wrapper.emitted('open-shipping-origin')).toHaveLength(1)
  })

  it('with a customer email shows where the carrier will notify', () => {
    const wrapper = mountWorkspace(carrierOrder({ contact: { customerEmail: 'mariana@correo.mx', usesStoreEmail: false, storeEmailConfigured: false } }))
    expect(wrapper.get('[data-testid="order-contact"]').text()).toContain('mariana@correo.mx')
    expect(wrapper.find('[data-testid="order-contact-origin"]').exists()).toBe(false)
  })

  it('shows nothing about contact before the server reports it', () => {
    const wrapper = mountWorkspace(carrierOrder())
    expect(wrapper.find('[data-testid="order-contact"]').exists()).toBe(false)
  })
})

describe('OrderWorkspace — store pickup branch (pickupLocation)', () => {
  const pickupFulfillment = { ...carrierFulfillment, deliveryMethod: 'STORE_PICKUP' as const, fulfillmentMode: 'PICKUP' as const, destination: null, zoneStatus: null, shippingAddressId: null }

  it('shows the branch name, the formatted address and the hours summary', () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'STORE_PICKUP',
        fulfillment: pickupFulfillment,
        pickupLocation: {
          name: 'Sucursal Centro',
          address: { addressLine1: 'Av. Juárez 123', addressLine2: null, neighborhood: 'Centro', municipality: 'Cuauhtémoc', state: 'Ciudad de México', postalCode: '06000', formatted: 'Av. Juárez 123, Centro, Cuauhtémoc, Ciudad de México, C.P. 06000' },
          hours: { timeZone: 'America/Mexico_City', days: [], summary: 'Lunes a sábado: 09:00–18:00. Domingo: cerrado.' },
          location: null,
        },
      }),
    )
    const branch = wrapper.get('[data-testid="order-pickup-location"]')
    expect(branch.text()).toContain('Sucursal Centro')
    expect(branch.text()).toContain('Av. Juárez 123, Centro, Cuauhtémoc, Ciudad de México, C.P. 06000')
    expect(branch.text()).toContain('Lunes a sábado: 09:00–18:00. Domingo: cerrado.')
  })

  it('builds the address from its fields when there is no formatted text, and tolerates missing hours', () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'STORE_PICKUP',
        fulfillment: pickupFulfillment,
        pickupLocation: {
          name: 'Sucursal Norte',
          address: { addressLine1: 'Calle 5', addressLine2: null, neighborhood: 'Industrial', municipality: 'Monterrey', state: 'Nuevo León', postalCode: '64000', formatted: null },
          hours: null,
          location: null,
        },
      }),
    )
    const branch = wrapper.get('[data-testid="order-pickup-location"]')
    expect(branch.text()).toContain('Calle 5, Industrial, Monterrey, Nuevo León, C.P. 64000')
  })
})

describe('OrderWorkspace — reopened order (server selection, no quote yet)', () => {
  it('shows the chosen rate and offers «Volver a cotizar» to change it', async () => {
    const order = makeOrder({
      method: 'CARRIER',
      fulfillment: carrierFulfillment,
      restored: true,
      selectedOption: makeOption('opt_2', { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', customerChargeCents: 6000 }),
    })
    const wrapper = mountWorkspace(order)
    const chosen = wrapper.get('[data-testid="order-restored-rate"]')
    expect(chosen.text()).toContain('FedEx')
    expect(chosen.text()).toContain('Express')
    expect(chosen.text()).toContain('$60.00')
    await wrapper.get('[data-testid="order-requote"]').trigger('click')
    expect(order.requote).toHaveBeenCalled()
  })

  it('own route shows the restored zone charge', () => {
    const wrapper = mountWorkspace(
      makeOrder({
        method: 'OWN_ROUTE',
        fulfillment: { ...carrierFulfillment, deliveryMethod: 'OWN_ROUTE' },
        restored: true,
        ownRoute: { costCents: 15000, creditCents: 12000, customerChargeCents: 3000 },
      }),
    )
    expect(wrapper.get('[data-testid="order-own-route"]').text()).toContain('$30.00')
  })
})
