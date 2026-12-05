import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef, watch, type EffectScope } from 'vue'
import type { CanAccess } from '@/app/navigation/navigation.access'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import { useGlobalSearch, type UseGlobalSearchOptions } from '../composables/useGlobalSearch'
import { createStubRemoteSource } from '../remote/stubRemoteSource'
import type { GlobalSearchRemoteSource, RemoteSearchResponse } from '../remote/remote.types'
import type { SearchContextRegistration, SearchEntry } from '../types'

/**
 * ODD global-search T3a: the palette state machine (scopes, prefixes, the sale
 * context group, the keyboard model and the remote adapter states).
 */

function canWith(...held: PermissionTuple[]): CanAccess {
  const has = (a: string, s: string) => held.some(([ha, hs]) => ha === a && hs === s)
  return (permission) => {
    if (!permission) return true
    if (Array.isArray(permission[0])) return (permission as readonly PermissionTuple[]).some(([a, s]) => has(a, s))
    const [a, s] = permission as PermissionTuple
    return has(a, s)
  }
}

function entry(id: string, title: string, group: SearchEntry['group'], run = vi.fn()): SearchEntry {
  return { id, title, context: '', icon: 'i-lucide-circle', group, run }
}

const PAGES = [
  entry('page:ventas', 'Ventas', 'pages'),
  entry('page:pedidos', 'Pedidos', 'pages'),
  entry('page:caja', 'Caja', 'pages'),
]
const ACTIONS = [entry('action:open-cash', 'Abrir caja', 'actions'), entry('action:theme', 'Cambiar tema', 'actions')]

function saleContext(actions = [{ id: 'charge', title: 'Cobrar $267.00', icon: 'i-lucide-wallet', run: vi.fn() }]) {
  return {
    id: 'sale',
    label: () => 'Venta 1',
    actions: () => actions.map((a) => ({ context: '', ...a })),
  } satisfies SearchContextRegistration
}

let scope: EffectScope
function setup(overrides: Partial<UseGlobalSearchOptions> = {}) {
  scope = effectScope()
  const open = ref(true)
  const context = shallowRef<SearchContextRegistration | null>(null)
  const search = scope.run(() =>
    useGlobalSearch({
      open,
      pages: () => PAGES,
      actions: () => ACTIONS,
      context: () => context.value,
      canAccess: canWith(['read', 'Sale'], ['read', 'Product'], ['read', 'Customer'], ['read', 'Quotation']),
      remote: createStubRemoteSource(),
      debounceMs: 0,
      ...overrides,
    }),
  )!
  return { search, open, context }
}

function key(search: ReturnType<typeof useGlobalSearch>, k: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: k, cancelable: true, ...init })
  search.onKeydown(event)
  return event
}

const groupIds = (s: ReturnType<typeof useGlobalSearch>) => s.groups.value.map((g) => g.id)

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('«En esta venta» context group', () => {
  it('is absent outside the sale screen', () => {
    const { search } = setup()
    expect(groupIds(search)).toEqual(['actions', 'pages'])
  })

  it('comes first on the sale screen with an empty query, named after the sale', () => {
    const { search, context } = setup()
    context.value = saleContext()
    expect(search.groups.value[0]!.id).toBe('context')
    expect(search.groups.value[0]!.label).toBe('En esta venta · Venta 1')
    expect(search.activeOption.value?.entry.title).toBe('Cobrar $267.00')
  })

  it('is not a group while typing; its actions are searchable as actions', async () => {
    const { search, context } = setup()
    context.value = saleContext()
    search.query.value = 'cobrar'
    await nextTick()
    expect(groupIds(search)).not.toContain('context')
    expect(search.options.value.map((o) => o.entry.title)).toContain('Cobrar $267.00')
  })

  it('hides context actions without their permission (never disabled)', () => {
    const { search, context } = setup()
    context.value = saleContext([
      { id: 'assign', title: 'Asignar cliente', icon: 'i-lucide-user', run: vi.fn(), requires: [['update', 'Sale']] } as never,
    ])
    expect(groupIds(search)).not.toContain('context')
  })
})

