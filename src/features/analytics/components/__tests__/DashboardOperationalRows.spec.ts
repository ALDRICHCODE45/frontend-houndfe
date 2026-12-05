// DashboardOperationalRows.spec.ts — exact real-field presentation for the
// three operational lists. Sale rows are not navigation surfaces (OI-5B2 S2); a refund row
// opens «Reembolsos pendientes» (T19).

import { describe, expect, it } from 'vitest'
import { mount as baseMount, RouterLinkStub } from '@vue/test-utils'
import type { ConfirmedSaleRow } from '@/features/POS/sales/interfaces/sale.types'
import type { PendingRefundRow } from '@/features/POS/sales/interfaces/pending-refund.types'
import DashboardSaleRow from '../DashboardSaleRow.vue'
import DashboardRefundRow from '../DashboardRefundRow.vue'

const mount: typeof baseMount = ((component: never, options: Record<string, unknown> = {}) =>
  baseMount(component, { ...options, global: { stubs: { RouterLink: RouterLinkStub } } })) as never

function makeSale(over: Partial<ConfirmedSaleRow> = {}): ConfirmedSaleRow {
  return {
    id: 'sale-1',
    folio: 'VTA-2025-0042',
    status: 'CONFIRMED',
    paymentStatus: 'PAID',
    deliveryStatus: 'DELIVERED',
    totalCents: 123_456,
    debtCents: 0,
    confirmedAt: '2025-03-01T12:30:00.000Z',
    dueDate: null,
    customer: { id: 'customer-1', name: 'María López' },
    cashier: { id: 'cashier-1', name: 'Caja Centro' },
    seller: null,
    paymentMethods: ['CASH'],
    ...over,
  }
}

function makeRefund(over: Partial<PendingRefundRow> = {}): PendingRefundRow {
  return {
    id: 'refund-1',
    saleId: 'sale-operational-id-001',
    method: 'card_credit',
    amountCents: 50_000,
    settledCents: 12_500,
    outstandingCents: 37_500,
    reason: 'CUSTOMER_REQUEST',
    status: 'PENDING',
    createdAt: '2025-03-02T01:15:00.000Z',
    ...over,
  }
}

describe('DashboardSaleRow — recent sale', () => {
  it('shows only authoritative sale fields with Mexico City event time', () => {
    const w = mount(DashboardSaleRow, { props: { sale: makeSale(), kind: 'recent' } })

    expect(w.text()).toContain('VTA-2025-0042')
    expect(w.text()).toContain('María López')
    expect(w.text()).toContain('$1,234.56')
    expect(w.text()).toContain('1 mar 2025, 06:30')
    expect(w.find('time').attributes('datetime')).toBe('2025-03-01T12:30:00.000Z')
  })

  it('names the customer first and says the status through a success StatusBadge', () => {
    const w = mount(DashboardSaleRow, { props: { sale: makeSale(), kind: 'recent' } })

    expect(w.find('.dashboard-row-description strong').text()).toBe('María López')
    const badge = w.find('.hf-status-badge')
    expect(badge.attributes('data-tone')).toBe('success')
    expect(badge.attributes('aria-label')).toBe('Estado: Venta confirmada')
    expect(w.find('[data-testid="dashboard-sale-row-amount"]').classes()).not.toContain('text-warning')
  })

  it('renders the null wire fallbacks without deriving an identifier or date', () => {
    const w = mount(DashboardSaleRow, {
      props: {
        sale: makeSale({ folio: null, confirmedAt: null, customer: null }),
        kind: 'recent',
      },
    })

    expect(w.text()).toContain('Sin folio')
    expect(w.text()).toContain('Fecha no disponible')
    expect(w.text()).toContain('Público en General')
    expect(w.find('time').exists()).toBe(false)
  })

  // AUTH-RRHH-24: the customer name is the one link to the sale; the folio stays text.
  it('keeps the operational folio plain text and opens the sale only from the customer name', () => {
    const w = mount(DashboardSaleRow, { props: { sale: makeSale(), kind: 'recent' } })

    const links = w.findAllComponents(RouterLinkStub)
    expect(links).toHaveLength(1)
    expect(links[0]!.text()).toBe('María López')
    expect(w.find('button').exists()).toBe(false)
    expect(w.attributes('tabindex')).toBeUndefined()
    expect(w.text()).toContain('Folio VTA-2025-0042')
  })
})

