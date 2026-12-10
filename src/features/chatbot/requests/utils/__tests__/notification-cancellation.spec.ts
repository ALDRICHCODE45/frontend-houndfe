/**
 * T9 / doc 74 «Diferencias (T2)» #9: the approval notices carry `subtype`, `requestId` (the request),
 * `folio` and `saleId` (the sale), `amountCents` (paid) and `customerId`. The notification types take
 * them as they come (no schema drops them) and the notice opens the CANCELLATION request, never the
 * sale or the customer it also carries. Checked from the inbox side because the link lands here.
 */
import { describe, expect, it } from 'vitest'
import type { NotificationItem } from '@/features/notifications/interfaces/notifications.types'
import {
  notificationRef,
  notificationTargetPath,
} from '@/features/notifications/utils/notification-format'

const base: NotificationItem = {
  id: 'n-1',
  type: 'sale.cancel_approval_pending',
  title: 'Aprobación de cancelación pendiente',
  body: 'A-2612-000031 · Juan Pérez · pagado $898.00',
  subtype: 'CANCELLATION',
  requestId: 'req-9',
  folio: 'A-2612-000031',
  saleId: 'sale-31',
  amountCents: 89800,
  customerId: 'cust-1',
  refundId: null,
  canceledVia: null,
  createdAt: '2026-12-10T18:02:11.000Z',
  readAt: null,
}

describe('CANCELLATION approval notices (T2 #9)', () => {
  it.each([
    ['sale.cancel_approval_pending', base.body],
    ['sale.cancel_approval_reminder', 'A-2612-000031 · Juan Pérez · esperando desde hace 24 h'],
  ])('%s opens the request, not the sale or the customer', (type, body) => {
    const item: NotificationItem = { ...base, type, body }
    expect(notificationTargetPath(item)).toBe('/chatbot/solicitudes/req-9')
  })

  it('names the subtype, and leaves out the folio the body already shows', () => {
    expect(notificationRef(base)).toBe('Cancelación de pedido')
    expect(notificationRef({ ...base, body: 'Juan Pérez · pagado $898.00' })).toBe('A-2612-000031 · Cancelación de pedido')
  })
})
