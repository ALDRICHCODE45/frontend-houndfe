import { describe, expect, it } from 'vitest'
import type { SupportReport, SupportReportGroup } from '../../interfaces/support-policy.types'
import {
  buildSupportReportView,
  formatSupportReportDay,
  formatSupportReportPeriod,
  mapSupportReportError,
  supportReportPresetRange,
  supportReportRangeFromDays,
  validateSupportReportRange,
} from '../supportReport'

// 2026-12-02 03:00 UTC is still 1 dic in Mexico City (UTC−6).
const LATE_NIGHT_UTC = Date.UTC(2026, 11, 2, 3, 0)
const NOON = Date.UTC(2026, 11, 2, 18, 0)

const group = (key: string, orders: number, costCents: number, supportCents: number, manualAdjustmentCents = 0): SupportReportGroup => ({
  key,
  orders,
  costCents,
  supportCents,
  manualAdjustmentCents,
  chargedCents: costCents - supportCents - manualAdjustmentCents,
})

// Handoff 40 §8.2 example.
const byRule: SupportReport = {
  from: '2026-12-01',
  to: '2026-12-08',
  groupBy: 'rule',
  timeZone: 'America/Mexico_City',
  groups: [
    group('PER_PIECE', 12, 360000, 288000),
    group('FREE_FROM_TOTAL', 3, 75000, 75000),
    group('PERCENT_OF_COST', 0, 0, 0),
    group('FIXED_PER_ORDER', 0, 0, 0),
    group('NO_SUPPORT', 4, 32000, 0, 2000),
    group('LEGACY', 1, 20000, 12000),
    group('MANUAL_ADJUSTMENT', 1, 8000, 0, 2000),
  ],
  totals: { orders: 20, costCents: 487000, supportCents: 375000, chargedCents: 110000, manualAdjustmentCents: 2000 },
}

describe('supportReportPresetRange (CDMX dates, [from, to))', () => {
  it('«Últimos 30 días» ends today and sends tomorrow as the exclusive end', () => {
    expect(supportReportPresetRange('last30Days', NOON)).toEqual({ from: '2026-11-03', to: '2026-12-03' })
  })

  it('«Este mes» runs from the 1st through today', () => {
    expect(supportReportPresetRange('thisMonth', NOON)).toEqual({ from: '2026-12-01', to: '2026-12-03' })
  })

  it('«Mes anterior» is the whole previous month', () => {
    expect(supportReportPresetRange('previousMonth', NOON)).toEqual({ from: '2026-11-01', to: '2026-12-01' })
  })

  it('resolves «today» in Mexico City, not in UTC', () => {
    expect(supportReportPresetRange('thisMonth', LATE_NIGHT_UTC)).toEqual({ from: '2026-12-01', to: '2026-12-02' })
  })
})

