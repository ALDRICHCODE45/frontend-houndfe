// T4b (S3, S6, S11): the «Pedido» block of the sale detail (design 05, without labels).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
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
const tracking = vi.hoisted(() => ({
  refresh: vi.fn(),
  seconds: { value: 0 },
  refreshedAt: null as string | null,
}))
vi.mock('../../composables/useTrackingRefresh', async () => {
  const { ref } = await import('vue')
  const seconds = ref(0)
  tracking.seconds = seconds
  return {
    useTrackingRefresh: () => ({
      refresh: tracking.refresh,
      secondsLeft: () => seconds.value,
      cooldownText: () => (seconds.value > 0 ? `Podrás actualizar en ${seconds.value} s` : null),
      isRefreshing: () => false,
      refreshedAt: () => tracking.refreshedAt,
    }),
  }
})
const labelPending = vi.hoisted(() => ({ calls: [] as Array<{ saleId: unknown; active: unknown }> }))
vi.mock('../../composables/useLabelPendingRefresh', async () => {
  const { toValue } = await import('vue')
  return {
    LABEL_PENDING_REFRESH_MS: 60_000,
    useLabelPendingRefresh: (saleId: unknown, active: unknown) => {
      labelPending.calls.push({ saleId: toValue(saleId as never), active: toValue(active as never) })
    },
  }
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
        OrderHandoverDialog: { props: ['open', 'saleId', 'openDebtCents', 'title'], template: '<div data-testid="handover-dialog-stub" :data-open="String(open)" :data-debt="openDebtCents" :data-title="title" />' },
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
  tracking.seconds.value = 0
  tracking.refreshedAt = null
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

  it('live audit L7: titles the handover dialog with the full folio and the customer', () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder, { folio: 'A-202612-000037' }) })
    expect(wrapper.get('[data-testid="handover-dialog-stub"]').attributes('data-title')).toBe('Venta A-202612-000037 · Mariana López')
  })

  it('live audit L7: without folio or customer the title degrades to «Venta»', () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder, { folio: null, customer: null }) })
    expect(wrapper.get('[data-testid="handover-dialog-stub"]').attributes('data-title')).toBe('Venta')
  })

  it('live audit M4: with a stock shortage «Entregar pedido» is outline, explains why and stays usable', async () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder, { hasStockShortage: true }) })
    const button = wrapper.get('[data-testid="order-action-handover"]')
    expect(button.classes()).not.toContain('hf-primary-control')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(wrapper.get('[data-testid="order-handover-shortage"]').text()).toBe('Falta stock: vuelve a apartarlo antes de entregar.')
    // No other solid primary takes its place in the bar.
    expect(wrapper.get('[data-testid="order-action-collect_balance"]').classes()).not.toContain('hf-primary-control')

    await button.trigger('click')
    expect(wrapper.get('[data-testid="handover-dialog-stub"]').attributes('data-open')).toBe('true')
  })

  it('live audit M4: without a shortage «Entregar pedido» stays the primary and no reason shows', () => {
    const wrapper = mountBlock({ sale: sale(pickupOrder, { hasStockShortage: false }) })
    expect(wrapper.get('[data-testid="order-action-handover"]').classes()).toContain('hf-primary-control')
    expect(wrapper.find('[data-testid="order-handover-shortage"]').exists()).toBe(false)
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
    // ENVIOS-09: the adjustment shows the shipping part; the insurance charged on top is named apart.
    expect(charges).toContain('Envío $56.80 → $35.00 (+ $45.00 de seguro)')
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

// Shipping support T3 (handoff 41 §3–§4): the support snapshot and preset adjustments.
describe('SaleOrderBlock — apoyo de envío', () => {
  const support = {
    policyVersion: 2,
    breakdown: [
      { type: 'PER_PIECE', amountCents: 24000, applies: true },
      { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
    ],
    winningRule: 'PER_PIECE',
    cappedBy: 'COST',
    freeShippingRemainingCents: 30000,
  }

  it('names the winning rule, the cap and explains it under «Por qué»', async () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, support, adjustments: [] } }) })
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Apoyo · Por pieza')
    expect(charges.text()).toContain('−$120.00')
    expect(charges.text()).not.toContain('Apoyo de envío')
    expect(charges.get('[data-testid="support-cap"]').text()).toContain('limitado al costo del envío')
    await charges.get('[data-testid="support-why-toggle"]').trigger('click')
    const rows = charges.findAll('[data-testid="support-why-rule"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Gana')
    expect(rows[1]!.text()).toContain('Envío gratis por total del pedido')
    // The sale is done: no upsell on the detail.
    expect(wrapper.find('[data-testid="support-upsell"]').exists()).toBe(false)
  })

  it('says «Sin apoyo» when no rule gave anything', () => {
    const none = { ...support, winningRule: null, cappedBy: null, breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: false }] }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, creditCents: 0, support: none, adjustments: [] } }) })
    expect(wrapper.get('[data-testid="support-none"]').text()).toContain('Sin apoyo')
  })

  it('a malformed support block falls back to the plain apoyo row instead of hiding the order', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, support: 'broken' } }) })
    expect(wrapper.get('[data-testid="order-charges"]').text()).toContain('Apoyo de envío')
  })

  it('labels a preset adjustment with its preset', () => {
    const adjustments = [
      { kind: 'CHARGE', previousCents: 10180, newCents: 4500, reason: 'Compensación', userId: 'u-9', userName: 'Gerente Laura', createdAt: '2026-12-01T18:00:00Z', preset: 'FREE', value: null },
      { kind: 'CHARGE', previousCents: 4500, newCents: 13340, reason: 'Medio apoyo', userId: 'u-9', userName: 'Gerente Laura', createdAt: '2026-12-01T18:10:00Z', preset: 'PERCENT', value: 50 },
    ]
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, adjustments } }) })
    const rows = wrapper.findAll('[data-testid="order-adjustment"]')
    expect(rows[0]!.text()).toContain('Ajuste del cobro · Envío gratis')
    expect(rows[0]!.text()).toContain('Envío $56.80 → $0.00 (+ $45.00 de seguro)')
    expect(rows[1]!.text()).toContain('Ajuste del cobro · 50 % de apoyo')
  })
})

