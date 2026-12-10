import { describe, expect, it } from 'vitest'
import type { NotificationItem, NotificationType } from '../../interfaces/notifications.types'
import {
  BOT_CANCEL_NOTICE_COPY,
  notificationAmountText,
  notificationMeta,
  notificationRefundPath,
  notificationTargetPath,
} from '../notification-format'

// Bot cancellations T1 (handoff 74 §9): a refund notice opens the refunds screen at that refund
// (`?reembolso=<refundId>`); the approval notices open the chatbot request (`requestId`). They all
// carry `saleId` and `customerId` too, so their own link has to win over the older chain.
const refundPending: NotificationItem = {
  id: 'n-1',
  type: 'refund.bot_cancel_pending',
  title: 'Cliente canceló por WhatsApp',
  body: 'A-2612-000031 · Juan Pérez · reembolso pendiente $799.00',
  refundId: 'cmw4k2a0b',
  saleId: 'sale-31',
  folio: 'A-2612-000031',
  amountCents: 79900,
  canceledVia: 'BOT',
  customerId: 'c-1',
  requestId: null,
  backorderId: null,
  transferId: null,
  createdAt: '2026-12-10T18:02:11.000Z',
  readAt: null,
}

const approvalPending: NotificationItem = {
  ...refundPending,
  id: 'n-2',
  type: 'sale.cancel_approval_pending',
  title: 'Aprobación de cancelación pendiente',
  body: 'A-2612-000031 · Juan Pérez · pagado $898.00',
  refundId: null,
  requestId: 'req-9',
  amountCents: 89800,
}

const approvalReminder: NotificationItem = {
  ...approvalPending,
  id: 'n-3',
  type: 'sale.cancel_approval_reminder',
  title: 'Cancelación sin decidir',
  body: 'A-2612-000031 · Juan Pérez · esperando desde hace 24 h',
}

describe('bot cancellation notices (handoff 74 §9)', () => {
  it('are known notification types', () => {
    const types: NotificationType[] = [
      'refund.bot_cancel_pending',
      'sale.cancel_approval_pending',
      'sale.cancel_approval_reminder',
    ]
    expect(types).toHaveLength(3)
  })

  it.each([
    ['refund.bot_cancel_pending', 'Reembolso pendiente', 'warning'],
    ['sale.cancel_approval_pending', 'Aprobación pendiente', 'warning'],
    ['sale.cancel_approval_reminder', 'Cancelación sin decidir', 'warning'],
  ])('%s has the label «%s», the %s tone and its own icon', (type, label, tone) => {
    const meta = notificationMeta(type)
    expect(meta.label).toBe(label)
    expect(meta.tone).toBe(tone)
    expect(meta.icon).toMatch(/^i-lucide-/)
    expect(meta.icon).not.toBe(notificationMeta('UNKNOWN').icon)
  })

  it('keeps the server copy of each notice', () => {
    expect(BOT_CANCEL_NOTICE_COPY['refund.bot_cancel_pending']).toBe('Cliente canceló por WhatsApp')
    expect(BOT_CANCEL_NOTICE_COPY['sale.cancel_approval_pending']).toBe('Aprobación de cancelación pendiente')
    expect(BOT_CANCEL_NOTICE_COPY['sale.cancel_approval_reminder']).toBe('Cancelación sin decidir')
  })

  describe('notificationAmountText', () => {
    const bare = (item: NotificationItem) => ({ ...item, body: 'A-2612-000031 · Juan Pérez' })

    it('words the refund notice with its pending amount', () => {
      expect(notificationAmountText(bare(refundPending))).toBe('Reembolso pendiente $799.00')
    })

    it('words the approval notices with what was paid', () => {
      expect(notificationAmountText(bare(approvalPending))).toBe('Pagado $898.00')
      expect(notificationAmountText(approvalReminder)).toBe('Pagado $898.00')
    })

    it('is null when the server body already shows the amount', () => {
      expect(notificationAmountText(refundPending)).toBeNull()
      expect(notificationAmountText(approvalPending)).toBeNull()
    })

    it('is null without an amount', () => {
      expect(notificationAmountText({ ...refundPending, amountCents: null })).toBeNull()
      expect(notificationAmountText({ ...approvalPending, amountCents: undefined })).toBeNull()
    })

    it('is null for every other notice, even with an amount', () => {
      expect(notificationAmountText({ type: 'REQUEST_CREATED', amountCents: 100 })).toBeNull()
      expect(notificationAmountText({ type: 'credit.overdue', amountCents: null })).toBeNull()
    })

    it('reads with the server title as «Cliente canceló por WhatsApp · reembolso pendiente $X»', () => {
      const line = `${BOT_CANCEL_NOTICE_COPY['refund.bot_cancel_pending']} · ${notificationAmountText(bare(refundPending))!.toLowerCase()}`
      expect(line).toBe('Cliente canceló por WhatsApp · reembolso pendiente $799.00')
    })
  })

  describe('links', () => {
    it('the refund notice opens the refunds screen at that refund, not the sale', () => {
      expect(notificationRefundPath('cmw4k2a0b')).toBe('/pos/reembolsos?reembolso=cmw4k2a0b')
      expect(notificationTargetPath(refundPending)).toBe('/pos/reembolsos?reembolso=cmw4k2a0b')
    })

    it('encodes the refund id', () => {
      expect(notificationRefundPath('a b/c')).toBe('/pos/reembolsos?reembolso=a%20b%2Fc')
      expect(notificationRefundPath(null)).toBeNull()
      expect(notificationRefundPath(undefined)).toBeNull()
    })

    it('the approval notices open the chatbot request, not the sale', () => {
      expect(notificationTargetPath(approvalPending)).toBe('/chatbot/solicitudes/req-9')
      expect(notificationTargetPath(approvalReminder)).toBe('/chatbot/solicitudes/req-9')
    })

    it('an approval notice without requestId falls back to the sale', () => {
      expect(notificationTargetPath({ ...approvalPending, requestId: null })).toBe('/pos/ventas/sale-31')
    })

    it('a refund notice without refundId falls back to the sale', () => {
      expect(notificationTargetPath({ ...refundPending, refundId: null })).toBe('/pos/ventas/sale-31')
    })
  })

  describe('older notices keep their link order', () => {
    it.each<[string, Partial<NotificationItem>, string | null]>([
      ['a sale notice opens the sale over its request', { type: 'SALE_HOLD_REVIEW', requestId: 'r-1', saleId: 's-1' }, '/pos/ventas/s-1'],
      ['a credit notice with sale and customer opens the sale', { type: 'credit.bot_over_limit', saleId: 's-2', customerId: 'c-2' }, '/pos/ventas/s-2'],
      ['a transfer wins over everything', { type: 'TRANSFER_SENT', transferId: 't-1', saleId: 's-3', requestId: 'r-3' }, '/inventory/transfers?traspaso=t-1'],
      ['a request notice opens the request', { type: 'REQUEST_CREATED', requestId: 'r-4' }, '/chatbot/solicitudes/r-4'],
      ['nothing to link is null', { type: 'REQUEST_CREATED' }, null],
    ])('%s', (_name, over, expected) => {
      expect(notificationTargetPath({ requestId: null, refundId: null, ...over })).toBe(expected)
    })
  })
})
