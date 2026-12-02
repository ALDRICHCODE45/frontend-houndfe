// T4b (S6, S11): pure helpers of the «Pedidos» screen and the sale-detail order block.
import { describe, expect, it } from 'vitest'
import {
  businessToday,
  isPickupOverdue,
  orderActionsForSlice,
  orderMethodLabel,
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
  it('keeps only the backend actions this slice can run, in backend order, with Spanish labels', () => {
    const actions = orderActionsForSlice(['buy_label', 'handover', 'refresh_tracking', 'collect_balance'])
    expect(actions.map((action) => action.key)).toEqual(['handover', 'collect_balance'])
    expect(actions.map((action) => action.label)).toEqual(['Entregar…', 'Cobrar saldo'])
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
