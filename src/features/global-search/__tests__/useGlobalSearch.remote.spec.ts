import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef, type EffectScope } from 'vue'
import type { CanAccess } from '@/app/navigation/navigation.access'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import { useGlobalSearch, type UseGlobalSearchOptions } from '../composables/useGlobalSearch'
import type {
  GlobalSearchRecentsSource,
  GlobalSearchRemoteSource,
  RemoteSearchGroup,
  RemoteSearchItem,
  RemoteSearchResponse,
  SearchRecent,
  SearchRecentInput,
} from '../remote/remote.types'
import type { SearchContextRegistration, SearchEntry } from '../types'

/**
 * ODD global-search T3b/T3c: the live remote source in the palette state —
 * exact match (L7: highlighted and selected, Enter confirms, never auto-add),
 * Ctrl ↵ primary actions, group counts («Ver los N», «Mostrando 10 de N»,
 * «99+») and the per-user server recents (GET on open, POST after acting,
 * DELETE «Borrar recientes»; failures never break the palette).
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

const ALL = canWith(['read', 'Sale'], ['update', 'Sale'], ['read', 'Product'], ['read', 'Customer'], ['read', 'Quotation'])

function pageEntry(id: string, title: string, route: string): SearchEntry {
  return { id, title, context: 'POS', icon: 'i-lucide-circle', group: 'pages', recent: { kind: 'page', refId: route, label: title }, run: vi.fn() }
}
const PAGES = [pageEntry('page:caja', 'Caja', '/pos/caja'), pageEntry('page:ventas', 'Ventas', '/pos/ventas')]

function productItem(id: string, title: string, meta: Record<string, unknown> = {}): RemoteSearchItem {
  return {
    id,
    title,
    subtitle: null,
    meta: { productId: id, variantId: null, sellInPos: true, stock: 3, addable: true, priceCents: 1000, sku: null, barcode: null, brand: null, isService: false, hasVariants: false, ...meta },
  }
}

function group(scope: RemoteSearchGroup['scope'], items: RemoteSearchItem[], total = items.length, totalCapped = false): RemoteSearchGroup {
  return { scope, total, totalCapped, hasMore: total > items.length, items }
}

function remoteWith(response: RemoteSearchResponse | (() => Promise<RemoteSearchResponse>)): GlobalSearchRemoteSource {
  return {
    available: true,
    searchRemote: vi.fn(typeof response === 'function' ? response : async () => response),
  }
}

function recentsWith(list: SearchRecent[] | (() => Promise<SearchRecent[]>)) {
  return {
    list: vi.fn(typeof list === 'function' ? list : async () => list),
    add: vi.fn(async (_input: SearchRecentInput) => {}),
    clear: vi.fn(async () => {}),
  } satisfies GlobalSearchRecentsSource
}

function saleContext() {
  const handlers = {
    requires: [['update', 'Sale']] as PermissionTuple[],
    addProduct: vi.fn(),
    pickVariant: vi.fn(),
    assignCustomer: vi.fn(),
  }
  const registration: SearchContextRegistration = { id: 'sale', label: () => 'Venta 1', actions: () => [], handlers }
  return { registration, handlers }
}

let scope: EffectScope
function setup(overrides: Partial<UseGlobalSearchOptions> = {}, open = ref(true)) {
  scope = effectScope()
  const context = shallowRef<SearchContextRegistration | null>(null)
  const navigate = vi.fn()
  const search = scope.run(() =>
    useGlobalSearch({
      open,
      pages: () => PAGES,
      actions: () => [],
      context: () => context.value,
      canAccess: ALL,
      remote: remoteWith({ groups: [], exact: null }),
      navigate,
      debounceMs: 0,
      ...overrides,
    }),
  )!
  return { search, open, context, navigate }
}

async function typeAndSettle(search: ReturnType<typeof useGlobalSearch>, text: string) {
  search.query.value = text
  await nextTick()
  await vi.runAllTimersAsync()
}

function key(search: ReturnType<typeof useGlobalSearch>, k: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: k, cancelable: true, ...init })
  search.onKeydown(event)
  return event
}

const groupIds = (s: ReturnType<typeof useGlobalSearch>) => s.groups.value.map((g) => g.id)

beforeEach(() => {
  vi.useFakeTimers()
  for (const page of PAGES) vi.mocked(page.run).mockClear()
})
afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('exact match (owner L7: show it and wait for Enter)', () => {
  const SCANNED = productItem('p9', 'Premios Mini Hígado 200 g', { barcode: '0850006317512' })
  const RESPONSE: RemoteSearchResponse = {
    groups: [group('products', [SCANNED, productItem('p2', 'Premios Maxi')])],
    exact: { scope: 'products', item: { ...SCANNED, match: { field: 'barcode', value: '0850006317512' } } },
  }

  it('comes first, is selected, and is not repeated in its group', async () => {
    const { search } = setup({ remote: remoteWith(RESPONSE) })
    await typeAndSettle(search, '850006317512')
    expect(groupIds(search)[0]).toBe('exact')
    expect(search.groups.value[0]!.label).toBe('Coincidencia exacta')
    expect(search.activeOption.value?.entry.group).toBe('exact')
    const products = search.groups.value.find((g) => g.id === 'remote:products')!
    expect(products.options.map((o) => o.entry.title)).toEqual(['Premios Maxi'])
  })

  it('on the sale screen nothing is added until Enter; Enter adds through the screen handler', async () => {
    const { search, context, open } = setup({ remote: remoteWith(RESPONSE) })
    const { registration, handlers } = saleContext()
    context.value = registration
    await typeAndSettle(search, '850006317512')
    await vi.runAllTimersAsync()
    expect(handlers.addProduct).not.toHaveBeenCalled()
    key(search, 'Enter')
    expect(open.value).toBe(false)
    await nextTick()
    expect(handlers.addProduct).toHaveBeenCalledWith('p9', null)
    expect(handlers.addProduct).toHaveBeenCalledTimes(1)
  })

  it('an Enter that arrives before the answer (scanner) is ignored, so nothing runs by itself', async () => {
    const remote = remoteWith(RESPONSE)
    const { search, context, open } = setup({ remote, debounceMs: 150 })
    const { registration, handlers } = saleContext()
    context.value = registration
    // «caja» also matches a local page: the early Enter must not open it either.
    search.query.value = 'caja'
    await nextTick()
    expect(search.options.value.map((o) => o.entry.title)).toContain('Caja')
    const event = key(search, 'Enter')
    expect(event.defaultPrevented).toBe(true)
    expect(open.value).toBe(true)
    expect(PAGES[0]!.run).not.toHaveBeenCalled()
    await vi.runAllTimersAsync()
    expect(handlers.addProduct).not.toHaveBeenCalled()
    expect(search.activeOption.value?.entry.group).toBe('exact')
  })

  it('a pointer resting on a row while loading does not steal the exact match (only ↑/↓ count as moving)', async () => {
    const { search } = setup({ remote: remoteWith(RESPONSE), debounceMs: 150 })
    search.query.value = 'caja'
    await nextTick()
    search.setActiveIndex(search.options.value.findIndex((o) => o.entry.title === 'Caja'))
    expect(search.activeOption.value?.entry.title).toBe('Caja')
    await vi.runAllTimersAsync()
    expect(search.activeOption.value?.entry.group).toBe('exact')
  })

  it('↑/↓ during loading keeps the user choice when the answer arrives', async () => {
    const { search } = setup({ remote: remoteWith(RESPONSE), debounceMs: 150 })
    search.query.value = 'caja'
    await nextTick()
    key(search, 'ArrowDown')
    const chosen = search.activeOption.value?.entry.id
    expect(chosen).toBeDefined()
    await vi.runAllTimersAsync()
    expect(search.activeOption.value?.entry.id).toBe(chosen)
  })

  it('a new query resets «moved»: its exact match is selected again', async () => {
    const { search } = setup({ remote: remoteWith(RESPONSE), debounceMs: 150 })
    search.query.value = 'caja'
    await nextTick()
    key(search, 'ArrowDown')
    await vi.runAllTimersAsync()
    expect(search.activeOption.value?.entry.group).not.toBe('exact')
    search.query.value = 'caja 2'
    await nextTick()
    await vi.runAllTimersAsync()
    expect(search.activeOption.value?.entry.group).toBe('exact')
  })

  it('without update:Sale the exact product only opens (no add offered)', async () => {
    const canAccess = canWith(['read', 'Product'])
    const { search, context, navigate } = setup({ remote: remoteWith(RESPONSE), canAccess })
    const { registration, handlers } = saleContext()
    context.value = registration
    await typeAndSettle(search, '850006317512')
    expect(search.activeOption.value?.entry.primary).toBeUndefined()
    key(search, 'Enter')
    await nextTick()
    expect(handlers.addProduct).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/pos/products/p9')
  })
})

describe('Ctrl ↵ primary action', () => {
  it('runs the active row primary action; plain Enter opens the record', async () => {
    const remote = remoteWith({ groups: [group('products', [productItem('p1', 'Croquetas')])], exact: null })
    const { search, context, navigate } = setup({ remote })
    const { registration, handlers } = saleContext()
    context.value = registration
    await typeAndSettle(search, 'cro')
    expect(search.activeOption.value?.entry.primary?.label).toBe('Agregar a la venta')
    key(search, 'Enter', { ctrlKey: true })
    await nextTick()
    expect(handlers.addProduct).toHaveBeenCalledWith('p1', null)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('outside the sale offers «Vender ahora» only with the permission to sell', async () => {
    const remote = remoteWith({ groups: [group('products', [productItem('p1', 'Croquetas')])], exact: null })
    const sellNow = vi.fn()
    const { search } = setup({ remote, sellNow })
    await typeAndSettle(search, 'cro')
    key(search, 'Enter', { metaKey: true })
    await nextTick()
    expect(sellNow).toHaveBeenCalledWith('p1', null)
    scope.stop()
    const readOnly = setup({ remote, sellNow, canAccess: canWith(['read', 'Product']) })
    await typeAndSettle(readOnly.search, 'cro')
    expect(readOnly.search.activeOption.value?.entry.primary).toBeUndefined()
  })
})

describe('group counts', () => {
  const many = Array.from({ length: 3 }, (_, i) => productItem(`p${i}`, `Croqueta ${i}`))

  it('Todo: «Productos · 23» with «Ver los 23», which applies the scope', async () => {
    const remote = remoteWith({ groups: [group('products', many, 23), group('customers', [], 0)], exact: null })
    const { search } = setup({ remote })
    await typeAndSettle(search, 'cro')
    expect(remote.searchRemote).toHaveBeenLastCalledWith('cro', ['products', 'customers', 'sales', 'orders', 'quotations'], expect.objectContaining({ limit: 3 }))
    const products = search.groups.value.find((g) => g.id === 'remote:products')!
    expect(products.label).toBe('Productos · 23')
    expect(products.action?.label).toBe('Ver los 23')
    // A scope with total 0 is not a group.
    expect(groupIds(search)).not.toContain('remote:customers')
    products.action!.run()
    expect(search.scope.value).toBe('products')
  })

  it('a single scope asks for 10 and reads «Mostrando 10 de N», «99+» when capped', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => productItem(`p${i}`, `Croqueta ${i}`))
    let total = 23
    let capped = false
    const remote = remoteWith(async () => ({ groups: [group('products', ten, total, capped)], exact: null }))
    const { search } = setup({ remote })
    search.setScope('products')
    await typeAndSettle(search, 'cro')
    expect(remote.searchRemote).toHaveBeenLastCalledWith('cro', ['products'], expect.objectContaining({ limit: 10 }))
    expect(search.groups.value[0]!.label).toBe('Productos · Mostrando 10 de 23')
    expect(search.groups.value[0]!.action).toBeUndefined()
    total = 100
    capped = true
    await typeAndSettle(search, 'croq')
    expect(search.groups.value[0]!.label).toBe('Productos · Mostrando 10 de 99+')
  })

  it('Todo with a capped total reads «99+»', async () => {
    const remote = remoteWith({ groups: [group('products', many, 100, true)], exact: null })
    const { search } = setup({ remote })
    await typeAndSettle(search, 'cro')
    const products = search.groups.value.find((g) => g.id === 'remote:products')!
    expect(products.label).toBe('Productos · 99+')
    expect(products.action?.label).toBe('Ver más de 99')
  })

  it('every scope empty is the no-results state, suggesting another scope', async () => {
    const remote = remoteWith({ groups: [group('products', [], 0)], exact: null })
    const { search } = setup({ remote })
    search.setScope('products')
    await typeAndSettle(search, 'xolo')
    expect(search.status.value).toBe('empty')
    expect(search.options.value[0]!.entry.title).toBe('Buscar «xolo» en Todo')
  })
})

describe('server recents (T3c)', () => {
  const RECENTS: SearchRecent[] = [
    { kind: 'customer', refId: 'c1', label: 'Bruno Hernández', at: '2026-12-04T12:00:00.000Z' },
    { kind: 'sale', refId: 's1', label: 'A-202612-000123', at: '2026-12-04T11:00:00.000Z' },
    { kind: 'page', refId: '/pos/caja', label: 'Caja', at: '2026-12-04T10:00:00.000Z' },
    { kind: 'page', refId: '/admin/usuarios', label: 'Usuarios', at: '2026-12-04T09:00:00.000Z' },
    { kind: 'query', label: 'croqueta', at: '2026-12-04T08:00:00.000Z' },
    { kind: 'product', refId: 'v5', label: 'Arena — 5kg', at: '2026-12-04T07:00:00.000Z' },
  ]

  it('GET on open with an empty field: «Recientes», newest first, with «Borrar recientes»', async () => {
    const recents = recentsWith(RECENTS)
    const { search } = setup({ recents })
    await vi.runAllTimersAsync()
    expect(recents.list).toHaveBeenCalledTimes(1)
    const g = search.groups.value.find((x) => x.id === 'recents')!
    expect(g.label).toBe('Recientes')
    expect(g.action?.label).toBe('Borrar recientes')
    // A page the identity can no longer open is not listed (permissions re-checked on render).
    expect(g.options.map((o) => o.entry.title)).toEqual(['Bruno Hernández', 'A-202612-000123', 'Caja', 'croqueta', 'Arena — 5kg'])
    expect(groupIds(search)).toEqual(['recents', 'pages'])
  })

  it('a recent opens its record; a query or product recent searches again (keeps the palette open)', async () => {
    const recents = recentsWith(RECENTS)
    const { search, navigate, open } = setup({ recents })
    await vi.runAllTimersAsync()
    const rows = search.groups.value.find((x) => x.id === 'recents')!.options
    search.runOption(rows[0]!)
    await nextTick()
    expect(navigate).toHaveBeenCalledWith('/pos/customers/c1')
    open.value = true
    await vi.runAllTimersAsync()
    const again = search.groups.value.find((x) => x.id === 'recents')!.options
    search.runOption(again.find((o) => o.entry.title === 'croqueta')!)
    expect(open.value).toBe(true)
    expect(search.query.value).toBe('croqueta')
  })

  it('is hidden while typing and does not refetch on every keystroke', async () => {
    const recents = recentsWith(RECENTS)
    const { search } = setup({ recents })
    await vi.runAllTimersAsync()
    await typeAndSettle(search, 'ca')
    expect(groupIds(search)).not.toContain('recents')
    await typeAndSettle(search, '')
    expect(recents.list).toHaveBeenCalledTimes(1)
  })

  it('«Borrar recientes» sends DELETE and empties the group; a failed DELETE puts them back', async () => {
    const recents = recentsWith(RECENTS)
    const { search } = setup({ recents })
    await vi.runAllTimersAsync()
    await search.groups.value.find((x) => x.id === 'recents')!.action!.run()
    expect(recents.clear).toHaveBeenCalled()
    expect(groupIds(search)).not.toContain('recents')

    scope.stop()
    const failing = recentsWith(RECENTS)
    failing.clear.mockRejectedValueOnce(new Error('offline'))
    const second = setup({ recents: failing })
    await vi.runAllTimersAsync()
    await second.search.groups.value.find((x) => x.id === 'recents')!.action!.run()
    await vi.runAllTimersAsync()
    expect(groupIds(second.search)).toContain('recents')
  })

  it('a failed GET leaves the palette working without «Recientes»', async () => {
    const recents = recentsWith(async () => {
      throw new Error('500')
    })
    const { search } = setup({ recents })
    await vi.runAllTimersAsync()
    expect(groupIds(search)).toEqual(['pages'])
  })

  it('POSTs the query the user acted on, then the item (newest on top)', async () => {
    const recents = recentsWith([])
    const remote = remoteWith({ groups: [group('products', [productItem('p1', 'Croquetas')])], exact: null })
    const { search } = setup({ remote, recents })
    await typeAndSettle(search, 'cro')
    search.runOption(search.options.value.find((o) => o.entry.title === 'Croquetas')!)
    await vi.runAllTimersAsync()
    expect(recents.add.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'query', label: 'cro' },
      { kind: 'product', refId: 'p1', label: 'Croquetas' },
    ])
  })

  it('never stores a digits-only query (phone or barcode) as a recent, only the item', async () => {
    const recents = recentsWith([])
    const remote = remoteWith({ groups: [group('products', [productItem('p1', 'Croquetas')])], exact: null })
    const { search } = setup({ remote, recents })
    await typeAndSettle(search, '55 1234-5678')
    search.runOption(search.options.value.find((o) => o.entry.title === 'Croquetas')!)
    await vi.runAllTimersAsync()
    expect(recents.add.mock.calls.map((c) => c[0])).toEqual([{ kind: 'product', refId: 'p1', label: 'Croquetas' }])
  })

  it('POSTs after a Ctrl ↵ primary action too, and after opening a page', async () => {
    const recents = recentsWith([])
    const remote = remoteWith({ groups: [group('products', [productItem('p1', 'Croquetas')])], exact: null })
    const { search, context, open } = setup({ remote, recents })
    context.value = saleContext().registration
    await typeAndSettle(search, 'cro')
    key(search, 'Enter', { ctrlKey: true })
    await vi.runAllTimersAsync()
    expect(recents.add).toHaveBeenLastCalledWith({ kind: 'product', refId: 'p1', label: 'Croquetas' })

    recents.add.mockClear()
    open.value = true
    await typeAndSettle(search, 'caja')
    search.runOption(search.options.value.find((o) => o.entry.title === 'Caja')!)
    await vi.runAllTimersAsync()
    // A local page is recorded; the query is not (only server searches the user acted on).
    expect(recents.add.mock.calls.map((c) => c[0])).toEqual([{ kind: 'page', refId: '/pos/caja', label: 'Caja' }])
  })

  it('a failed POST is ignored (the action still ran)', async () => {
    const recents = recentsWith([])
    recents.add.mockRejectedValue(new Error('offline'))
    const { search } = setup({ recents })
    await vi.runAllTimersAsync()
    search.runOption(search.options.value.find((o) => o.entry.title === 'Caja')!)
    await vi.runAllTimersAsync()
    expect(PAGES[0]!.run).toHaveBeenCalled()
  })
})