describe('DashboardSaleRow — debt sale', () => {
  it('shows backend debt cents and the logical due date without a derived total', () => {
    const w = mount(DashboardSaleRow, {
      props: {
        sale: makeSale({
          totalCents: 1_000_000,
          debtCents: 25_500,
          dueDate: '2025-03-31T00:00:00.000Z',
        }),
        kind: 'debt',
      },
    })

    // A due date already past in Mexico City reads as overdue (AUTH-RRHH-12).
    expect(w.text()).toContain('Deuda vencida')
    expect(w.text()).toContain('$255.00')
    expect(w.text()).toContain('Venció 31/03/2025')
    expect(w.text()).not.toContain('$10,000.00')
  })

  it('uses a visible text cue in addition to the warning color and handles no due date', () => {
    const w = mount(DashboardSaleRow, {
      props: { sale: makeSale({ debtCents: 1, dueDate: null }), kind: 'debt' },
    })

    const amount = w.find('[data-testid="dashboard-sale-row-amount"]')
    expect(amount.text()).toContain('Deuda pendiente')
    const badge = amount.find('.hf-status-badge')
    expect(badge.attributes('data-tone')).toBe('warning')
    expect(badge.attributes('aria-label')).toBe('Estado: Deuda pendiente')
    expect(w.text()).toContain('Sin fecha de vencimiento')
  })
})

describe('DashboardRefundRow — pending refund', () => {
  it('shows the backend outstanding cents, method, reason and Mexico City time, never an id', () => {
    const w = mount(DashboardRefundRow, { props: { refund: makeRefund() } })

    expect(w.text()).not.toContain('sale-operational-id-001')
    // The payload has no customer or seller: the row is named by what it is and when it arose.
    expect(w.find('.dashboard-row-description > strong').text()).toBe('Reembolso del 1 mar 2025, 19:15')
    expect(w.text()).toContain('$375.00')
    expect(w.text()).toContain('Tarjeta de crédito')
    expect(w.text()).toContain('Solicitud del cliente')
    expect(w.text()).toContain('1 mar 2025, 19:15')
    expect(w.find('time').attributes('datetime')).toBe('2025-03-02T01:15:00.000Z')
  })

  it('says it is pending through a warning StatusBadge', () => {
    const w = mount(DashboardRefundRow, { props: { refund: makeRefund() } })

    const badge = w.find('.hf-status-badge')
    expect(badge.attributes('data-tone')).toBe('warning')
    expect(badge.attributes('aria-label')).toBe('Estado: Pendiente')
  })

  it.each([
    ['cash', 'Efectivo'],
    ['card_credit', 'Tarjeta de crédito'],
    ['card_debit', 'Tarjeta de débito'],
    ['transfer', 'Transferencia'],
    ['credit', 'Saldo a favor / crédito'],
  ] as const)('labels method %s without exposing a raw enum', (method, label) => {
    const w = mount(DashboardRefundRow, { props: { refund: makeRefund({ method }) } })

    expect(w.text()).toContain(label)
  })

  it.each([
    ['CUSTOMER_REQUEST', 'Solicitud del cliente'],
    ['ORDER_ERROR', 'Error en el pedido'],
    ['OUT_OF_STOCK', 'Sin existencias'],
    ['DUPLICATE_SALE', 'Venta duplicada'],
    ['OTHER', 'Otro'],
  ] as const)('labels reason %s as visible text', (reason, label) => {
    const w = mount(DashboardRefundRow, { props: { refund: makeRefund({ reason }) } })

    expect(w.text()).toContain(label)
  })

  it('opens «Reembolsos pendientes» and never invents a combined refund total', () => {
    const w = mount(DashboardRefundRow, { props: { refund: makeRefund() } })

    expect(w.getComponent(RouterLinkStub).props('to')).toBe('/pos/reembolsos')
    expect(w.find('button').exists()).toBe(false)
    expect(w.text()).not.toContain('$500.00')
    expect(w.text()).not.toContain('$125.00')
    expect(w.text()).not.toMatch(/total|liquidado|porcentaje|%/i)
  })
})
