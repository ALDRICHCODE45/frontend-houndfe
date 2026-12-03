import { describe, expect, it } from 'vitest'
import { SHIPPING_TABS, resolveShippingTab, visibleShippingTabs } from '../shippingTabs'

describe('shippingTabs', () => {
  it('lists Zonas, Cajas, Origen, Horario, Proveedores and Apoyo de envío in that order', () => {
    expect(SHIPPING_TABS.map((tab) => [tab.key, tab.label])).toEqual([
      ['zonas', 'Zonas'],
      ['cajas', 'Cajas'],
      ['origen', 'Origen'],
      ['horario', 'Horario'],
      ['proveedores', 'Proveedores'],
      ['apoyo', 'Apoyo de envío'],
    ])
  })

  it('reads the tab from the query and falls back to zonas', () => {
    expect(resolveShippingTab('horario')).toBe('horario')
    expect(resolveShippingTab(['cajas', 'origen'])).toBe('cajas')
    expect(resolveShippingTab('unknown')).toBe('zonas')
    expect(resolveShippingTab(undefined)).toBe('zonas')
    expect(resolveShippingTab(null)).toBe('zonas')
  })

  it('without read:DeliveryZone, Zonas is not offered and the first visible tab opens', () => {
    expect(visibleShippingTabs({ canReadZones: false }).map((tab) => tab.key)).toEqual(['cajas', 'origen', 'horario'])
    expect(visibleShippingTabs({ canReadZones: true })).toHaveLength(4)
    const visible = visibleShippingTabs({ canReadZones: false })
    expect(resolveShippingTab('zonas', visible)).toBe('cajas')
    expect(resolveShippingTab(undefined, visible)).toBe('cajas')
    expect(resolveShippingTab('horario', visible)).toBe('horario')
  })

  it('Proveedores needs read:Shipment (ODD pos-orders-shipping S5); hidden, ?tab=proveedores opens the first tab', () => {
    expect(visibleShippingTabs({ canReadZones: true, canReadShipment: true }).map((tab) => tab.key))
      .toEqual(['zonas', 'cajas', 'origen', 'horario', 'proveedores'])
    expect(visibleShippingTabs({ canReadZones: false, canReadShipment: true }).map((tab) => tab.key))
      .toEqual(['cajas', 'origen', 'horario', 'proveedores'])
    const withoutShipment = visibleShippingTabs({ canReadZones: true, canReadShipment: false })
    expect(withoutShipment.map((tab) => tab.key)).not.toContain('proveedores')
    expect(resolveShippingTab('proveedores', withoutShipment)).toBe('zonas')
    expect(resolveShippingTab('proveedores', visibleShippingTabs({ canReadZones: true, canReadShipment: true }))).toBe('proveedores')
  })

  it('Apoyo de envío needs read:ShippingSupport (ODD shipping-support-policy S6); hidden, ?tab=apoyo opens the first tab', () => {
    const all = visibleShippingTabs({ canReadZones: true, canReadShipment: true, canReadSupport: true })
    expect(all.map((tab) => tab.key)).toEqual(['zonas', 'cajas', 'origen', 'horario', 'proveedores', 'apoyo'])
    expect(resolveShippingTab('apoyo', all)).toBe('apoyo')
    const without = visibleShippingTabs({ canReadZones: false, canReadSupport: false })
    expect(without.map((tab) => tab.key)).toEqual(['cajas', 'origen', 'horario'])
    expect(resolveShippingTab('apoyo', without)).toBe('cajas')
    expect(visibleShippingTabs({ canReadZones: false, canReadSupport: true }).map((tab) => tab.key))
      .toEqual(['cajas', 'origen', 'horario', 'apoyo'])
  })

  it('without read:ShippingSettings only Apoyo de envío remains and is the default (T5)', () => {
    const supportOnly = visibleShippingTabs({
      canReadSettings: false,
      canReadZones: true,
      canReadShipment: true,
      canReadSupport: true,
    })
    expect(supportOnly.map((tab) => tab.key)).toEqual(['apoyo'])
    expect(resolveShippingTab(undefined, supportOnly)).toBe('apoyo')
    expect(resolveShippingTab('cajas', supportOnly)).toBe('apoyo')
    expect(visibleShippingTabs({ canReadSettings: false, canReadZones: true, canReadSupport: false })).toEqual([])
  })
})