describe('prefixes and scopes', () => {
  it('«>» turns into the Acciones scope and shows actions only', async () => {
    const { search } = setup()
    search.query.value = '>ca'
    await nextTick()
    expect(search.scope.value).toBe('actions')
    expect(search.query.value).toBe('ca')
    expect(groupIds(search)).toEqual(['actions'])
    // A match at the start of the title ranks first.
    expect(search.options.value.map((o) => o.entry.title)).toEqual(['Cambiar tema', 'Abrir caja'])
  })

  it('«#» turns into the folios scope; with the stub it shows the placeholder state and calls nothing', async () => {
    const remote = createStubRemoteSource()
    const spy = vi.spyOn(remote, 'searchRemote')
    const { search } = setup({ remote })
    search.query.value = '#87'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(search.scope.value).toBe('folios')
    expect(search.status.value).toBe('unavailable')
    expect(spy).not.toHaveBeenCalled()
  })

  it('«#» without read:Sale nor read:Quotation is the no-permission state', async () => {
    const { search } = setup({ canAccess: canWith(['read', 'Product']) })
    search.query.value = '#87'
    await nextTick()
    expect(search.status.value).toBe('forbidden')
  })

  it('hides the scope chips the identity cannot read', () => {
    const { search } = setup({ canAccess: canWith(['read', 'Product']) })
    expect(search.visibleScopes.value).toEqual(['all', 'products', 'pages', 'actions'])
  })

  it('suggests broadening the scope when nothing matches', async () => {
    const { search } = setup()
    search.setScope('pages')
    search.query.value = 'xoloitzcuintle'
    await nextTick()
    expect(search.status.value).toBe('empty')
    expect(search.options.value[0]!.entry.title).toBe('Buscar «xoloitzcuintle» en Todo')
    key(search, 'Enter')
    expect(search.scope.value).toBe('all')
  })
})

describe('keyboard model', () => {
  it('↓ / ↑ move the active option and wrap', () => {
    const { search } = setup()
    const count = search.options.value.length
    expect(search.activeIndex.value).toBe(0)
    key(search, 'ArrowUp')
    expect(search.activeIndex.value).toBe(count - 1)
    key(search, 'ArrowDown')
    expect(search.activeIndex.value).toBe(0)
    const e = key(search, 'ArrowDown')
    expect(search.activeIndex.value).toBe(1)
    expect(e.defaultPrevented).toBe(true)
  })

  it('PgDn jumps to the next group', () => {
    const { search } = setup()
    key(search, 'PageDown')
    expect(search.activeOption.value?.entry.group).toBe('pages')
  })

  it('Enter closes the palette, then runs the active option', async () => {
    const { search, open } = setup()
    key(search, 'ArrowDown')
    key(search, 'Enter')
    expect(open.value).toBe(false)
    await nextTick()
    expect(ACTIONS[1]!.run).toHaveBeenCalled()
  })

  it('Tab / Shift+Tab cycle the visible scopes and keep focus (default prevented)', () => {
    const { search } = setup()
    const e = key(search, 'Tab')
    expect(e.defaultPrevented).toBe(true)
    expect(search.scope.value).toBe('products')
    key(search, 'Tab', { shiftKey: true })
    expect(search.scope.value).toBe('all')
    key(search, 'Tab', { shiftKey: true })
    expect(search.scope.value).toBe('actions')
  })

  it('Backspace on an empty field removes the scope', () => {
    const { search } = setup()
    search.setScope('pages')
    key(search, 'Backspace')
    expect(search.scope.value).toBe('all')
  })

  it('Esc closes and clears the query', async () => {
    const { search, open } = setup()
    search.query.value = 'caja'
    key(search, 'Escape')
    expect(open.value).toBe(false)
    await nextTick()
    expect(search.query.value).toBe('')
  })
})

