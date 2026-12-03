import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { CalendarDate } from '@internationalized/date'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupportReportPanel from '../SupportReportPanel.vue'
import { supportPolicyApi } from '../../api/supportPolicy.api'
import type { SupportReport, SupportReportGroup, SupportReportQuery } from '../../interfaces/support-policy.types'

vi.mock('../../api/supportPolicy.api', () => ({
  supportPolicyApi: { getPolicy: vi.fn(), publish: vi.fn(), listVersions: vi.fn(), preview: vi.fn(), report: vi.fn() },
}))

// Today is mié 2 dic 2026 in Mexico City.
const NOW = Date.UTC(2026, 11, 2, 18, 0)

const group = (key: string, orders: number, costCents: number, supportCents: number, manualAdjustmentCents = 0): SupportReportGroup => ({
  key,
  orders,
  costCents,
  supportCents,
  manualAdjustmentCents,
  chargedCents: costCents - supportCents - manualAdjustmentCents,
})
const totals = { orders: 20, costCents: 487000, supportCents: 375000, chargedCents: 110000, manualAdjustmentCents: 2000 }
const zeroTotals = { orders: 0, costCents: 0, supportCents: 0, chargedCents: 0, manualAdjustmentCents: 0 }

function dayGroups(from: string, count: number): SupportReportGroup[] {
  const start = new CalendarDate(Number(from.slice(0, 4)), Number(from.slice(5, 7)), Number(from.slice(8, 10)))
  return Array.from({ length: count }, (_, index) => {
    const key = start.add({ days: index }).toString()
    return index === count - 1 ? group(key, 20, 487000, 375000, 2000) : group(key, 0, 0, 0)
  })
}

function answer(query: SupportReportQuery, empty = false): SupportReport {
  const base = { from: query.from, to: query.to, groupBy: query.groupBy, timeZone: 'America/Mexico_City' }
  if (empty) {
    const keys = query.groupBy === 'channel' ? ['POS', 'CHATBOT'] : ['2026-12-01', '2026-12-02']
    return { ...base, groups: keys.map((key) => group(key, 0, 0, 0)), totals: zeroTotals }
  }
  if (query.groupBy === 'rule') {
    return {
      ...base,
      groups: [
        group('PER_PIECE', 12, 360000, 288000),
        group('FREE_FROM_TOTAL', 3, 75000, 75000),
        group('PERCENT_OF_COST', 0, 0, 0),
        group('FIXED_PER_ORDER', 0, 0, 0),
        group('NO_SUPPORT', 4, 32000, 0, 2000),
        group('LEGACY', 1, 20000, 12000),
        group('MANUAL_ADJUSTMENT', 1, 8000, 0, 2000),
      ],
      totals,
    }
  }
  if (query.groupBy === 'channel') {
    return { ...base, groups: [group('POS', 15, 400000, 300000, 2000), group('CHATBOT', 5, 87000, 75000)], totals }
  }
  return { ...base, groups: dayGroups(query.from, 30), totals }
}