// Audit ENVIOS-09: with a manager adjustment the policy apoyo was shown as if it were the one applied,
// and the total row hid that it includes the insurance.
describe('SaleOrderBlock — applied apoyo after an adjustment (ENVIOS-09)', () => {
  it('shows the apoyo actually given (cost − shipping charged) and marks the policy one as replaced', () => {
    const wrapper = mountBlock({ sale: sale(carrierOrder) })
    const charges = wrapper.get('[data-testid="order-charges"]')
    // cost 176.80 − shipping charged (80.00 − 45.00 insurance) = 141.80
    expect(charges.get('[data-testid="support-applied"]').text()).toContain('Apoyo aplicado')
    expect(charges.get('[data-testid="support-applied"]').text()).toContain('−$141.80')
    expect(charges.text()).toContain('según la política')
    expect(charges.text()).toContain('Cobrado al cliente por envío y seguro')
  })

  it('without an adjustment there is no «Apoyo aplicado» row: the policy apoyo is the applied one', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, chargeCents: 10180, adjustments: [] } }) })
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.find('[data-testid="support-applied"]').exists()).toBe(false)
    expect(charges.text()).not.toContain('según la política')
  })

  it('insurance absorbed by the store: the total row says only «envío»', () => {
    const wrapper = mountBlock({
      sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, insuranceChargedToCustomer: false, computedChargeCents: 5680, chargeCents: 3500, adjustments: [] } }),
    })
    const charges = wrapper.get('[data-testid="order-charges"]').text()
    expect(charges).toContain('Cobrado al cliente por envío')
    expect(charges).not.toContain('envío y seguro')
    expect(wrapper.get('[data-testid="support-applied"]').text()).toContain('−$141.80')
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
    expect(panel).toContain('Guía generada')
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

  // T9 (handoff 37 §5): a FAILED label carries the provider reason in failure.message.
  it('a failed last purchase: «La paquetería no generó la guía», the provider text verbatim, not charged, and the order can buy again', async () => {
    const message = 'No hay servicios disponibles para esta paquetería. Elige otra para continuar.'
    const failed = {
      ...purchasedShipment, provider: 'SKYDROPX', status: 'FAILED', trackingNumber: null, insurance: null,
      failure: { code: 'RECONCILED_NOT_PURCHASED', message, at: '2026-12-02T10:00:00Z' },
    }
    perms.createShipment = true
    perms.updateSale = true
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [failed], actions: ['buy_label'] }, { debtCents: 0 }) })
    const panel = wrapper.get('[data-testid="order-shipment-failed"]')
    expect(panel.text()).toContain('La paquetería no generó la guía')
    expect(wrapper.get('[data-testid="order-shipment-failed-reason"]').text()).toBe(`«${message}»`)
    // Older data without failure.providerPaymentStatus: the prudent text (L37), never «No se cobró».
    expect(wrapper.get('[data-testid="order-shipment-failed-charge"]').text()).toBe('Si el proveedor cobró, el monto vuelve a su saldo. Puedes elegir otra tarifa.')
    expect(panel.text()).not.toContain('No se cobró')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Sin guía')

    // The panel owns «Generar guía» / «Cambiar tarifa» (no duplicate in the action bar).
    expect(wrapper.find('[data-testid="order-action-buy_label"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="order-action-reselect"]').exists()).toBe(false)
    await wrapper.get('[data-testid="shipment-failed-buy-label"]').trigger('click')
    expect(wrapper.get('[data-testid="purchase-dialog-stub"]').attributes('data-open')).toBe('true')
    await wrapper.get('[data-testid="shipment-failed-reselect"]').trigger('click')
    expect(wrapper.get('[data-testid="reselect-dialog-stub"]').attributes('data-open')).toBe('true')
  })

  // L37 + handoff 37 §5: FAILED does not guarantee no charge. A Skydropx FAILED with
  // providerPaymentStatus null may still have been charged (backend edge case): only Envíos Perros
  // with null may say «No se cobró».
  const PRUDENT = 'Si el proveedor cobró, el monto vuelve a su saldo. Puedes elegir otra tarifa.'
  it.each([
    ['absent', 'SKYDROPX', undefined, PRUDENT, false],
    ['absent', 'ENVIOS_PERROS', undefined, PRUDENT, false],
    ['null', 'SKYDROPX', null, PRUDENT, false],
    ['null', 'ENVIOS_PERROS', null, 'No se cobró. Puedes elegir otra tarifa.', true],
    ['refunded', 'SKYDROPX', 'refunded', 'Skydropx reembolsó el cobro. Puedes elegir otra tarifa.', false],
    ['refunded', 'ENVIOS_PERROS', 'refunded', 'Envíos Perros reembolsó el cobro. Puedes elegir otra tarifa.', false],
    ['paid', 'SKYDROPX', 'paid', 'Reembolso pendiente en Skydropx: se actualiza solo. Puedes elegir otra tarifa.', false],
  ])('a failed purchase with providerPaymentStatus %s (%s) says whether the provider charged', (_case, provider, providerPaymentStatus, copy, saysNotCharged) => {
    const failure: Record<string, unknown> = { code: 'PROVIDER_ERROR', message: 'Sin servicios', at: null }
    if (providerPaymentStatus !== undefined) failure.providerPaymentStatus = providerPaymentStatus
    const failed = { ...purchasedShipment, provider, status: 'FAILED', trackingNumber: null, insurance: null, failure }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [failed], actions: [] }, { debtCents: 0 }) })
    expect(wrapper.get('[data-testid="order-shipment-failed-charge"]').text()).toBe(copy)
    // Only an explicit `null` may claim «No se cobró».
    expect(wrapper.get('[data-testid="order-shipment-failed"]').text().includes('No se cobró')).toBe(saysNotCharged)
  })

  it('a failed purchase without provider text keeps a Spanish reason; buttons only per actions / permissions', () => {
    const long = 'x'.repeat(400)
    const failed = { ...purchasedShipment, status: 'FAILED', trackingNumber: null, insurance: null, failure: { code: 'PROVIDER_VALIDATION', message: long } }
    const capped = mountBlock({ sale: sale({ ...carrierOrder, shipments: [failed], actions: [] }, { debtCents: 0 }) })
    expect(capped.get('[data-testid="order-shipment-failed-reason"]').text()).toBe(`«${'x'.repeat(300)}»`)
    expect(capped.find('[data-testid="shipment-failed-buy-label"]').exists()).toBe(false)
    expect(capped.find('[data-testid="shipment-failed-reselect"]').exists()).toBe(false)

    const manual = { ...failed, failure: { code: 'RECONCILED_NOT_PURCHASED', message: null } }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [manual], actions: ['buy_label'] }, { debtCents: 0 }) })
    expect(wrapper.get('[data-testid="order-shipment-failed"]').text()).toContain('Un gerente concilió la última compra: la guía no se compró.')
    expect(wrapper.find('[data-testid="order-shipment-failed-reason"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="shipment-failed-buy-label"]').exists()).toBe(true)
  })

  // T9 (handoff 37 §2.1.1, L35): Skydropx bought and charged the label and is still generating it.
  it('LABEL_PENDING reads «Generando guía en Skydropx…» (info, spinner), never «Resultado incierto»; refreshes the sale', () => {
    const pending = {
      ...purchasedShipment, provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', status: 'PURCHASE_UNKNOWN', pendingReason: 'LABEL_PENDING',
      trackingNumber: null, labelAvailable: false, insurance: null, lastTrackedAt: '2026-12-01T17:57:00Z',
    }
    labelPending.calls = []
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipping: { ...carrierOrder.shipping, provider: 'SKYDROPX' }, shipments: [pending], actions: [] }, { debtCents: 0 }) })
    const panel = wrapper.get('[data-testid="order-shipment-label-pending"]')
    expect(panel.attributes('data-tone')).toBe('info')
    expect(panel.text()).toContain('Generando guía en Skydropx…')
    expect(panel.text()).toContain('Ya está pagada')
    expect(panel.text()).toContain('cada pocos minutos')
    expect(panel.text()).toContain('PDF')
    expect(panel.text()).toContain('hace 3 min')
    expect(panel.find('.animate-spin').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Resultado incierto')
    expect(wrapper.find('[data-testid="order-shipment-unknown"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Generando guía')
    expect(labelPending.calls[labelPending.calls.length - 1]).toEqual({ saleId: 'sale-1', active: true })
  })

  it('LABEL_PENDING with the backend reconcile action: «Conciliar» is only a secondary action', async () => {
    const pending = { ...purchasedShipment, provider: 'SKYDROPX', status: 'PURCHASE_UNKNOWN', pendingReason: 'LABEL_PENDING', trackingNumber: null, insurance: null }
    const manager = mountBlock({ sale: sale({ ...carrierOrder, shipments: [pending], actions: ['reconcile'] }, { debtCents: 0 }) })
    const button = manager.get('[data-testid="shipment-reconcile"]')
    expect(button.classes()).not.toContain('hf-primary-control')
    await button.trigger('click')
    expect(manager.get('[data-testid="reconcile-dialog-stub"]').attributes('data-open')).toBe('true')
  })

  // L42: EP went CANCEL_REQUESTED → CANCELLED by the poller 55 s later; the open screen must follow.
  it('CANCEL_REQUESTED refreshes the sale every 60 s (same refetch as LABEL_PENDING); CANCELLED stops it', () => {
    const requested = {
      ...purchasedShipment, status: 'CANCEL_REQUESTED', refund: { status: 'PENDING', refundedCents: null },
      cancellation: { reason: 'Cliente canceló', userId: 'u', requestedAt: '2026-12-01T18:00:00Z', cancelledAt: null },
    }
    labelPending.calls = []
    mountBlock({ sale: sale({ ...carrierOrder, shipments: [requested], actions: ['refresh_tracking'] }, { debtCents: 0 }) })
    expect(labelPending.calls[labelPending.calls.length - 1]).toEqual({ saleId: 'sale-1', active: true })

    labelPending.calls = []
    mountBlock({ sale: sale({ ...carrierOrder, shipments: [{ ...requested, status: 'CANCELLED' }], actions: [] }, { debtCents: 0 }) })
    expect(labelPending.calls[labelPending.calls.length - 1]).toEqual({ saleId: 'sale-1', active: false })
  })

  it('regression: a real uncertain purchase does not poll the sale', () => {
    const unknown = { ...purchasedShipment, status: 'PURCHASE_UNKNOWN', trackingNumber: null, labelAvailable: false, insurance: null }
    labelPending.calls = []
    mountBlock({ sale: sale({ ...carrierOrder, shipments: [unknown], actions: [] }, { debtCents: 0 }) })
    expect(labelPending.calls[labelPending.calls.length - 1]).toEqual({ saleId: 'sale-1', active: false })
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

// ─── T6 (S4, S11): tracking inside the order block (handoff 38) ─────────────────

const movingShipment = {
  ...purchasedShipment,
  status: 'IN_TRANSIT',
  lastEvent: { status: 'IN_TRANSIT', description: 'Llegó al centro de distribución', occurredAt: '2026-12-01T15:12:00Z' },
  events: [
    { status: 'PURCHASED', description: 'Guía generada', location: null, occurredAt: '2026-11-30T23:12:00Z', source: 'SYSTEM' },
    { status: 'IN_TRANSIT', description: 'Llegó al centro de distribución', location: 'Querétaro, QRO', occurredAt: '2026-12-01T15:12:00Z', source: 'POLL' },
    { status: 'IN_TRANSIT', description: 'Recolectado', location: 'Coyoacán, CDMX', occurredAt: '2026-12-01T00:40:00Z', source: 'WEBHOOK' },
  ],
}

describe('SaleOrderBlock — tracking', () => {
  it('shows the timeline newest first with status, description, location and Mexico City time', () => {
    const wrapper = mountBlock({
      sale: sale({ ...carrierOrder, shipments: [movingShipment], actions: ['reprint_label', 'refresh_tracking'] }, { debtCents: 0, deliveryStatus: 'SHIPPED' }),
    })
    const items = wrapper.findAll('[data-testid="tracking-event"]')
    expect(items).toHaveLength(3)
    expect(items[0]!.text()).toContain('En tránsito')
    expect(items[0]!.text()).toContain('Llegó al centro de distribución')
    expect(items[0]!.text()).toContain('Querétaro, QRO')
    expect(items[0]!.text()).toContain('1 dic, 09:12')
    expect(items[1]!.text()).toContain('Recolectado')
    expect(items[1]!.text()).toContain('30 nov, 18:40')
    expect(items[2]!.text()).toContain('Guía generada')
    expect(items[2]!.text()).toContain('30 nov, 17:12')
    expect(wrapper.get('[data-testid="order-shipment"]').text()).toContain('En tránsito')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('En tránsito')
  })

  // L41/L42: the EP cancel no longer reads «Cancelación solicitada» twice.
  it('cancel events read as distinguishable rows; the SYSTEM text is the title and the status stays as a badge', () => {
    const cancelled = {
      ...purchasedShipment, status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null },
      cancellation: { reason: 'Cliente canceló', userId: 'u', requestedAt: '2026-12-01T18:10:36Z', cancelledAt: '2026-12-01T18:10:37Z' },
      events: [
        { status: 'CANCEL_REQUESTED', description: 'Cancelación solicitada', location: null, occurredAt: '2026-12-01T18:10:36Z', source: 'SYSTEM' },
        { status: 'CANCELLED', description: 'El envío ha sido cancelado', location: null, occurredAt: '2026-12-01T18:10:37Z', source: 'POLL' },
        { status: 'CANCEL_REQUESTED', description: 'Cancelación en revisión del proveedor', location: null, occurredAt: '2026-12-01T18:10:37Z', source: 'SYSTEM' },
      ],
    }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [cancelled], actions: [] }, { debtCents: 0 }) })
    const items = wrapper.findAll('[data-testid="tracking-event"]')
    expect(items.map((item) => item.get('.order-shipment__event').text())).toEqual([
      'Cancelada',
      'Cancelación en revisión del proveedor',
      'Cancelación solicitada',
    ])
    expect(items[0]!.text()).toContain('El envío ha sido cancelado')
    expect(items[0]!.find('[data-testid="tracking-event-badge"]').exists()).toBe(false)
    const badge = items[1]!.get('[data-testid="tracking-event-badge"]')
    expect(badge.text()).toBe('Cancelación solicitada')
    expect(badge.attributes('data-tone')).toBe('warning')
    expect(items[2]!.find('[data-testid="tracking-event-badge"]').exists()).toBe(false)
    expect(items[2]!.findAll('.order-shipment__where')).toHaveLength(0)
  })

  it('shows the estimated delivery (sale estimatedDeliveryAt) and the last check time', () => {
    const wrapper = mountBlock({
      sale: sale(
        { ...carrierOrder, shipments: [{ ...movingShipment, lastTrackedAt: '2026-12-01T17:30:00Z' }], actions: ['refresh_tracking'] },
        { debtCents: 0, deliveryStatus: 'SHIPPED', estimatedDeliveryAt: '2026-12-04' },
      ),
    })
    expect(wrapper.get('[data-testid="tracking-eta"]').text()).toContain('Entrega estimada: 4 dic')
    // T7: lastTrackedAt reads as «Actualizado hace …» (full time in the title).
    expect(wrapper.get('[data-testid="tracking-checked"]').text()).toContain('Actualizado hace 30 min')
    expect(wrapper.get('[data-testid="tracking-checked"]').attributes('title')).toBe('1 dic, 11:30')
  })

  it('«Actualizar rastreo» only with the backend refresh_tracking action; success says so', async () => {
    const without = mountBlock({ sale: sale({ ...carrierOrder, shipments: [movingShipment], actions: ['reprint_label'] }, { debtCents: 0 }) })
    expect(without.find('[data-testid="shipment-refresh-tracking"]').exists()).toBe(false)

    tracking.refresh.mockResolvedValue({ kind: 'refreshed', shipment: movingShipment })
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [movingShipment], actions: ['reprint_label', 'refresh_tracking'] }, { debtCents: 0 }) })
    const button = wrapper.get('[data-testid="shipment-refresh-tracking"]')
    expect(button.text()).toContain('Actualizar rastreo')
    await button.trigger('click')
    await flushPromises()
    expect(tracking.refresh).toHaveBeenCalledWith('shp-1', 'sale-1')
    expect(wrapper.get('[data-testid="tracking-refresh-status"]').text()).toContain('Rastreo actualizado')
  })

  it('429: the button is disabled with «Podrás actualizar en N s»', async () => {
    tracking.refresh.mockImplementation(async () => {
      tracking.seconds.value = 42
      return { kind: 'too_soon', retryAfterSeconds: 42, message: 'El rastreo se actualizó hace un momento.' }
    })
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [movingShipment], actions: ['refresh_tracking'] }, { debtCents: 0 }) })
    await wrapper.get('[data-testid="shipment-refresh-tracking"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="shipment-refresh-tracking"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="tracking-cooldown"]').text()).toBe('Podrás actualizar en 42 s')
    expect(wrapper.get('[data-testid="tracking-refresh-status"]').text()).toContain('se actualizó hace un momento')

    tracking.seconds.value = 0
    await nextTick()
    expect(wrapper.get('[data-testid="shipment-refresh-tracking"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="tracking-cooldown"]').exists()).toBe(false)
  })

  it('409 / 503 show the Spanish message as an alert', async () => {
    tracking.refresh.mockResolvedValue({ kind: 'error', code: 'TRACKING_UNAVAILABLE', message: 'El rastreo de Skydropx no está disponible en este ambiente de pruebas: apunta a la cuenta real de la paquetería.' })
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [movingShipment], actions: ['refresh_tracking'] }, { debtCents: 0 }) })
    await wrapper.get('[data-testid="shipment-refresh-tracking"]').trigger('click')
    await flushPromises()
    const alert = wrapper.get('[data-testid="tracking-refresh-error"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain('ambiente de pruebas')
  })

  it('highlights an incident with the provider description', () => {
    const exception = {
      ...movingShipment,
      status: 'EXCEPTION',
      lastEvent: { status: 'EXCEPTION', description: 'Domicilio no encontrado', occurredAt: '2026-12-01T17:00:00Z' },
      events: [{ status: 'EXCEPTION', description: 'Domicilio no encontrado', location: 'Puebla, PUE', occurredAt: '2026-12-01T17:00:00Z', source: 'POLL' }, ...movingShipment.events],
    }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [exception], actions: ['refresh_tracking'] }, { debtCents: 0, deliveryStatus: 'SHIPPED' }) })
    const alert = wrapper.get('[data-testid="tracking-alert"]')
    expect(alert.attributes('data-tone')).toBe('danger')
    expect(alert.text()).toContain('Incidencia con la paquetería')
    expect(alert.text()).toContain('Domicilio no encontrado')
    expect(wrapper.findAll('[data-testid="tracking-event"]')[0]!.attributes('data-alert')).toBe('true')
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Incidencia')
  })

  it('a returned package is highlighted and the order may buy a new label', () => {
    const returned = { ...movingShipment, status: 'RETURNED', lastEvent: { status: 'RETURNED', description: 'Devuelto al remitente', occurredAt: '2026-12-01T17:00:00Z' } }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [returned], actions: ['reprint_label', 'buy_label'] }, { debtCents: 0 }) })
    const alert = wrapper.get('[data-testid="tracking-alert"]')
    expect(alert.attributes('data-tone')).toBe('warning')
    expect(alert.text()).toContain('devolvió el paquete')
    expect(wrapper.find('[data-testid="order-action-buy_label"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="order-delivery-status"]').text()).toContain('Devuelto')
  })

  it('stale tracking: no news for more than 2 days says so', () => {
    const stale = {
      ...movingShipment,
      lastEvent: { status: 'IN_TRANSIT', description: 'Recolectado', occurredAt: '2026-11-28T18:00:00Z' },
      events: [{ status: 'IN_TRANSIT', description: 'Recolectado', location: 'Coyoacán, CDMX', occurredAt: '2026-11-28T18:00:00Z', source: 'POLL' }],
    }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [stale], actions: ['refresh_tracking'] }, { debtCents: 0, deliveryStatus: 'SHIPPED' }) })
    const panel = wrapper.get('[data-testid="tracking-stale"]')
    expect(panel.text()).toContain('Último evento recibido hace 3 días (28 nov)')
    expect(panel.text()).toContain('La paquetería pudo no reportar todavía')
  })

  it('a freshly bought label without provider events explains the wait; no stale warning', () => {
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [purchasedShipment], actions: ['reprint_label', 'refresh_tracking'] }, { debtCents: 0 }) })
    expect(wrapper.get('[data-testid="tracking-empty"]').text()).toContain('La paquetería todavía no reporta movimientos')
    expect(wrapper.find('[data-testid="tracking-stale"]').exists()).toBe(false)
  })

  it('regression: an uncertain or failed purchase shows no tracking section', () => {
    const unknown = { ...purchasedShipment, status: 'PURCHASE_UNKNOWN', trackingNumber: null, labelAvailable: false, insurance: null }
    const wrapper = mountBlock({ sale: sale({ ...carrierOrder, shipments: [unknown], actions: ['reconcile'] }, { debtCents: 0 }) })
    expect(wrapper.find('[data-testid="tracking"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="shipment-refresh-tracking"]').exists()).toBe(false)
  })
})
