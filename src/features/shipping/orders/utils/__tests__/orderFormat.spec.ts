// T4b (S6, S11): pure helpers of the «Pedidos» screen and the sale-detail order block.
import { describe, expect, it } from 'vitest'
import {
  businessToday,
  isPickupOverdue,
  orderActionsForSlice,
  orderMethodLabel,
  orderStatusBadge,
  overdueDays,
  readOrderDetail,
} from '../orderFormat'

describe('orderMethodLabel', () => {
  it('names the three methods in Spanish and keeps an unknown one readable', () => {
    expect(orderMethodLabel('CARRIER')).toBe('Paquetería')
    expect(orderMethodLabel('OWN_ROUTE')).toBe('Reparto propio')
    expect(orderMethodLabel('STORE_PICKUP')).toBe('Recoger en tienda')
    expect(orderMethodLabel('DRONE')).toBe('Pedido')
  })
})

describe('businessToday', () => {
  it('reads today in America/Mexico_City, not in UTC', () => {
    // 2026-12-02 03:00 UTC is still 1 Dec in Mexico City (UTC-6).
    expect(businessToday(new Date('2026-12-02T03:00:00Z'))).toBe('2026-12-01')
    expect(businessToday(new Date('2026-12-02T12:00:00Z'))).toBe('2026-12-02')
  })
})

describe('isPickupOverdue / overdueDays', () => {
  const today = '2026-12-02'
  it('is overdue only for a pending store pickup whose date is before today', () => {
    expect(isPickupOverdue({ deliveryMethod: 'STORE_PICKUP', pickupBy: '2026-12-01' }, 'PENDING', today)).toBe(true)
    expect(isPickupOverdue({ deliveryMethod: 'STORE_PICKUP', pickupBy: '2026-12-02' }, 'PENDING', today)).toBe(false)
    expect(isPickupOverdue({ deliveryMethod: 'STORE_PICKUP', pickupBy: '2026-11-20' }, 'DELIVERED', today)).toBe(false)
    expect(isPickupOverdue({ deliveryMethod: 'STORE_PICKUP', pickupBy: null }, 'PENDING', today)).toBe(false)
    expect(isPickupOverdue({ deliveryMethod: 'CARRIER', pickupBy: '2026-11-20' }, 'PENDING', today)).toBe(false)
  })

  it('counts whole calendar days', () => {
    expect(overdueDays('2026-11-29', today)).toBe(3)
    expect(overdueDays('2026-12-01', today)).toBe(1)
  })
})

describe('orderActionsForSlice', () => {
  it('keeps only the backend actions the POS can run (slices 3–5), in backend order, with Spanish labels', () => {
    const actions = orderActionsForSlice(['buy_label', 'handover', 'refresh_tracking', 'collect_balance', 'reprint_label', 'cancel_shipment', 'reconcile'])
    expect(actions.map((action) => action.key)).toEqual(['buy_label', 'handover', 'refresh_tracking', 'collect_balance', 'reprint_label', 'reconcile'])
    expect(actions.map((action) => action.label)).toEqual(['Generar guía…', 'Entregar…', 'Actualizar rastreo', 'Cobrar saldo', 'Reimprimir guía', 'Conciliar…'])
  })

  it('returns nothing for an empty or missing list', () => {
    expect(orderActionsForSlice([])).toEqual([])
    expect(orderActionsForSlice(undefined)).toEqual([])
  })
})