const dispose: Array<() => void> = []

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const root = mount(
    defineComponent({ setup: () => () => h(UApp, null, { default: () => h(SupportReportPanel, { tenantId: 't-1' }) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  dispose.push(() => { root.unmount(); client.clear() })
  return root
}

const lastQuery = () => vi.mocked(supportPolicyApi.report).mock.lastCall?.[0]
const radio = (wrapper: ReturnType<typeof setup>, label: string) =>
  wrapper.findAll('[role="radio"]').find((item) => item.text() === label)!
const preset = (wrapper: ReturnType<typeof setup>, label: string) =>
  wrapper.findAll('[data-testid="support-report-preset"]').find((item) => item.text() === label)!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.resetAllMocks()
  vi.mocked(supportPolicyApi.report).mockImplementation(async (query) => answer(query))
})
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('SupportReportPanel — period and totals (S9)', () => {
  it('opens on «Últimos 30 días» by day: [from, to) in CDMX dates', async () => {
    const wrapper = setup()
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-11-03', to: '2026-12-03', groupBy: 'day' })
    expect(preset(wrapper, 'Últimos 30 días').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="support-report-period"]').text()).toContain('3 nov – 2 dic 2026')
  })

  it('shows apoyo otorgado (policy + manager adjustments), pedidos and promedio por pedido', async () => {
    const wrapper = setup()
    await flushPromises()
    const kpis = wrapper.get('[data-testid="support-report-kpis"]').text()
    expect(kpis).toContain('Apoyo otorgado')
    expect(kpis).toContain('$3,770.00')
    expect(kpis).toContain('Pedidos')
    expect(kpis).toContain('20')
    expect(kpis).toContain('Promedio por pedido')
    expect(kpis).toContain('$188.50')
    expect(kpis).toContain('$20.00 de ajustes de gerente')
  })

  it('by day: a bar chart with an accessible summary and the table newest first with the totals row', async () => {
    const wrapper = setup()
    await flushPromises()
    const chart = wrapper.get('[data-testid="support-report-chart"]')
    expect(chart.attributes('role')).toBe('img')
    expect(chart.attributes('aria-label')).toContain('mié 2 dic')
    expect(chart.findAll('rect[data-bar]')).toHaveLength(30)
    const rows = wrapper.findAll('[data-testid="support-report-table"] tbody tr')
    expect(rows).toHaveLength(30)
    expect(rows[0]!.text()).toContain('mié 2 dic')
    expect(rows[0]!.text()).toContain('$3,770.00')
    const foot = wrapper.get('[data-testid="support-report-table"] tfoot').text()
    expect(foot).toContain('Total del periodo')
    expect(foot).toContain('$3,770.00')
  })

  it('a preset asks again for its period', async () => {
    const wrapper = setup()
    await flushPromises()
    await preset(wrapper, 'Mes anterior').trigger('click')
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-11-01', to: '2026-12-01', groupBy: 'day' })
    await preset(wrapper, 'Este mes').trigger('click')
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-12-01', to: '2026-12-03', groupBy: 'day' })
  })
})

describe('SupportReportPanel — group by', () => {
  it('Canal: Punto de venta and Chatbot with their share', async () => {
    const wrapper = setup()
    await flushPromises()
    await radio(wrapper, 'Canal').trigger('click')
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-11-03', to: '2026-12-03', groupBy: 'channel' })
    const rows = wrapper.findAll('[data-testid="support-report-table"] tbody tr')
    expect(rows.map((row) => row.find('th, td').text())).toEqual(['Punto de venta', 'Chatbot'])
    expect(rows[0]!.text()).toContain('$3,020.00')
    expect(wrapper.find('[data-testid="support-report-chart"]').exists()).toBe(false)
    expect(rows[0]!.find('[data-testid="support-report-share"]').exists()).toBe(true)
  })

  it('Regla: Spanish labels; «Ajustes de gerente» apart and not added to the total', async () => {
    const wrapper = setup()
    await flushPromises()
    await radio(wrapper, 'Regla').trigger('click')
    await flushPromises()
    expect(lastQuery()?.groupBy).toBe('rule')
    const labels = wrapper.findAll('[data-testid="support-report-table"] tbody tr').map((row) => row.find('th, td').text())
    expect(labels).toEqual(['Por pieza', 'Envío gratis por monto', '% del envío', 'Fijo por pedido', 'Sin apoyo', 'Regla anterior'])
    expect(labels).not.toContain('Ajustes de gerente')
    const foot = wrapper.get('[data-testid="support-report-table"] tfoot').text()
    expect(foot).toContain('20')
    expect(foot).toContain('$3,770.00')
    const manual = wrapper.get('[data-testid="support-report-manual"]').text()
    expect(manual).toContain('Ajustes de gerente')
    expect(manual).toContain('1 pedido')
    expect(manual).toContain('$20.00')
  })
})

describe('SupportReportPanel — custom dates', () => {
  it('«Elegir fechas» uses the project calendar; one day sends from=D&to=D+1', async () => {
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('[data-testid="support-report-custom"]').trigger('click')
    expect(wrapper.find('input[type="date"]').exists()).toBe(false)
    wrapper.findComponent({ name: 'Calendar' }).vm.$emit('update:modelValue', {
      start: new CalendarDate(2026, 12, 1),
      end: new CalendarDate(2026, 12, 1),
    })
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-12-01', to: '2026-12-02', groupBy: 'day' })
    expect(wrapper.findAll('[data-testid="support-report-preset"]').every((item) => item.attributes('aria-pressed') === 'false')).toBe(true)
  })

  it('more than 366 days is refused before asking the server', async () => {
    const wrapper = setup()
    await flushPromises()
    const calls = vi.mocked(supportPolicyApi.report).mock.calls.length
    await wrapper.get('[data-testid="support-report-custom"]').trigger('click')
    wrapper.findComponent({ name: 'Calendar' }).vm.$emit('update:modelValue', {
      start: new CalendarDate(2025, 1, 1),
      end: new CalendarDate(2026, 6, 30),
    })
    await flushPromises()
    expect(wrapper.get('[data-testid="support-report-validation"]').text()).toBe('El periodo puede ser de hasta 366 días.')
    expect(vi.mocked(supportPolicyApi.report).mock.calls.length).toBe(calls)
  })
})

describe('SupportReportPanel — states (S6)', () => {
  it('loading keeps the space and says which period it loads', async () => {
    vi.mocked(supportPolicyApi.report).mockImplementation(() => new Promise(() => {}))
    const wrapper = setup()
    await flushPromises()
    const loading = wrapper.get('[data-testid="support-report-loading"]')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(loading.text()).toContain('Cargando el apoyo del 3 nov – 2 dic 2026')
  })

  it('a period without orders is empty, not an error, and offers «Ver últimos 30 días»', async () => {
    vi.mocked(supportPolicyApi.report).mockImplementation(async (query) => answer(query, true))
    const wrapper = setup()
    await flushPromises()
    await preset(wrapper, 'Este mes').trigger('click')
    await flushPromises()
    const empty = wrapper.get('[data-testid="support-report-empty"]')
    expect(empty.text()).toContain('Sin apoyo de envío en este periodo')
    expect(empty.attributes('role')).toBe('status')
    expect(wrapper.find('[data-testid="support-report-table"]').exists()).toBe(false)
    await empty.get('button').trigger('click')
    await flushPromises()
    expect(lastQuery()).toEqual({ from: '2026-11-03', to: '2026-12-03', groupBy: 'day' })
  })

  it('an error says retrying is safe and retries', async () => {
    vi.mocked(supportPolicyApi.report).mockRejectedValueOnce(new Error('Network Error'))
    const wrapper = setup()
    await flushPromises()
    const error = wrapper.get('[data-testid="support-report-error"]')
    expect(error.text()).toContain('No pudimos cargar el reporte')
    expect(error.text()).toContain('puedes reintentar sin riesgo')
    await error.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="support-report-kpis"]').exists()).toBe(true)
  })

  it('403 shows the lock and the permission to ask for', async () => {
    vi.mocked(supportPolicyApi.report).mockRejectedValue({ response: { status: 403, data: { statusCode: 403 } } })
    const wrapper = setup()
    await flushPromises()
    const forbidden = wrapper.get('[data-testid="support-report-forbidden"]')
    expect(forbidden.text()).toContain('No tienes acceso a este reporte')
    expect(forbidden.text()).toContain('«Ver apoyo de envío»')
    expect(forbidden.find('button').exists()).toBe(false)
  })
})
