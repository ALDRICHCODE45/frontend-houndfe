// ODD move-sale T3 (doc 79 §7, phase 4): SALE_MOVED to the move:Sale holders of both branches. The
// server writes the sentence («Venta A-… movida de Centro a Norte por Ana · Motivo: …»); the client
// adds a label in words and the link to the sale only when the notice carries a readable saleId.
import { describe, expect, it } from 'vitest'
import type { NotificationItem, NotificationType } from '../../interfaces/notifications.types'
import { notificationMeta, notificationTargetPath } from '../notification-format'

const moved: NotificationItem = {
  id: 'n-9',
  type: 'SALE_MOVED',
  title: 'Venta movida a otra sucursal',
  body: 'Venta A-202612-000157 movida de Centro a Norte por Ana · Motivo: se registró por error',
  requestId: null,
  saleId: 'sale-1',
  createdAt: '2026-12-14T16:16:00.000Z',
  readAt: null,
}

describe('SALE_MOVED notice', () => {
  it('is a known type with its own label in words, neutral-info tone and icon', () => {
    const type: NotificationType = 'SALE_MOVED'
    expect(type).toBe(moved.type)
    expect(notificationMeta('SALE_MOVED')).toEqual({ icon: 'i-lucide-arrow-left-right', tone: 'info', label: 'Venta movida' })
  })

  it('links to the sale when readable, and to nothing without saleId', () => {
    expect(notificationTargetPath(moved)).toBe('/pos/ventas/sale-1')
    expect(notificationTargetPath({ ...moved, saleId: null })).toBeNull()
  })
})