describe('readOrderDetail', () => {
  it('returns null for a counter sale (no or null order)', () => {
    expect(readOrderDetail({})).toBeNull()
    expect(readOrderDetail({ order: null })).toBeNull()
  })

  // T5 (handoff 37 §5–§6): shipments decode one by one; a broken one never hides the block.
  it('reads order.shipments newest first, drops an undecodable one, and defaults to []', () => {
    const base = { deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', actions: ['reprint_label'] }
    const order = readOrderDetail({
      order: {
        ...base,
        shipments: [
          { id: 'shp-2', status: 'PURCHASED', provider: 'SKYDROPX', carrier: 'FedEx', trackingNumber: '77', labelFormat: 'letter', labelAvailable: true, events: [{ status: 'PURCHASED', description: 'Guía generada', occurredAt: null, source: 'SYSTEM' }] },
          { status: 'FAILED' },
        ],
      },
    })
    expect(order?.shipments).toHaveLength(1)
    expect(order?.shipments[0]).toMatchObject({ id: 'shp-2', carrier: 'FedEx', insurance: null, failure: null, labelFormat: 'letter' })
    expect(readOrderDetail({ order: base })?.shipments).toEqual([])
  })

  // Shipping support T3 (handoff 41 §3–§4): support snapshot, upsell and preset adjustments, lenient.
  it('reads order.shipping.support, freeShippingRemainingCents and the preset of an adjustment', () => {
    const base = { deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', actions: [] }
    const shipping = {
      costCents: 17680,
      creditCents: 12000,
      support: { policyVersion: 1, breakdown: [{ type: 'PER_PIECE', amountCents: 12000, applies: true }], winningRule: 'PER_PIECE', cappedBy: null, freeShippingRemainingCents: 30000 },
      freeShippingRemainingCents: 30000,
      adjustments: [
        { kind: 'CHARGE', previousCents: 5680, newCents: 0, reason: 'x', preset: 'FREE', value: null },
        { kind: 'CHARGE', previousCents: 0, newCents: 5680, reason: 'y' },
      ],
    }
    const read = readOrderDetail({ order: { ...base, shipping } })?.shipping
    expect(read?.support).toEqual(shipping.support)
    expect(read?.freeShippingRemainingCents).toBe(30000)
    expect(read?.adjustments[0]).toMatchObject({ preset: 'FREE', value: null })
    expect(read?.adjustments[1]).toMatchObject({ preset: null, value: null })
    // Pre-policy quote or a broken block: null, never a hidden order block.
    const old = readOrderDetail({ order: { ...base, shipping: { costCents: 1, support: 7 } } })
    expect(old?.shipping?.support).toBeNull()
    expect(old?.shipping?.freeShippingRemainingCents).toBeNull()
  })

  // L37: FAILED does not guarantee no charge; the backend says whether the provider charged.
  it('reads failure.providerPaymentStatus: paid / refunded / null kept, absent or unknown stays absent', () => {
    const base = { deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', actions: [] }
    const failureOf = (failure: Record<string, unknown>) =>
      readOrderDetail({ order: { ...base, shipments: [{ id: 'shp-1', status: 'FAILED', provider: 'SKYDROPX', failure }] } })?.shipments[0]?.failure
    expect(failureOf({ code: 'PROVIDER_ERROR', message: null, providerPaymentStatus: 'paid' })?.providerPaymentStatus).toBe('paid')
    expect(failureOf({ code: 'PROVIDER_ERROR', message: null, providerPaymentStatus: 'refunded' })?.providerPaymentStatus).toBe('refunded')
    expect(failureOf({ code: 'PROVIDER_ERROR', message: null, providerPaymentStatus: null })?.providerPaymentStatus).toBeNull()
    const older = failureOf({ code: 'PROVIDER_ERROR', message: null })
    expect(older).toMatchObject({ code: 'PROVIDER_ERROR' })
    expect(older?.providerPaymentStatus).toBeUndefined()
    // An unknown value never reads as «not charged» and never drops the failure.
    const unknown = failureOf({ code: 'PROVIDER_ERROR', message: 'x', providerPaymentStatus: 'chargeback' })
    expect(unknown).toMatchObject({ code: 'PROVIDER_ERROR', message: 'x' })
    expect(unknown?.providerPaymentStatus).toBeUndefined()
  })

  it('reads a store pickup order with the bot pickupLocation shape', () => {
    const order = readOrderDetail({
      order: {
        deliveryMethod: 'STORE_PICKUP',
        pickupBy: '2026-12-10',
        shippingAddressId: null,
        contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: false },
        pickupLocation: {
          name: 'Sucursal Centro',
          address: { formatted: 'Av. Juárez 123, Centro' },
          hours: { summary: 'Lunes a sábado: 09:00–18:00.' },
          location: null,
        },
        shipping: null,
        shipments: [],
        actions: ['handover', 'collect_balance'],
      },
    })
    expect(order?.deliveryMethod).toBe('STORE_PICKUP')
    expect(order?.pickupLocation?.name).toBe('Sucursal Centro')
    expect(order?.pickupLocation?.address?.formatted).toBe('Av. Juárez 123, Centro')
    expect(order?.actions).toEqual(['handover', 'collect_balance'])
  })

  it('treats a malformed block as no order (the detail renders as before)', () => {
    expect(readOrderDetail({ order: { deliveryMethod: 42 } })).toBeNull()
  })
})

// T6 (handoff 38 §3.1): the order state follows its current shipment.
describe('orderStatusBadge with tracking', () => {
  const carrier = { status: 'CONFIRMED', deliveryMethod: 'CARRIER' }
  it.each([
    ['SHIPPED', 'IN_TRANSIT', 'En tránsito', 'info'],
    ['SHIPPED', 'OUT_FOR_DELIVERY', 'En ruta de entrega', 'info'],
    ['SHIPPED', 'EXCEPTION', 'Incidencia', 'danger'],
    ['SHIPPED', null, 'Enviado', 'info'],
    ['DELIVERED', 'DELIVERED', 'Entregado', 'success'],
    ['PENDING', 'RETURNED', 'Devuelto', 'warning'],
    ['PENDING', 'PURCHASED', 'Guía activa', 'info'],
    ['PENDING', 'PICKUP_REQUESTED', 'Guía activa', 'info'],
    ['PENDING', 'CANCELLED', 'Sin guía', 'warning'],
  ])('%s + %s → %s', (deliveryStatus, shipmentStatus, label, tone) => {
    expect(orderStatusBadge({ ...carrier, deliveryStatus, shipmentStatus })).toEqual({ label, tone })
  })

  it('own route keeps «En ruta» and a store pickup «Por entregar» (unchanged)', () => {
    expect(orderStatusBadge({ status: 'CONFIRMED', deliveryMethod: 'OWN_ROUTE', deliveryStatus: 'SHIPPED' })).toEqual({ label: 'En ruta', tone: 'info' })
    expect(orderStatusBadge({ status: 'CONFIRMED', deliveryMethod: 'STORE_PICKUP', deliveryStatus: 'PENDING' })).toEqual({ label: 'Por entregar', tone: 'info' })
  })
})

// T9 (handoff 37 §2.1.1, L35): Skydropx label bought and paid, still being generated.
describe('LABEL_PENDING (Skydropx async label)', () => {
  it('keeps shipment.pendingReason (null when absent)', () => {
    const base = { deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', actions: [] }
    const order = readOrderDetail({
      order: {
        ...base,
        shipments: [
          { id: 'shp-2', status: 'PURCHASE_UNKNOWN', provider: 'SKYDROPX', pendingReason: 'LABEL_PENDING' },
          { id: 'shp-1', status: 'FAILED', provider: 'SKYDROPX' },
        ],
      },
    })
    expect(order?.shipments[0]?.pendingReason).toBe('LABEL_PENDING')
    expect(order?.shipments[1]?.pendingReason).toBeNull()
  })

  it('the sale-detail state reads «Generando guía» (info), not «Resultado incierto»', () => {
    const input = { status: 'CONFIRMED', deliveryStatus: 'PENDING', deliveryMethod: 'CARRIER', shipmentStatus: 'PURCHASE_UNKNOWN' }
    expect(orderStatusBadge({ ...input, shipmentPendingReason: 'LABEL_PENDING' })).toEqual({ label: 'Generando guía', tone: 'info' })
    expect(orderStatusBadge({ ...input, shipmentPendingReason: null })).toEqual({ label: 'Resultado incierto', tone: 'danger' })
    // A list row has no pendingReason: the generic badge stays.
    expect(orderStatusBadge(input)).toEqual({ label: 'Resultado incierto', tone: 'danger' })
  })
})
