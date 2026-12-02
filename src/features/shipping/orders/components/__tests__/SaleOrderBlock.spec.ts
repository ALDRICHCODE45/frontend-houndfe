// T4b (S3, S6, S11): the «Pedido» block of the sale detail (design 05, without labels).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleOrderBlock from '../SaleOrderBlock.vue'

vi.useFakeTimers({ toFake: ['Date'] })

const perms = vi.hoisted(() => ({ createShipment: false, updateSale: false }))
vi.mock('@/features/shipping/pos-order/composables/usePosOrderPermissions', async () => {
  const { computed } = await import('vue')
  return {
    usePosOrderPermissions: () => ({
      canUseOrders: computed(() => perms.updateSale),
      canAdjustCharge: computed(() => false),
      canReadShipment: computed(() => true),
      canEditCustomerAddress: computed(() => false),
      canCreateShipment: computed(() => perms.createShipment),
      canManageShipment: computed(() => false),
    }),
  }
})
const docs = vi.hoisted(() => ({ downloadLabel: vi.fn(), downloadPolicy: vi.fn() }))
vi.mock('../../composables/useShipmentDocuments', async () => {
  const { ref } = await import('vue')
  return { useShipmentDocuments: () => ({ ...docs, downloading: ref(null) }) }
})
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()),
  useToast: () => ({ add: vi.fn() }),
}))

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
    global: {
      stubs: {
        OrderHandoverDialog: { props: ['open', 'saleId', 'openDebtCents'], template: '<div data-testid="handover-dialog-stub" :data-open="String(open)" :data-debt="openDebtCents" />' },
        LabelPurchaseDialog: { props: ['open', 'sale', 'canReselect'], emits: ['collect-balance', 'reselect', 'reconcile'], template: '<div data-testid="purchase-dialog-stub" :data-open="String(open)" :data-reselect="String(!!canReselect)"><button data-testid="stub-collect" @click="$emit(\'collect-balance\')" /><button data-testid="stub-reselect" @click="$emit(\'reselect\')" /><button data-testid="stub-reconcile" @click="$emit(\'reconcile\')" /></div>' },
        ShipmentReconcileDialog: { props: ['open', 'shipment'], template: '<div data-testid="reconcile-dialog-stub" :data-open="String(open)" :data-shipment="shipment && shipment.id" />' },
        LabelReprintDialog: { props: ['open', 'shipment'], template: '<div data-testid="reprint-dialog-stub" :data-open="String(open)" :data-shipment="shipment && shipment.id" />' },
        OrderReselectDialog: { props: ['open', 'sale'], template: '<div data-testid="reselect-dialog-stub" :data-open="String(open)" />' },
      },
    },
  })
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-01T18:00:00Z'))
  perms.createShipment = false
  perms.updateSale = false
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

// ─── T5 (S4, S9, S10, S11): labels inside the order block (handoff 37) ─────────

const purchasedShipment = {
  id: 'shp-1', saleId: 'sale-1', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Terrestre',
  trackingNumber: '0010000000112720015435', trackingUrl: null, status: 'PURCHASED', labelFormat: 'thermal_4x6', labelAvailable: true,
  quotedCostCents: 17680, costCents: 15000,
  insurance: { declaredValueCents: 150000, costCents: 2500, policyNumber: 'POL-123456', policyAvailable: true },
  failure: null, reconciliation: null, lastEvent: { status: 'PURCHASED', description: 'Guía generada', occurredAt: '2026-12-01T18:30:00Z' },
  labelUrl: '/shipments/shp-1/label', insurancePolicyUrl: '/shipments/shp-1/insurance-policy', events: [], purchasedAt: '2026-12-01T18:30:00Z', createdAt: '2026-12-01T18:29:00Z',
}

