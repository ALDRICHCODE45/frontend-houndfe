/**
 * linked-customers T4 (S5; handoff 76 §7.1): «Historial de sucursales» of a customer — skeleton,
 * error with «Reintentar», empty, one line per event (one verb, who · when), «Cargar más» paging and
 * a failed page that keeps what was loaded and offers «Reintentar».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerLinkHistory from '../linked/CustomerLinkHistory.vue'
import type { CustomerHistoryEvent } from '../../interfaces/customer-links.types'

const api = vi.hoisted(() => ({ linkHistory: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({ ...(await importOriginal<object>()), customerLinksApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 'centro' }) }))

const event = (id: string, over: Partial<CustomerHistoryEvent> = {}): CustomerHistoryEvent => ({
  id, at: '2026-11-03T02:43:00.000Z', op: 'DECISION', status: 'DISTINCT', reason: null, code: null, byName: 'Ana López',
  source: { tenantId: 'centro', name: 'Sucursal Centro', customerId: 'c1', customerName: 'Roberto' },
  target: { tenantId: 'norte', name: 'Sucursal Norte', customerId: null, customerName: 'Roberto P.' },
  keys: { applied: [], excluded: [] }, warnings: [], ...over,
})

let queryClient: QueryClient
function mountHistory() {
  return mountWithUApp(CustomerLinkHistory, {
    attachTo: document.body,
    props: { open: true, customerId: 'c1', customerName: 'Roberto' },
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
}
const text = () => document.body.textContent ?? ''
const buttonByText = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  api.linkHistory.mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('CustomerLinkHistory', () => {
  it('lists one line per event with who and when', async () => {
    api.linkHistory.mockResolvedValue({ items: [event('e1'), event('e2', { op: 'APPLY', status: 'APPLIED', keys: { applied: ['phone'], excluded: [] }, byName: null })], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(text()).toContain('Historial de sucursales')
    const items = document.querySelectorAll('[data-testid="customer-link-history-event"]')
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toContain('Marcó «Es otro cliente» con Roberto P. (Sucursal Norte)')
    expect(items[0]!.textContent).toContain('por Ana López · 2 nov, 20:43')
    expect(items[1]!.textContent).toContain('Aplicó Teléfono en Sucursal Norte')
    expect(items[1]!.textContent).toContain('por un usuario')
    expect(buttonByText('Cargar más')).toBeUndefined()
  })

  it('empty: says there is nothing yet', async () => {
    api.linkHistory.mockResolvedValue({ items: [], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(text()).toContain('Sin movimientos')
    expect(text()).toContain('Todavía no hay movimientos entre sucursales para este cliente.')
  })

  it('error: says it in words and retries', async () => {
    api.linkHistory.mockRejectedValueOnce({ response: { status: 500 } }).mockResolvedValueOnce({ items: [event('e1')], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(text()).toContain('No se pudo cargar el historial')
    buttonByText('Reintentar')!.click()
    await flushPromises()
    expect(document.querySelectorAll('[data-testid="customer-link-history-event"]')).toHaveLength(1)
  })

  it('pages with «Cargar más»; a failed page keeps what was loaded and offers «Reintentar»', async () => {
    api.linkHistory
      .mockResolvedValueOnce({ items: [event('e1')], nextCursor: 'n2' })
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValueOnce({ items: [event('e2')], nextCursor: null })
    mountHistory()
    await flushPromises()
    buttonByText('Cargar más')!.click()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenLastCalledWith('c1', 'n2')
    expect(document.querySelectorAll('[data-testid="customer-link-history-event"]')).toHaveLength(1)
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('No se pudieron cargar más movimientos.')
    buttonByText('Reintentar')!.click()
    await flushPromises()
    expect(document.querySelectorAll('[data-testid="customer-link-history-event"]')).toHaveLength(2)
    expect(buttonByText('Cargar más')).toBeUndefined()
  })
})
