// ODD move-user-customer T3 (doc 80 §3.5, §4.3 step 6; backend phase 4, 80335f2c): STAFF_MOVED and
// CUSTOMER_MOVED, like SALE_MOVED. The server writes the sentence; the client adds a label in words.
// STAFF_MOVED carries no ids (nothing to open); CUSTOMER_MOVED opens the customer of this branch.
import { describe, expect, it } from 'vitest'
import type { NotificationItem, NotificationType } from '../../interfaces/notifications.types'
import { notificationMeta, notificationTargetPath } from '../notification-format'

const staff: NotificationItem = {
  id: 'n-1',
  type: 'STAFF_MOVED',
  title: 'Empleado movido a otra sucursal',
  body: 'Ana López: de Centro a Norte, por Luis · Motivo: alta por error',
  requestId: null,
  saleId: null,
  createdAt: '2026-12-15T16:16:00.000Z',
  readAt: null,
}

const customer: NotificationItem = {
  ...staff,
  id: 'n-2',
  type: 'CUSTOMER_MOVED',
  title: 'Cliente movido a otra sucursal',
  body: 'Juan Pérez: de Centro a Norte, por Luis · 2 cotizaciones pasaron con folio nuevo · Motivo: …',
  customerId: 'cus-1',
}

describe('STAFF_MOVED and CUSTOMER_MOVED notices', () => {
  it('are known types with their own label in words', () => {
    const types: NotificationType[] = ['STAFF_MOVED', 'CUSTOMER_MOVED']
    expect(types).toEqual([staff.type, customer.type])
    expect(notificationMeta('STAFF_MOVED')).toEqual({ icon: 'i-lucide-user-round-cog', tone: 'info', label: 'Empleado movido' })
    expect(notificationMeta('CUSTOMER_MOVED')).toEqual({ icon: 'i-lucide-arrow-left-right', tone: 'info', label: 'Cliente movido' })
  })

  it('STAFF_MOVED leads nowhere (no ids)', () => {
    expect(notificationTargetPath(staff)).toBeNull()
  })

  it('CUSTOMER_MOVED opens the customer of this branch when it carries one', () => {
    expect(notificationTargetPath(customer)).toBe('/pos/customers/cus-1')
    expect(notificationTargetPath({ ...customer, customerId: null })).toBeNull()
  })
})
