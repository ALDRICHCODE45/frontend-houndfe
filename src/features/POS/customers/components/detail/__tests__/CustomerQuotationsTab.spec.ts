/**
 * Handoff 46: the customer's «Cotizaciones» tab names each quotation by its backend folio
 * (C-YYYYMM-NNNNNN), like the quotations list; a row without one reads «Sin folio», never the id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerQuotationsTab from '../CustomerQuotationsTab.vue'

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))
const api = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('@/features/POS/quotations/api/quotation.api', () => ({ quotationApi: { list: api.list } }))

const row = (id: string, folio: string | null) => ({
  id,
  folio,
  status: 'DRAFT',
  totalCents: 100,
  createdAt: '2026-11-20T19:31:02.000Z',
  expiresAt: '2026-12-20T19:31:02.000Z',
})

let wrapper: VueWrapper | undefined
async function mountTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  wrapper = mountWithUApp(CustomerQuotationsTab, {
    attachTo: document.body,
    props: { customerId: 'c-1' },
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  await flushPromises()
}

beforeEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  api.list.mockReset().mockResolvedValue({
    data: [
      row('0f1e2d3c-0000-0000-0000-000000000000', 'C-202612-000045'),
      row('c55bed88-2aad-4b74-a4bd-2a8c4611e6ef', null),
    ],
    pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
  })
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('CustomerQuotationsTab — folio (handoff 46)', () => {
  it('shows the folio as the row link that opens the quotation by id', async () => {
    await mountTab()
    const link = document.body.querySelector('[data-testid="customer-quotation-0f1e2d3c-0000-0000-0000-000000000000"]')
    expect(link?.textContent?.trim()).toBe('C-202612-000045')
    expect(link?.getAttribute('href')).toBe('/pos/cotizaciones/0f1e2d3c-0000-0000-0000-000000000000')
  })

  it('reads «Sin folio» for a row without one, never the internal id', async () => {
    await mountTab()
    const link = document.body.querySelector('[data-testid="customer-quotation-c55bed88-2aad-4b74-a4bd-2a8c4611e6ef"]')
    expect(link?.textContent?.trim()).toBe('Sin folio')
    expect(document.body.querySelector('[data-testid="customer-tab-cotizaciones"]')?.textContent).not.toMatch(
      /COT-|c55bed88/i,
    )
  })
})

describe('CustomerQuotationsTab — Spanish pager', () => {
  it('names the pager buttons in Spanish, like the shared pagination', async () => {
    api.list.mockResolvedValue({
      data: [row('0f1e2d3c-0000-0000-0000-000000000000', 'C-202612-000045')],
      pagination: { page: 1, limit: 10, total: 30, totalPages: 3 },
    })
    await mountTab()
    const tab = document.body.querySelector('[data-testid="customer-tab-cotizaciones"]')!
    const labels = [...tab.querySelectorAll('nav button, nav a')].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual(
      expect.arrayContaining(['Primera página', 'Página anterior', 'Página 1', 'Página siguiente', 'Última página']),
    )
    expect(tab.innerHTML).not.toMatch(/First Page|Previous Page|Next Page|Last Page|"Page \d/)
  })
})