describe('custom days', () => {
  it('one picked day is from=D&to=D+1', () => {
    expect(supportReportRangeFromDays('2026-12-01', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-02' })
  })

  it('keeps `to` empty until the last day is picked', () => {
    expect(supportReportRangeFromDays('2026-12-01', null)).toEqual({ from: '2026-12-01', to: '' })
  })
})

describe('validateSupportReportRange (≤ 366 days)', () => {
  it('accepts exactly 366 days and rejects 367', () => {
    expect(validateSupportReportRange({ from: '2025-12-01', to: '2026-12-02' })).toBeNull()
    expect(validateSupportReportRange({ from: '2025-12-01', to: '2026-12-03' })).toBe('El periodo puede ser de hasta 366 días.')
  })

  it('asks for both days while the range is incomplete', () => {
    expect(validateSupportReportRange({ from: '2026-12-01', to: '' })).toBe('Elige el primer y el último día del periodo.')
  })

  it('rejects a reversed range', () => {
    expect(validateSupportReportRange({ from: '2026-12-05', to: '2026-12-01' })).toBe('El último día no puede ser anterior al primero.')
  })
})

describe('labels', () => {
  it('reads the last included day', () => {
    expect(formatSupportReportPeriod('2026-11-03', '2026-12-03')).toBe('3 nov – 2 dic 2026')
    expect(formatSupportReportPeriod('2026-12-01', '2026-12-02')).toBe('1 dic 2026')
    expect(formatSupportReportPeriod('2025-12-20', '2026-01-05')).toBe('20 dic 2025 – 4 ene 2026')
  })

  it('names a day with its weekday', () => {
    expect(formatSupportReportDay('2026-12-02')).toBe('mié 2 dic')
    expect(formatSupportReportDay('2026-11-29')).toBe('dom 29 nov')
  })
})

describe('buildSupportReportView', () => {
  it('splits the orders by rule and keeps «Ajustes de gerente» apart, never summed', () => {
    const view = buildSupportReportView(byRule)
    expect(view.rows.map((row) => row.label)).toEqual([
      'Por pieza',
      'Envío gratis por monto',
      '% del envío',
      'Fijo por pedido',
      'Sin apoyo',
      'Regla anterior',
    ])
    expect(view.rows.reduce((sum, row) => sum + row.orders, 0)).toBe(byRule.totals.orders)
    expect(view.manual).toEqual({ label: 'Ajustes de gerente', orders: 1, manualAdjustmentCents: 2000 })
  })

  it('apoyo otorgado = support of the policy + manager adjustments, from the totals', () => {
    const { totals } = buildSupportReportView(byRule)
    expect(totals.grantedCents).toBe(377000)
    expect(totals.policyCents).toBe(375000)
    expect(totals.manualCents).toBe(2000)
    expect(totals.orders).toBe(20)
    expect(totals.averageCents).toBe(18850)
  })

  it('each row carries its granted support and its share of the total', () => {
    const [perPiece, , , , noSupport] = buildSupportReportView(byRule).rows
    expect(perPiece).toMatchObject({ key: 'PER_PIECE', grantedCents: 288000, costCents: 360000, chargedCents: 72000 })
    expect(perPiece!.sharePercent).toBeCloseTo(76.39, 1)
    expect(noSupport).toMatchObject({ grantedCents: 2000, chargedCents: 30000 })
  })

  it('labels channels (CHATBOT = ONLINE sales) and days', () => {
    const channel = buildSupportReportView({
      ...byRule,
      groupBy: 'channel',
      groups: [group('POS', 15, 400000, 300000), group('CHATBOT', 5, 87000, 75000)],
    })
    expect(channel.rows.map((row) => row.label)).toEqual(['Punto de venta', 'Chatbot'])
    expect(channel.manual).toBeNull()

    const day = buildSupportReportView({
      ...byRule,
      groupBy: 'day',
      groups: [group('2026-11-29', 1, 100, 50), group('2026-11-30', 0, 0, 0)],
    })
    expect(day.rows.map((row) => [row.label, row.weekend])).toEqual([['dom 29 nov', true], ['lun 30 nov', false]])
  })

  it('an empty period has zero average and zero shares', () => {
    const empty = buildSupportReportView({
      ...byRule,
      groupBy: 'channel',
      groups: [group('POS', 0, 0, 0), group('CHATBOT', 0, 0, 0)],
      totals: { orders: 0, costCents: 0, supportCents: 0, chargedCents: 0, manualAdjustmentCents: 0 },
    })
    expect(empty.totals.averageCents).toBe(0)
    expect(empty.rows.every((row) => row.sharePercent === 0)).toBe(true)
  })
})

describe('mapSupportReportError', () => {
  const failure = (status: number, data: unknown = {}) => ({ response: { status, data } })

  it('403 is forbidden', () => {
    expect(mapSupportReportError(failure(403)).kind).toBe('forbidden')
  })

  it('400 SUPPORT_REPORT_INVALID OUT_OF_RANGE explains the 366-day limit', () => {
    const outcome = mapSupportReportError(
      failure(400, { statusCode: 400, code: 'SUPPORT_REPORT_INVALID', details: { field: 'to', rule: 'OUT_OF_RANGE' } }),
    )
    expect(outcome).toEqual({ kind: 'invalid', message: 'El periodo puede ser de hasta 366 días.' })
  })

  it('anything else is a retryable failure', () => {
    expect(mapSupportReportError(new Error('Network Error')).kind).toBe('unknown')
  })
})
