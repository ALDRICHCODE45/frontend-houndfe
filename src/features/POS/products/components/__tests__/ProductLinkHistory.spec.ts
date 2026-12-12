/**
 * linked-products T7 (S5, S6; handoff 75 §8.1): «Historial de sucursales» of a product — states
 * (loading, empty, error with retry), one line per event with who and when, and «Cargar más» until
 * `nextCursor` is null.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkHistory from '../ProductLinkHistory.vue'
import { productLinksApi } from '../../api/product-links.api'
import type { LinkHistoryEvent } from '../../interfaces/product-links.types'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { linkHistory: vi.fn() } }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 'centro' }) }))

const api = vi.mocked(productLinksApi)

function event(id: string, overrides: Partial<LinkHistoryEvent> = {}): LinkHistoryEvent {
  return {
    id,
    at: '2026-11-03T02:43:00.000Z',
    op: 'COPY',
    status: 'CREATED',
    reason: null,
    code: null,
    by: { userId: 'u1', name: 'Ana López' },
    source: { tenantId: 'centro', name: 'Sucursal Centro', productId: 'p1', productName: 'Croquetas' },
    target: { tenantId: 'norte', name: 'Sucursal Norte', productId: 'n1', productName: 'Croquetas' },
    keys: { applied: [], excluded: [] },
    warnings: [],
    ...overrides,
  }
}

function mountHistory(open = true, client = new QueryClient({ defaultOptions: { queries: { retry: false } } }), props = reactive({ open })) {
  return mountWithUApp(ProductLinkHistory, {
    props: Object.assign(props, { productId: 'p1', productName: 'Croquetas' }),
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
}

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const titles = () => [...document.querySelectorAll('[data-testid="link-history-title"]')].map((el) => el.textContent?.trim())
const more = () => document.querySelector<HTMLButtonElement>('[data-testid="link-history-more"]')

beforeEach(() => {
  api.linkHistory.mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkHistory', () => {
  it('asks nothing while closed', async () => {
    api.linkHistory.mockResolvedValue({ items: [], nextCursor: null })
    mountHistory(false)
    await flushPromises()
    expect(api.linkHistory).not.toHaveBeenCalled()
  })

  it('shows a skeleton while loading', async () => {
    api.linkHistory.mockReturnValue(new Promise(() => {}))
    mountHistory()
    await flushPromises()
    expect(text()).toContain('Historial de sucursales')
    expect(document.querySelector('[data-testid="link-history-loading"]')).not.toBeNull()
  })

  it('empty: says there are no movements yet', async () => {
    api.linkHistory.mockResolvedValue({ items: [], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(text()).toContain('Todavía no hay movimientos entre sucursales para este producto.')
    expect(more()).toBeNull()
  })

  it('error: «Reintentar» asks again', async () => {
    api.linkHistory.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ items: [event('e1')], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(text()).toContain('No se pudo cargar el historial')
    document.querySelector<HTMLButtonElement>('[data-testid="link-history-retry"]')!.click()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenCalledTimes(2)
    expect(titles()).toEqual(['Creó una copia en Sucursal Norte'])
  })

  it('one line per event with who and the short date; the full date is its title', async () => {
    api.linkHistory.mockResolvedValue({
      items: [event('e1'), event('e2', { op: 'APPLY', status: 'APPLIED', by: null, keys: { applied: ['priceCents'], excluded: ['purchaseCost'] } })],
      nextCursor: null,
    })
    mountHistory()
    await flushPromises()
    expect(titles()).toEqual(['Creó una copia en Sucursal Norte', 'Aplicó Precio de venta en Sucursal Norte'])
    expect(text()).toContain('Sin aplicar: Costo')
    const metas = [...document.querySelectorAll('[data-testid="link-history-meta"]')].map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
    // «2 nov, 20:43» (the year shows only when it is not the current one).
    const short = formatShortDateTime('2026-11-03T02:43:00.000Z')
    expect(short).toMatch(/^2 nov( 2026)?, 20:43$/)
    expect(metas).toEqual([`por Ana López · ${short}`, `por un usuario · ${short}`])
    expect(document.querySelector('time')?.getAttribute('title')).toBe('2 de noviembre de 2026, 20:43')
  })

  it('«Cargar más» asks the next cursor until nextCursor is null', async () => {
    api.linkHistory
      .mockResolvedValueOnce({ items: [event('e1')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [event('e2')], nextCursor: 'c3' })
      .mockResolvedValueOnce({ items: [event('e3')], nextCursor: null })
    mountHistory()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenLastCalledWith('p1', null)
    more()!.click()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenLastCalledWith('p1', 'c2')
    more()!.click()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenLastCalledWith('p1', 'c3')
    expect(titles()).toHaveLength(3)
    expect(more()).toBeNull()
    expect(api.linkHistory).toHaveBeenCalledTimes(3)
  })

  it('a short empty page with a cursor is read on, never shown as empty', async () => {
    api.linkHistory
      .mockResolvedValueOnce({ items: [], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [event('e1')], nextCursor: null })
    mountHistory()
    await flushPromises()
    await flushPromises()
    expect(api.linkHistory).toHaveBeenLastCalledWith('p1', 'c2')
    expect(titles()).toEqual(['Creó una copia en Sucursal Norte'])
    expect(text()).not.toContain('Todavía no hay movimientos')
  })

  it('a failed next page keeps what loaded and offers to retry', async () => {
    api.linkHistory
      .mockResolvedValueOnce({ items: [event('e1')], nextCursor: 'c2' })
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ items: [event('e2')], nextCursor: null })
    mountHistory()
    await flushPromises()
    more()!.click()
    await flushPromises()
    expect(titles()).toHaveLength(1)
    expect(text()).toContain('No se pudieron cargar más movimientos.')
    expect(more()!.textContent?.trim()).toBe('Reintentar')
    more()!.click()
    await flushPromises()
    expect(titles()).toHaveLength(2)
    expect(more()).toBeNull()
  })

  it('reopening asks again only when the history is stale (an apply marked it)', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    api.linkHistory.mockResolvedValue({ items: [event('e1')], nextCursor: null })
    const props = reactive({ open: true })
    mountHistory(true, client, props)
    await flushPromises()
    expect(api.linkHistory).toHaveBeenCalledTimes(1)
    props.open = false
    await nextTick()
    props.open = true
    await flushPromises()
    expect(api.linkHistory).toHaveBeenCalledTimes(1)
    props.open = false
    await nextTick()
    await client.invalidateQueries({ queryKey: ['products', 'centro', 'link-history', 'p1'], refetchType: 'none' })
    props.open = true
    await flushPromises()
    expect(api.linkHistory).toHaveBeenCalledTimes(2)
  })
})