describe('SaleOrderBlock — labels', () => {
  it('regression: a carrier order without shipments renders as before (Sin guía, no shipment panel)', () => {
    const wrapper = mountBlock({ sale: sale(carrierOrder, { debtCents: 0 }) })
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Sin guía')
    expect(wrapper.find('[data-testid="order-shipment"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-action-buy_label"]').exists()).toBe(false)
  })

  it('«Generar guía» (buy_label) opens the purchase dialog; its «Cobrar saldo» reuses the collect flow', async () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, actions: ['buy_label'] }, { debtCents: 0 }) })
    const button = wrapper.get('[data-testid="order-action-buy_label"]')
    expect(button.text()).toBe('Generar guía')
    await button.trigger('click')
    expect(wrapper.get('[data-testid="purchase-dialog-stub"]').attributes('data-open')).toBe('true')
    await wrapper.get('[data-testid="stub-collect"]').trigger('click')
    expect(wrapper.emitted('collect-balance')).toHaveLength(1)
  })

  it('an active label shows carrier + tracking, «Descargar guía», «Reimprimir» and the policy', async () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [purchasedShipment], actions: ['reprint_label'] }, { debtCents: 0 }) })
    const panel = wrapper.get('[data-testid="order-shipment"]').text()
    expect(panel).toContain('Estafeta Terrestre')
    expect(panel).toContain('Envíos Perros · 0010000000112720015435')
    expect(panel).toContain('Guía activa')
    expect(panel).toContain('Térmica 4 × 6')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Guía activa')

    docs.downloadLabel.mockResolvedValue({ ok: true })
    await wrapper.get('[data-testid="shipment-download-label"]').trigger('click')
    expect(docs.downloadLabel).toHaveBeenCalledWith('shp-1')

    await wrapper.get('[data-testid="shipment-reprint"]').trigger('click')
    expect(wrapper.get('[data-testid="reprint-dialog-stub"]').attributes('data-open')).toBe('true')

    docs.downloadPolicy.mockResolvedValue({ ok: true })
    await wrapper.get('[data-testid="shipment-download-policy"]').trigger('click')
    expect(docs.downloadPolicy).toHaveBeenCalledWith('shp-1')
  })

  it('without reprint_label there is no download button', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [purchasedShipment], actions: [] }, { debtCents: 0 }) })
    expect(wrapper.find('[data-testid="shipment-download-label"]').exists()).toBe(false)
  })

  it('an uncertain purchase warns everyone; «Conciliar» only with the backend reconcile action', async () => {
    const unknown = { ...purchasedShipment, status: 'PURCHASE_UNKNOWN', trackingNumber: null, labelAvailable: false, insurance: null }
    const cashier = mountBlock({ sale: sale({ ...carrierOrder, shipments: [unknown], actions: [] }, { debtCents: 0 }) })
    expect(cashier.get('[data-testid="order-shipment-unknown"]').text()).toContain('Resultado incierto: un gerente debe conciliar')
    expect(cashier.get('[data-testid="order-shipment-unknown"]').text()).toContain(
      'No pudimos confirmar si la guía se generó. No la vuelvas a generar: la estamos verificando.',
    )
    expect(cashier.find('[data-testid="shipment-reconcile"]').exists()).toBe(false)
    expect(cashier.get('[data-testid="order-delivery-status"]').text()).toContain('Resultado incierto')

    const manager = mountBlock({ sale: sale({ ...carrierOrder, shipments: [unknown], actions: ['reconcile'] }, { debtCents: 0 }) })
    await manager.get('[data-testid="shipment-reconcile"]').trigger('click')
    const dialog = manager.get('[data-testid="reconcile-dialog-stub"]')
    expect(dialog.attributes('data-open')).toBe('true')
    expect(dialog.attributes('data-shipment')).toBe('shp-1')
  })

  it('«Conciliar» from the purchase dialog (after a 202) opens the reconcile dialog', async () => {
    const unknown = { ...purchasedShipment, status: 'PURCHASE_UNKNOWN', trackingNumber: null, labelAvailable: false, insurance: null }
    const props = reactive<Record<string, unknown>>({ sale: sale({ ...carrierOrder, shipments: [], actions: ['buy_label'] }, { debtCents: 0 }) })
    const manager = mountBlock(props)
    await manager.get('[data-testid="order-action-buy_label"]').trigger('click')
    // The purchase answered 202: the refreshed sale carries the uncertain shipment and `reconcile`.
    props.sale = sale({ ...carrierOrder, shipments: [unknown], actions: ['reconcile'] }, { debtCents: 0 })
    await nextTick()
    await manager.get('[data-testid="stub-reconcile"]').trigger('click')
    expect(manager.get('[data-testid="reconcile-dialog-stub"]').attributes('data-open')).toBe('true')
  })

  it('a failed last purchase is shown as history and the order can buy again', () => {
    const failed = { ...purchasedShipment, status: 'FAILED', trackingNumber: null, insurance: null, failure: { code: 'PROVIDER_VALIDATION', message: 'El nombre es muy largo' } }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [failed], actions: ['buy_label'] }, { debtCents: 0 }) })
    expect(wrapper.get('[data-testid="order-shipment-failed"]').text()).toContain('El nombre es muy largo')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Sin guía')
    expect(wrapper.find('[data-testid="order-action-buy_label"]').exists()).toBe(true)
  })

  it('«Cambiar tarifa» appears on a charged carrier order without active label only with create:Shipment + update:Sale', async () => {
    const none = mountBlock({ sale: sale(carrierOrder, { debtCents: 0 }) })
    expect(none.find('[data-testid="order-action-reselect"]').exists()).toBe(false)

    perms.createShipment = true
    perms.updateSale = true
    const allowed = mountBlock({ sale: sale(carrierOrder, { debtCents: 0 }) })
    await allowed.get('[data-testid="order-action-reselect"]').trigger('click')
    expect(allowed.get('[data-testid="reselect-dialog-stub"]').attributes('data-open')).toBe('true')

    const withLabel = mountBlock({ sale: sale({ ...carrierOrder, shipments: [purchasedShipment] }, { debtCents: 0 }) })
    expect(withLabel.find('[data-testid="order-action-reselect"]').exists()).toBe(false)
  })

  it('shows an option change in the adjustments history', () => {
    const shipping = {
      ...carrierOrder.shipping,
      adjustments: [{ kind: 'OPTION_CHANGE', previousCents: 8000, newCents: 8000, reason: 'La tarifa ya no se ofrece', userId: 'u', userName: 'Gerente Laura', createdAt: '2026-12-02T10:00:00Z' }],
    }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping }, { debtCents: 0 }) })
    const charges = wrapper.get('[data-testid="order-charges"]').text()
    expect(charges).toContain('Cambio de tarifa')
    expect(charges).toContain('La tarifa ya no se ofrece')
  })
})
