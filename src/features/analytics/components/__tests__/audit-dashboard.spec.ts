/**
 * Dashboard audit fixes, dates in America/Mexico_City:
 * AUTH-RRHH-11 «Hasta» is the last day included and one day is a valid range;
 * AUTH-RRHH-24 a one-day period reads once; AUTH-RRHH-10/D22 each sales figure
 * says what it counts; AUTH-RRHH-12 an overdue debt says so.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { ConfirmedSaleRow } from '@/features/POS/sales/interfaces/sale.types'
import type { BranchSalesSummaryResponse } from '../../interfaces/branch-sales-summary.types'

vi.mock('@unovis/vue', () => ({
  VisXYContainer: { template: '<div><slot /></div>' },
  VisArea: { template: '<div />' },
  VisLine: { template: '<div />' },
}))

import BranchSalesSummaryFilters from '../BranchSalesSummaryFilters.vue'
import BranchSalesSummaryMetrics from '../BranchSalesSummaryMetrics.vue'
import DashboardSaleRow from '../DashboardSaleRow.vue'

function mountFilters(props: Record<string, unknown>) {
  return mountWithUApp(BranchSalesSummaryFilters, {
    props,
    global: { stubs: { Popover: { template: '<div><slot /><slot name="content" /></div>' } } },
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('AUTH-RRHH-11 — «Hasta» includes its day', () => {
  it('labels both ends as included days', () => {
    const w = mountFilters({ from: '2026-12-01', to: '2026-12-06' })
    expect(w.findAll('label').map((label) => label.text())).toEqual(['Desde', 'Hasta'])
    expect(w.text()).toContain('El periodo incluye los días «Desde» y «Hasta».')
    expect(w.text()).not.toContain('excluyente')
  })

  it('shows the last included day in «Hasta», matching the header', () => {
    const w = mountFilters({ from: '2026-12-01', to: '2026-12-06' })
    const toField = w.findAllComponents({ name: 'InputDate' })[1]!
    expect(String(toField.props('modelValue'))).toBe('2026-12-05')
    expect(w.find('.dashboard-period-meta').text()).toContain('1 dic – 5 dic 2026')
  })

  it('choosing the same day in «Desde» and «Hasta» asks for exactly that day', async () => {
    const w = mountFilters({ from: '2026-12-01', to: '2026-12-06' })
    const cell = w.find('[data-testid="branch-summary-to-calendar"] [data-value="2026-12-01"]')
    await cell.trigger('click')
    await flushPromises()
    // The view and the API keep the exclusive boundary: one day = [1 Dec, 2 Dec).
    expect(w.emitted('update:to')).toEqual([['2026-12-02']])
  })
})

describe('AUTH-RRHH-24 — period header', () => {
  it('reads a one-day period once', () => {
    const w = mountFilters({ from: '2026-12-05', to: '2026-12-06' })
    expect(w.find('.dashboard-period-meta').text()).toBe('5 dic 2026')
  })

  it('never shows the technical boundary strings for an inverted range', () => {
    const w = mountFilters({ from: '2026-12-03', to: '2026-12-02' })
    const label = w.find('.dashboard-period-meta').text()
    expect(label).not.toContain('→')
    expect(label).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(label).toBe('3 dic 2026 – 1 dic 2026')
  })
})

const SUMMARY: BranchSalesSummaryResponse = {
  timeZone: 'America/Mexico_City', from: '2026-12-01', to: '2026-12-06',
  grossSalesCents: 783_700, netSalesCents: 795_264, collectedCents: 795_264,
  outstandingDebtCents: 0, saleCount: 10, averageTicketCents: 79_526,
  settledRefundsCents: 0, pendingRefundObligationsCents: 0,
}

describe('AUTH-RRHH-10 / D22 — each sales figure says what it counts', () => {
  it('explains gross and net sales with the fields the API sends today', () => {
    const w = mountWithUApp(BranchSalesSummaryMetrics, { props: { summary: SUMMARY } })
    expect(w.find('[data-testid="branch-summary-net-sales-hint"]').text())
      .toBe('Total de los tickets después de descuentos. Incluye el envío.')
    const gross = w.findAll('[data-testid="branch-summary-kpi-card"]')
      .find((card) => card.text().includes('Ventas brutas'))!
    expect(gross.find('[data-testid="branch-summary-kpi-hint"]').text())
      .toBe('Productos vendidos antes de descuentos. Sin envío.')
  })
})

function debtSale(dueDate: string | null): ConfirmedSaleRow {
  return {
    id: 's1', folio: 'A-202611-000003', status: 'CONFIRMED', paymentStatus: 'PARTIAL',
    deliveryStatus: 'DELIVERED', totalCents: 159_900, debtCents: 159_900,
    confirmedAt: '2026-11-14T18:00:00.000Z', dueDate,
    customer: { id: 'c1', name: 'María López' }, cashier: null, seller: null, paymentMethods: [],
  } as unknown as ConfirmedSaleRow
}

describe('AUTH-RRHH-12 — an overdue debt is marked', () => {
  // 2026-12-06 03:00 UTC is still 5 Dec in Mexico City.
  const LATE_DEC_5_MX = Date.parse('2026-12-06T03:00:00Z')

  it('marks a due date before today (Mexico City) as overdue', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(LATE_DEC_5_MX)
    const w = mountWithUApp(DashboardSaleRow, { props: { sale: debtSale('2026-11-21T00:00:00.000Z'), kind: 'debt' } })
    expect(w.text()).toContain('Venció 21/11/2026')
    expect(w.find('.hf-status-badge').text()).toBe('Deuda vencida')
  })

  it('a debt due today is not overdue yet', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(LATE_DEC_5_MX)
    const w = mountWithUApp(DashboardSaleRow, { props: { sale: debtSale('2026-12-05T00:00:00.000Z'), kind: 'debt' } })
    expect(w.text()).toContain('Vence 05/12/2026')
    expect(w.find('.hf-status-badge').text()).toBe('Deuda pendiente')
  })
})

describe('AUTH-RRHH-24 — a sale row opens its sale', () => {
  it('links the customer name to the sale detail', () => {
    const w = mountWithUApp(DashboardSaleRow, {
      props: { sale: debtSale(null), kind: 'recent' },
      global: { stubs: { RouterLink: RouterLinkStub } },
    })
    const link = w.findComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({ name: 'pos-sale-detail', params: { id: 's1' } })
    expect(link.text()).toBe('María López')
  })
})
