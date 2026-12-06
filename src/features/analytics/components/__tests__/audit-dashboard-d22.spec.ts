/**
 * D22 / AUTH-RRHH-10 (backend handoff 55 §6): «Brutas = productos; netas =
 * brutas − descuentos − devoluciones; el envío en una línea aparte.» The
 * dashboard shows the server breakdown as sent and never recomputes it.
 */
import { describe, expect, it, vi } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { BranchSalesSummaryResponse } from '../../interfaces/branch-sales-summary.types'
import { parseBranchSalesTimeseriesResponse } from '../../interfaces/branch-sales-timeseries.types'
import { getBranchSalesTimeseriesMetric } from '../../utils/branchSalesTimeseries.utils'

vi.mock('@unovis/vue', () => ({
  VisXYContainer: { template: '<div><slot /></div>' },
  VisArea: { template: '<div />' },
  VisLine: { template: '<div />' },
}))

import BranchSalesSummaryMetrics from '../BranchSalesSummaryMetrics.vue'

const SUMMARY: BranchSalesSummaryResponse = {
  timeZone: 'America/Mexico_City', from: '2026-12-01', to: '2026-12-06',
  grossSalesCents: 900_000, discountsCents: 50_000, returnsCents: 30_000,
  netSalesCents: 820_000, shippingCents: 15_000,
  collectedCents: 835_000, outstandingDebtCents: 0, saleCount: 10, averageTicketCents: 82_000,
  settledRefundsCents: 0, pendingRefundObligationsCents: 0,
}

function breakdownRows(summary: BranchSalesSummaryResponse) {
  const w = mountWithUApp(BranchSalesSummaryMetrics, { props: { summary } })
  return {
    w,
    rows: w.findAll('[data-testid="branch-summary-breakdown"] tr').map((row) =>
      row.findAll('th, td').map((cell) => cell.text())),
  }
}

describe('D22 — sales breakdown', () => {
  it('lists gross, discounts, returns, net and shipping apart, as the server sends them', () => {
    const { rows } = breakdownRows(SUMMARY)
    expect(rows).toEqual([
      ['Ventas brutas (productos)', '$9,000.00'],
      ['Descuentos', '−$500.00'],
      ['Devoluciones', '−$300.00'],
      ['Ventas netas', '$8,200.00'],
      ['Envíos (aparte)', '$150.00'],
    ])
  })

  it('net sales and the average ticket say they leave shipping out', () => {
    const { w } = breakdownRows(SUMMARY)
    expect(w.find('[data-testid="branch-summary-net-sales-hint"]').text())
      .toBe('Ventas brutas menos descuentos y devoluciones. Sin envío.')
    const ticket = w.findAll('[data-testid="branch-summary-kpi-card"]')
      .find((card) => card.text().includes('Ticket promedio'))!
    expect(ticket.find('[data-testid="branch-summary-kpi-hint"]').text())
      .toBe('Ventas netas entre la cantidad de ventas. Sin envío.')
  })

  it('an older payload without the breakdown keeps the previous wording and no breakdown', () => {
    const { discountsCents: _d, returnsCents: _r, shippingCents: _s, ...legacy } = SUMMARY
    const { w, rows } = breakdownRows(legacy)
    expect(rows).toEqual([])
    expect(w.find('[data-testid="branch-summary-net-sales-hint"]').text())
      .toBe('Total de los tickets después de descuentos. Incluye el envío.')
  })
})

describe('D22 — daily series', () => {
  const point = {
    date: '2026-12-01', grossSalesCents: 900_000, discountsCents: 50_000, returnsCents: 30_000,
    netSalesCents: 820_000, shippingCents: 15_000, collectedCents: 835_000, outstandingDebtCents: 0,
    saleCount: 10, averageTicketCents: 82_000,
  }

  it('accepts the daily points with discounts, returns and shipping', () => {
    const parsed = parseBranchSalesTimeseriesResponse(
      { timeZone: 'America/Mexico_City', from: '2026-12-01', to: '2026-12-02', interval: 'day', points: [point] },
      { from: '2026-12-01', to: '2026-12-02', interval: 'day' },
    )
    expect(parsed.points[0]).toEqual(point)
  })

  it('describes daily net sales and average ticket without shipping', () => {
    expect(getBranchSalesTimeseriesMetric('netSalesCents').description)
      .toBe('Ventas netas: brutas menos descuentos y devoluciones de las ventas confirmadas cada día. Sin envío.')
    expect(getBranchSalesTimeseriesMetric('grossSalesCents').description)
      .toBe('Productos de las ventas confirmadas cada día, antes de descuentos. Sin envío.')
    expect(getBranchSalesTimeseriesMetric('averageTicketCents').description)
      .toBe('Ventas netas entre la cantidad de ventas de cada día. Sin envío.')
  })
})
