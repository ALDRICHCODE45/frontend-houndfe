import { computed, nextTick, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { CanAccess } from '@/app/navigation/navigation.access'
import { holdsAll } from '../sources/actions'
import { matchEntry, plainSegments, type TextSegment } from '../utils/match'
import { parseQuery } from '../utils/query'
import {
  RELATED_PAGES,
  REMOTE_NOUNS,
  SCOPE_LABELS,
  SCOPE_ORDER,
  isRemoteOnly,
  joinSpanish,
  readableRemoteScopes,
} from '../scopes'
import type {
  GlobalSearchRemoteSource,
  RemoteSearchItem,
  RemoteSearchResponse,
  RemoteSearchScope,
} from '../remote/remote.types'
import type { GlobalSearchScope, SearchContextRegistration, SearchEntry, SearchGroupId } from '../types'

/**
 * ODD global-search T3a — state of the shell palette (direction A): scopes and
 * prefixes, grouped results, the «En esta venta» group, the keyboard model and
 * the remote adapter states (loading, error, no results, no permission, and
 * «Pronto» while the remote source is not live).
 */

export interface UseGlobalSearchOptions {
  open: Ref<boolean>
  pages: () => SearchEntry[]
  actions: () => SearchEntry[]
  context: () => SearchContextRegistration | null
  canAccess: CanAccess
  remote: GlobalSearchRemoteSource
  /** Opens a remote record (T3b adds the in-context actions). */
  navigate?: (to: string) => void
  debounceMs?: number
  minChars?: number
}

export type GlobalSearchStatus = 'ready' | 'loading' | 'error' | 'empty' | 'prompt' | 'unavailable' | 'forbidden'

export interface SearchOption {
  entry: SearchEntry
  title: TextSegment[]
  context: TextSegment[]
  domId: string
}

export interface SearchGroup {
  id: SearchGroupId
  label: string
  domId: string
  options: SearchOption[]
}

const REMOTE_ORDER: readonly RemoteSearchScope[] = ['products', 'customers', 'sales', 'orders', 'quotations', 'shipments']

const REMOTE_ICONS: Record<RemoteSearchScope, string> = {
  products: 'i-lucide-package',
  customers: 'i-lucide-user',
  sales: 'i-lucide-receipt',
  orders: 'i-lucide-package-open',
  quotations: 'i-lucide-file-text',
  shipments: 'i-lucide-truck',
}

const NOUNS: Partial<Record<SearchGroupId, [string, string]>> = {
  context: ['acción de la venta', 'acciones de la venta'],
  actions: ['acción', 'acciones'],
  pages: ['página', 'páginas'],
  related: ['página', 'páginas'],
  exact: ['coincidencia exacta', 'coincidencias exactas'],
  'remote:products': ['producto', 'productos'],
  'remote:customers': ['cliente', 'clientes'],
  'remote:sales': ['venta', 'ventas'],
  'remote:orders': ['pedido', 'pedidos'],
  'remote:quotations': ['cotización', 'cotizaciones'],
  'remote:shipments': ['guía', 'guías'],
}

function domIdOf(id: string): string {
  return `gs-opt-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

function remoteRoute(scope: RemoteSearchScope, item: RemoteSearchItem): string {
  const meta = item.meta as Record<string, unknown>
  const id = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : item.id)
  if (scope === 'products') return `/pos/products/${id('productId')}`
  if (scope === 'customers') return `/pos/customers/${id('customerId')}`
  if (scope === 'quotations') return `/pos/cotizaciones/${id('quotationId')}`
  return `/pos/ventas/${id('saleId')}`
}

export function useGlobalSearch(options: UseGlobalSearchOptions) {
  const debounceMs = options.debounceMs ?? 150
  const minChars = options.minChars ?? 2

  const query = ref('')
  const scope = ref<GlobalSearchScope>('all')
  const activeId = ref<string | null>(null)

  // ── Prefixes: «>» and «#» become a scope token; the field keeps the rest. ──
  watch(
    query,
    (value) => {
      const parsed = parseQuery(value)
      if (!parsed.prefix) return
      scope.value = parsed.prefix
      query.value = value.trimStart().slice(1).trimStart()
    },
    { flush: 'sync' },
  )

  const text = computed(() => query.value.trim())

  const contextActions = computed<SearchEntry[]>(() => {
    const ctx = options.context()
    if (!ctx) return []
    return ctx
      .actions()
      .filter((action) => holdsAll(options.canAccess, action.requires))
      .map((action) => ({
        id: `context:${action.id}`,
        group: 'context' as const,
        title: action.title,
        context: action.context,
        icon: action.icon,
        shortcut: action.shortcut,
        run: action.run,
      }))
  })

  const actionEntries = computed(() => options.actions())
  const pageEntries = computed(() => options.pages())

  const visibleScopes = computed<GlobalSearchScope[]>(() =>
    SCOPE_ORDER.filter((s) => {
      if (s === 'all') return true
      if (s === 'pages') return pageEntries.value.length > 0
      if (s === 'actions') return actionEntries.value.length + contextActions.value.length > 0
      return readableRemoteScopes(s, options.canAccess).length > 0
    }),
  )

  const remoteScopes = computed(() => readableRemoteScopes(scope.value, options.canAccess))

  // ── Remote source ──────────────────────────────────────────────────────────
  const remoteState = ref<'idle' | 'loading' | 'error' | 'done'>('idle')
  const remoteResponse = shallowRef<RemoteSearchResponse | null>(null)
  let requestSeq = 0
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function cancelRemote() {
    if (timer) clearTimeout(timer)
    timer = null
    controller?.abort()
    controller = null
    requestSeq++
  }

  function runRemote() {
    cancelRemote()
    const id = requestSeq
    const q = text.value
    const scopes = remoteScopes.value
    controller = new AbortController()
    remoteState.value = 'loading'
    options.remote
      .searchRemote(q, scopes, { signal: controller.signal, limit: scope.value === 'all' ? 3 : 10 })
      .then((response) => {
        if (id !== requestSeq) return
        remoteResponse.value = response
        remoteState.value = 'done'
      })
      .catch(() => {
        if (id !== requestSeq) return
        remoteResponse.value = null
        remoteState.value = 'error'
      })
  }

  const wantsRemote = computed(
    () =>
      options.open.value &&
      options.remote.available &&
      remoteScopes.value.length > 0 &&
      text.value.length >= minChars,
  )

  watch(
    [text, scope, wantsRemote],
    () => {
      cancelRemote()
      if (!wantsRemote.value) {
        remoteState.value = 'idle'
        remoteResponse.value = null
        return
      }
      timer = setTimeout(runRemote, debounceMs)
    },
    { immediate: true },
  )

  onScopeDispose(cancelRemote)

  function retry() {
    if (wantsRemote.value) runRemote()
  }

  // ── Groups ─────────────────────────────────────────────────────────────────
  function toOptions(entries: SearchEntry[], filter = true): SearchOption[] {
    const scored = entries
      .map((entry, index) => {
        const result = matchEntry(text.value, { title: entry.title, context: entry.context, keywords: entry.keywords })
        if (!result && filter) return null
        return {
          index,
          score: result?.score ?? 0,
          option: {
            entry,
            title: result?.title ?? plainSegments(entry.title),
            context: result?.context ?? plainSegments(entry.context),
            domId: domIdOf(entry.id),
          },
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
    if (text.value) scored.sort((a, b) => b.score - a.score || a.index - b.index)
    return scored.map((x) => x.option)
  }

  function remoteEntry(scopeId: RemoteSearchScope, item: RemoteSearchItem, group: SearchGroupId): SearchEntry {
    return {
      id: `${group}:${scopeId}:${item.id}`,
      group,
      title: item.title,
      context: item.subtitle ?? '',
      icon: REMOTE_ICONS[scopeId],
      remote: item,
      run: () => options.navigate?.(remoteRoute(scopeId, item)),
    }
  }

  const status = computed<GlobalSearchStatus>(() => {
    if (isRemoteOnly(scope.value)) {
      if (remoteScopes.value.length === 0) return 'forbidden'
      if (!options.remote.available) return 'unavailable'
      if (text.value.length < minChars) return 'prompt'
    }
    if (remoteState.value === 'loading') return 'loading'
    if (remoteState.value === 'error') return 'error'
    return 'ready'
  })

  const resultGroups = computed<SearchGroup[]>(() => {
    const groups: SearchGroup[] = []
    const push = (id: SearchGroupId, label: string, opts: SearchOption[]) => {
      if (opts.length > 0) groups.push({ id, label, domId: `gs-group-${id.replace(':', '-')}`, options: opts })
    }
    const s = scope.value
    const empty = text.value === ''
    const ctx = options.context()

    if (empty && ctx && (s === 'all' || s === 'actions')) {
      push('context', `En esta venta · ${ctx.label()}`, toOptions(contextActions.value, false))
    }

    if (status.value === 'unavailable') {
      const ids = RELATED_PAGES[s] ?? []
      push('related', 'Mientras tanto', toOptions(pageEntries.value.filter((p) => ids.includes(p.id)), false))
      return groups
    }
    if (status.value === 'forbidden' || status.value === 'prompt') return groups

    const response = remoteState.value === 'done' ? remoteResponse.value : null
    if (response?.exact) {
      push('exact', 'Coincidencia exacta', toOptions([remoteEntry(response.exact.scope, response.exact.item, 'exact')], false))
    }
    for (const remoteScope of REMOTE_ORDER) {
      const group = response?.groups.find((g) => g.scope === remoteScope)
      if (!group || group.items.length === 0) continue
      const id = `remote:${remoteScope}` as const
      const total = group.totalCapped ? '99+' : String(group.total)
      const label = `${SCOPE_LABELS[remoteScope === 'shipments' ? 'orders' : remoteScope]} · ${total}`
      push(id, label, toOptions(group.items.map((item) => remoteEntry(remoteScope, item, id)), false))
    }

    if (s === 'all' || s === 'actions') {
      const actions = empty ? actionEntries.value : [...contextActions.value.map((a) => ({ ...a, group: 'actions' as const })), ...actionEntries.value]
      push('actions', 'Acciones', toOptions(actions))
    }
    if (s === 'all' || s === 'pages') push('pages', 'Páginas', toOptions(pageEntries.value))
    return groups
  })

  const isEmptyResult = computed(
    () => text.value !== '' && status.value === 'ready' && resultGroups.value.every((g) => g.id === 'context'),
  )

  const groups = computed<SearchGroup[]>(() => {
    if (!isEmptyResult.value || scope.value === 'all') return resultGroups.value
    const q = text.value
    const broaden: SearchEntry = {
      id: 'suggestion:all',
      group: 'suggestions',
      title: `Buscar «${q}» en Todo`,
      context: `Quita el filtro ${SCOPE_LABELS[scope.value]}`,
      icon: 'i-lucide-search',
      shortcut: ['⌫'],
      keepOpen: true,
      run: () => setScope('all'),
    }
    return [{ id: 'suggestions', label: 'Prueba con', domId: 'gs-group-suggestions', options: toOptions([broaden], false) }]
  })

  const publicStatus = computed<GlobalSearchStatus>(() => (isEmptyResult.value ? 'empty' : status.value))

  const options$ = computed(() => groups.value.flatMap((g) => g.options))

  const activeIndex = computed(() => {
    const list = options$.value
    if (list.length === 0) return -1
    const at = activeId.value ? list.findIndex((o) => o.entry.id === activeId.value) : -1
    return at >= 0 ? at : 0
  })
  const activeOption = computed(() => options$.value[activeIndex.value] ?? null)

  watch([text, scope], () => {
    activeId.value = null
  })

  function setActiveIndex(index: number) {
    const list = options$.value
    if (list.length === 0) return
    const wrapped = ((index % list.length) + list.length) % list.length
    activeId.value = list[wrapped]!.entry.id
  }

  function jumpGroup(direction: 1 | -1) {
    const gs = groups.value
    if (gs.length === 0) return
    const current = activeOption.value?.entry.id
    const at = Math.max(0, gs.findIndex((g) => g.options.some((o) => o.entry.id === current)))
    const next = gs[(at + direction + gs.length) % gs.length]!
    activeId.value = next.options[0]?.entry.id ?? null
  }

  function setScope(next: GlobalSearchScope) {
    scope.value = next
  }

  function cycleScope(direction: 1 | -1) {
    const list = visibleScopes.value
    const at = list.indexOf(scope.value)
    const from = at >= 0 ? at : 0
    scope.value = list[(from + direction + list.length) % list.length]!
  }

  function reset() {
    query.value = ''
    scope.value = 'all'
    activeId.value = null
  }

  function close() {
    options.open.value = false
  }

  watch(options.open, (isOpen) => {
    if (!isOpen) {
      cancelRemote()
      reset()
    }
  })

  function runOption(option: SearchOption | null) {
    if (!option) return
    const { entry } = option
    if (entry.keepOpen) {
      void entry.run()
      return
    }
    close()
    // Run after the palette closes so a dialog the action opens is not stacked under it.
    void nextTick(() => entry.run())
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex(activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1))
        return
      case 'PageDown':
      case 'PageUp':
        event.preventDefault()
        jumpGroup(event.key === 'PageDown' ? 1 : -1)
        return
      case 'Enter':
        event.preventDefault()
        runOption(activeOption.value)
        return
      case 'Tab':
        event.preventDefault()
        cycleScope(event.shiftKey ? -1 : 1)
        return
      case 'Backspace':
        if (query.value === '' && scope.value !== 'all') {
          event.preventDefault()
          setScope('all')
        }
        return
      case 'Escape':
        event.preventDefault()
        close()
        return
      case 'F8':
        // The sale screen's own F8 (window listener) charges; the palette only gets out of the way.
        if (options.context()) close()
        return
    }
  }

  const liveMessage = computed(() => {
    const st = publicStatus.value
    if (st === 'loading') return `Buscando ${joinSpanish(remoteScopes.value.map((r) => REMOTE_NOUNS[r]))}…`
    if (st === 'error') return ''
    if (st === 'forbidden') return `No tienes acceso a ${SCOPE_LABELS[scope.value].toLowerCase()}.`
    if (st === 'unavailable') return `La búsqueda de ${SCOPE_LABELS[scope.value].toLowerCase()} llega pronto.`
    if (st === 'prompt') return ''
    if (st === 'empty') return scope.value === 'all' ? 'Sin resultados' : `Sin resultados en ${SCOPE_LABELS[scope.value]}.`
    const counted = groups.value.filter((g) => g.id !== 'suggestions')
    const total = counted.reduce((n, g) => n + g.options.length, 0)
    if (total === 0) return text.value ? 'Sin resultados' : ''
    const parts = counted.map((g) => {
      const n = g.options.length
      const [one, many] = NOUNS[g.id] ?? ['resultado', 'resultados']
      return `${n} ${n === 1 ? one : many}`
    })
    return `${total} ${total === 1 ? 'resultado' : 'resultados'}: ${parts.join(', ')}`
  })

  return {
    query,
    scope,
    text,
    visibleScopes,
    groups,
    options: options$,
    activeIndex,
    activeOption,
    status: publicStatus,
    liveMessage,
    remoteScopes,
    setScope,
    setActiveIndex,
    runOption,
    onKeydown,
    retry,
    close,
  }
}

export type GlobalSearchState = ReturnType<typeof useGlobalSearch>