describe('remote adapter', () => {
  function fakeRemote(impl: GlobalSearchRemoteSource['searchRemote']): GlobalSearchRemoteSource {
    return { available: true, searchRemote: vi.fn(impl) }
  }
  const PRODUCTS: RemoteSearchResponse = {
    groups: [
      {
        scope: 'products',
        total: 1,
        totalCapped: false,
        hasMore: false,
        items: [{ id: 'p1', title: 'Croquetas Pro Plan', subtitle: 'Pro Plan · SKU PP-1', match: null, meta: {} }],
      },
    ],
    exact: null,
  }

  it('the stub is unavailable and returns nothing', async () => {
    const stub = createStubRemoteSource()
    expect(stub.available).toBe(false)
    await expect(stub.searchRemote('cro', ['products'])).resolves.toEqual({ groups: [], exact: null })
  })

  it('Todo with the stub keeps local results and makes no request', async () => {
    const remote = createStubRemoteSource()
    const spy = vi.spyOn(remote, 'searchRemote')
    const { search } = setup({ remote })
    search.query.value = 'caja'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(spy).not.toHaveBeenCalled()
    expect(search.status.value).toBe('ready')
    expect(search.options.value.map((o) => o.entry.title)).toEqual(['Abrir caja', 'Caja'])
  })

  it('asks only for readable scopes from 2 characters, shows loading, then the server group', async () => {
    let resolve!: (r: RemoteSearchResponse) => void
    const remote = fakeRemote(() => new Promise((r) => (resolve = r)))
    const { search } = setup({ remote, canAccess: canWith(['read', 'Product']) })
    search.query.value = 'c'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(remote.searchRemote).not.toHaveBeenCalled()
    search.query.value = 'cro'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(remote.searchRemote).toHaveBeenCalledWith('cro', ['products'], expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(search.status.value).toBe('loading')
    resolve(PRODUCTS)
    await vi.runAllTimersAsync()
    expect(search.status.value).toBe('ready')
    expect(groupIds(search)).toContain('remote:products')
  })

  it('«#» asks for folios and asks for guías only with read:Shipment (handoff 47 §1)', async () => {
    const remote = fakeRemote(async () => ({ groups: [], exact: null }))
    const { search } = setup({ remote, canAccess: canWith(['read', 'Sale']) })
    search.query.value = '#45'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(remote.searchRemote).toHaveBeenLastCalledWith('45', ['sales', 'orders'], expect.anything())
    const withShipments = fakeRemote(async () => ({ groups: [], exact: null }))
    scope.stop()
    const second = setup({ remote: withShipments, canAccess: canWith(['read', 'Sale'], ['read', 'Shipment']) })
    second.search.query.value = '#45'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(withShipments.searchRemote).toHaveBeenLastCalledWith('45', ['sales', 'orders', 'shipments'], expect.anything())
  })

  it('never asks for guías without read:Sale: a shipment row opens its sale (/pos/ventas/:id)', async () => {
    const remote = fakeRemote(async () => ({ groups: [], exact: null }))
    const { search } = setup({ remote, canAccess: canWith(['read', 'Quotation'], ['read', 'Shipment']) })
    search.query.value = '#45'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(remote.searchRemote).toHaveBeenLastCalledWith('45', ['quotations'], expect.anything())
  })

  it('shows the error state and retries', async () => {
    let fail = true
    const remote = fakeRemote(async () => {
      if (fail) throw new Error('offline')
      return PRODUCTS
    })
    const { search } = setup({ remote })
    search.query.value = 'cro'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(search.status.value).toBe('error')
    fail = false
    search.retry()
    await vi.runAllTimersAsync()
    expect(search.status.value).toBe('ready')
  })

  it('never lets a stale response replace a newer one', async () => {
    const resolvers: Array<(r: RemoteSearchResponse) => void> = []
    const remote = fakeRemote(() => new Promise((r) => resolvers.push(r)))
    const { search } = setup({ remote })
    search.query.value = 'cro'
    await nextTick()
    await vi.runAllTimersAsync()
    search.query.value = 'croq'
    await nextTick()
    await vi.runAllTimersAsync()
    resolvers[1]!({ groups: [], exact: null })
    await vi.runAllTimersAsync()
    resolvers[0]!(PRODUCTS)
    await vi.runAllTimersAsync()
    expect(groupIds(search)).not.toContain('remote:products')
  })
})

describe('live result count', () => {
  it('announces the count with a breakdown', async () => {
    const { search } = setup()
    search.query.value = 'caja'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(search.liveMessage.value).toBe('2 resultados: 1 acción, 1 página')
  })

  it('announces once per settled result set, not on every keystroke', async () => {
    const { search } = setup()
    const announced: string[] = []
    scope.run(() => watch(search.liveMessage, (message) => announced.push(message)))
    for (const text of ['c', 'ca', 'caj', 'caja']) {
      search.query.value = text
      await nextTick()
      await vi.advanceTimersByTimeAsync(50)
    }
    expect(announced).toEqual([])
    await vi.runAllTimersAsync()
    expect(announced).toEqual(['2 resultados: 1 acción, 1 página'])
  })
})
