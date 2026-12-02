// T4b (S3, S6, S11): the «Pedido» block of the sale detail (design 05, without labels).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleOrderBlock from '../SaleOrderBlock.vue'

vi.useFakeTimers({ toFake: ['Date'] })

const pickupOrder = {
  deliveryMethod: 'STORE_PICKUP',
  pickupBy: '2026-11-28',
  shippingAddressId: null,
  contact: { customerEmail: 'ana@example.invalid', usesStoreEmail: false, storeEmailConfigured: true },
  pickupLocation: {
    name: 'Sucursal Centro',
    address: { formatted: 'Av. Juárez 123, Centro, Cuauhtémoc, Ciudad de México, C.P. 06000' },
    hours: { summary: 'Lunes a sábado: 09:00–18:00. Domingo: cerrado.' },
    location: null,
  },
  shipping: null,
  shipments: [],
  actions: ['handover', 'collect_balance'],
}

const carrierOrder = {
  deliveryMethod: 'CARRIER',
  pickupBy: null,
  shippingAddressId: 'addr-1',
  contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: false },
  pickupLocation: null,
  shipping: {
    quoteId: 'q-1',
    quoteExpiresAt: '2026-12-02T20:00:00Z',
    selectedOptionId: 'opt_1',
    provider: 'ENVIOS_PERROS',
    carrier: 'Estafeta',
    service: 'Terrestre',
    etaDays: 3,
    costCents: 17680,
    creditCents: 12000,
    insuranceCostCents: 4500,
    insuranceChargedToCustomer: true,
    computedChargeCents: 10180,
    chargeCents: 8000,
    adjustments: [
      { kind: 'CHARGE', previousCents: 10180, newCents: 8000, reason: 'Cliente frecuente', userId: 'u-9', userName: 'Gerente Laura', createdAt: '2026-12-01T18:00:00Z' },
    ],
  },
  shipments: [],
  actions: ['collect_balance'],
}

function sale(order: unknown, extra: Record<string, unknown> = {}) {
  return {
    id: 'sale-1',
    status: 'CONFIRMED',
    deliveryStatus: 'PENDING',
    debtCents: 152600,
    totalCents: 200000,
    shippingChargeCents: 8000,
    customer: { id: 'c-1', name: 'Mariana López' },
    shippingAddress: {
      id: 'addr-1', street: 'Av. Universidad', exteriorNumber: '1450', interiorNumber: '3B', zipCode: '01030',
      neighborhood: 'Axotla', municipality: 'Álvaro Obregón', city: null, state: 'CDMX', label: null,
    },
    order,
    ...extra,
  }
}

function mountBlock(props: Record<string, unknown>) {
  return mountWithUApp(SaleOrderBlock, {
    props,
    global: { stubs: { OrderHandoverDialog: { props: ['open', 'saleId', 'openDebtCents'], template: '<div data-testid="handover-dialog-stub" :data-open="String(open)" :data-debt="openDebtCents" />' } } },
  })
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-01T18:00:00Z'))
})
afterEach(() => {
  vi.clearAllMocks()
})

