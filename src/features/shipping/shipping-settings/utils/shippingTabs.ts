/** Envíos tabs (S2). The active tab lives in the `?tab=` query of /sistema/envios. */
export type ShippingTabKey = 'zonas' | 'cajas' | 'origen' | 'horario' | 'proveedores' | 'apoyo'

export interface ShippingTab {
  key: ShippingTabKey
  label: string
}

export const SHIPPING_TABS: ReadonlyArray<ShippingTab> = [
  { key: 'zonas', label: 'Zonas' },
  { key: 'cajas', label: 'Cajas' },
  { key: 'origen', label: 'Origen' },
  { key: 'horario', label: 'Horario' },
  { key: 'proveedores', label: 'Proveedores' },
  { key: 'apoyo', label: 'Apoyo de envío' },
]

/**
 * Zonas needs read:DeliveryZone; Proveedores needs read:Shipment (ODD
 * pos-orders-shipping S5); Apoyo de envío needs read:ShippingSupport (ODD
 * shipping-support-policy S6); the other tabs come with the route's read:ShippingSettings.
 */
export function visibleShippingTabs(access: {
  canReadZones: boolean
  canReadShipment?: boolean
  canReadSupport?: boolean
}): ReadonlyArray<ShippingTab> {
  return SHIPPING_TABS.filter((tab) => {
    if (tab.key === 'zonas') return access.canReadZones
    if (tab.key === 'proveedores') return access.canReadShipment === true
    if (tab.key === 'apoyo') return access.canReadSupport === true
    return true
  })
}

/** Reads a route query value (string, repeated or absent); unknown or hidden values open the first visible tab. */
export function resolveShippingTab(
  value: unknown,
  visible: ReadonlyArray<ShippingTab> = SHIPPING_TABS,
): ShippingTabKey {
  const raw = Array.isArray(value) ? value[0] : value
  return visible.find((tab) => tab.key === raw)?.key ?? visible[0]?.key ?? 'cajas'
}
