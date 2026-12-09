import { describe, expect, it } from 'vitest'
import type { NotificationItem, NotificationType } from '../../interfaces/notifications.types'
import { notificationCustomerPath, notificationMeta, notificationTargetPath } from '../notification-format'

// customer-credit T1 (handoff 72 §9.1–§9.2): credit.overdue opens the customer, credit.bot_over_limit
// opens the sale. Both carry the additive `customerId` (null on every other notice).
const overdue: NotificationItem = {
  id: 'n-1',
  type: 'credit.overdue',
  title: 'Cliente con deuda vencida',
  body: 'Ana López · Vencido $300.00 · Debe $1,250.00',
  customerId: 'c0a8',
  saleId: null,
  folio: null,
  requestId: null,
  backorderId: null,
  createdAt: '2026-12-10T06:01:00.000Z',
  readAt: null,
}

const botOverLimit: NotificationItem = {
  ...overdue,
  id: 'n-2',
  type: 'credit.bot_over_limit',
  title: 'Venta del bot fuera del crédito del cliente',
  body: 'Ana López · Venta A-2612-000003 · Sobre el límite ($1,000.00), deuda vencida',
  saleId: 'sale-3',
  folio: 'A-2612-000003',
}

describe('credit notices', () => {
  it('are known notification types', () => {
    const types: NotificationType[] = ['credit.overdue', 'credit.bot_over_limit']
    expect(types).toHaveLength(2)
  })

  it.each([
    ['credit.overdue', 'Deuda vencida'],
    ['credit.bot_over_limit', 'Venta fuera del crédito'],
  ])('%s has the label «%s», a warning tone and its own icon', (type, label) => {
    const meta = notificationMeta(type)
    expect(meta.label).toBe(label)
    expect(meta.tone).toBe('warning')
    expect(meta.icon).toMatch(/^i-lucide-/)
  })

  it('credit.overdue opens the customer page', () => {
    expect(notificationCustomerPath('c0a8')).toBe('/pos/customers/c0a8')
    expect(notificationTargetPath(overdue)).toBe('/pos/customers/c0a8')
  })

  it('credit.bot_over_limit opens the sale (the sale wins over the customer)', () => {
    expect(notificationTargetPath(botOverLimit)).toBe('/pos/ventas/sale-3')
  })

  it('other notices keep their target (customerId null or absent)', () => {
    expect(notificationTargetPath({ requestId: 'r-1', saleId: null, customerId: null })).toBe('/chatbot/solicitudes/r-1')
    expect(notificationTargetPath({ requestId: null })).toBeNull()
    expect(notificationCustomerPath(null)).toBeNull()
  })
})