describe('SaleOrderBlock — store pickup', () => {
  it('shows the method, the pickup location (name, address, hours) and the delivery status', () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder) })
    const text = wrapper.text()
    expect(text).toContain('Pedido')
    expect(text).toContain('Recoger en tienda')
    expect(text).toContain('Sucursal Centro')
    expect(text).toContain('Av. Juárez 123, Centro')
    expect(text).toContain('Lunes a sábado: 09:00–18:00')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Por entregar')
  })

  it('highlights an overdue pickup date, says it is informative and never cancels', () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder) })
    const pickup = wrapper.get('[data-testid="order-pickup-by"]')
    expect(pickup.text()).toContain('28 nov')
    expect(wrapper.get('[data-testid="order-pickup-overdue"]').text()).toContain('Vencido hace 3 días')
    expect(wrapper.text()).toContain('no se cancela solo')
  })

  it('does not flag a future pickup date', () => {
    const wrapper = mountBlock({ sale: sale({ ...pickupOrder, pickupBy: '2026-12-10' }) })
    expect(wrapper.find('[data-testid="order-pickup-overdue"]').exists()).toBe(false)
  })

  it('renders the backend actions: «Entregar pedido» opens the handover dialog with the open debt', async () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder) })
    expect(wrapper.get('[data-testid="handover-dialog-stub"]').attributes('data-open')).toBe('false')

    await wrapper.get('[data-testid="order-action-handover"]').trigger('click')

    const dialog = wrapper.get('[data-testid="handover-dialog-stub"]')
    expect(dialog.attributes('data-open')).toBe('true')
    expect(dialog.attributes('data-debt')).toBe('152600')
  })

  it('«Cobrar saldo» asks the page to open the existing payment sheet', async () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder) })
    await wrapper.get('[data-testid="order-action-collect_balance"]').trigger('click')
    expect(wrapper.emitted('collect-balance')).toHaveLength(1)
  })

  it('shows no action buttons when the backend sends none', () => {
    const wrapper = mountBlock({ sale: sale({ ...pickupOrder, actions: [] }, { deliveryStatus: 'DELIVERED', debtCents: 0 }) })
    expect(wrapper.find('[data-testid^="order-action-"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Entregado')
  })
})

describe('SaleOrderBlock — carrier', () => {
  it('shows the ship-to address, the chosen rate and the charge breakdown with the manager adjustment', () => {
    const wrapper = mountBlock({ sale: sale(carrierOrder, { debtCents: 0 }) })
    const text = wrapper.text()
    expect(text).toContain('Paquetería')
    expect(text).toContain('Av. Universidad #1450 Int. 3B')
    expect(text).toContain('Estafeta Terrestre')
    expect(text).toContain('Envíos Perros')
    expect(text).toContain('3 días')

    const charges = wrapper.get('[data-testid="order-charges"]').text()
    expect(charges).toContain('Costo del envío')
    expect(charges).toContain('$176.80')
    expect(charges).toContain('Apoyo de envío')
    expect(charges).toContain('−$120.00')
    expect(charges).toContain('Seguro')
    expect(charges).toContain('$45.00')
    expect(charges).toContain('cobrado al cliente')
    expect(charges).toContain('Ajuste')
    expect(charges).toContain('$101.80')
    expect(charges).toContain('Cliente frecuente')
    expect(charges).toContain('Gerente Laura')
    expect(charges).toContain('Cobrado al cliente por envío')
    expect(charges).toContain('$80.00')
    // No handover on a carrier order; only what the backend sent.
    expect(wrapper.find('[data-testid="order-action-handover"]').exists()).toBe(false)
  })

  it('warns when the label will carry the store email and the origin has none', () => {
    const wrapper = mountBlock({ sale: sale(carrierOrder) })
    const contact = wrapper.get('[data-testid="order-contact"]').text()
    expect(contact).toContain('Sin correo del cliente')
    expect(contact).toContain('Envíos → Origen')
  })

  it('shows the customer email when there is one', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, contact: { customerEmail: 'ana@example.invalid', usesStoreEmail: false, storeEmailConfigured: false } }) })
    expect(wrapper.get('[data-testid="order-contact"]').text()).toContain('ana@example.invalid')
  })

  it('hides a zero apoyo row', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, creditCents: 0, adjustments: [] } }) })
    expect(wrapper.get('[data-testid="order-charges"]').text()).not.toContain('Apoyo de envío')
  })
})

describe('SaleOrderBlock — own route', () => {
  it('names the own route instead of a carrier', () => {
    const wrapper = mountBlock({
      sale: sale({
        ...carrierOrder,
        deliveryMethod: 'OWN_ROUTE',
        shipping: { ...carrierOrder.shipping, selectedOptionId: 'own_route', provider: null, carrier: null, service: null, etaDays: null, insuranceCostCents: null, insuranceChargedToCustomer: null, adjustments: [] },
      }),
    })
    expect(wrapper.text()).toContain('Reparto propio')
    expect(wrapper.get('[data-testid="order-charges"]').text()).not.toContain('Seguro')
  })
})
