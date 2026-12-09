import { computed, nextTick, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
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
  GlobalSearchRecentsSource,
  GlobalSearchRemoteSource,
  RemoteSearchResponse,
  RemoteSearchScope,
  SearchRecent,
  SearchRecentInput,
} from '../remote/remote.types'
import { buildRemoteEntry, type RemoteRowDeps } from '../sources/remoteRows'
import { buildRecentEntries } from '../sources/recents'
import type { GlobalSearchScope, SearchContextRegistration, SearchEntry, SearchGroupId } from '../types'

/**
 * ODD global-search T3a — state of the shell palette (direction A): scopes and
 * prefixes, grouped results, the «En esta venta» group, the keyboard model and
 * the remote adapter states (loading, error, no results, no permission, and
 * «Pronto» while the remote source is not live).
 *
 * T3b — live GET /search rows (`sources/remoteRows`), the exact match first and
 * selected (owner L7: Enter confirms, never auto-add; an Enter that arrives
 * before the answer is ignored), Ctrl ↵ row primary actions, «Ver los N» /
 * «Mostrando 10 de N» / «99+». T3c — server recents: GET on open, POST after
 * acting, DELETE «Borrar recientes»; every recents failure is swallowed.
 */

export interface UseGlobalSearchOptions {
  open: Ref<boolean>
  pages: () => SearchEntry[]
  actions: () => SearchEntry[]
  context: () => SearchContextRegistration | null
  canAccess: CanAccess
  remote: GlobalSearchRemoteSource
  /** Opens a remote record. */
  navigate?: (to: string) => void
  /** Per-user server recents (T3c). Absent = no «Recientes» group. */
  recents?: GlobalSearchRecentsSource
  /** «Vender ahora» outside the sale (offered only with the permission to sell). */
  sellNow?: ((productId: string, variantId: string | null, presentationId?: string) => void) | null
  debounceMs?: number
  minChars?: number
  /** Quiet time before the live region speaks: once per settled result set (default 400 ms). */
  liveDelayMs?: number
}

export type GlobalSearchStatus = 'ready' | 'loading' | 'error' | 'empty' | 'prompt' | 'unavailable' | 'forbidden'

export interface SearchOption {
  entry: SearchEntry
  title: TextSegment[]
  context: TextSegment[]
  domId: string
}

export interface SearchGroupAction {
  label: string
  /** Accessible name when the visible label is short. */
  ariaLabel?: string
  run: () => void | Promise<void>
}

export interface SearchGroup {
  id: SearchGroupId
  label: string
  domId: string
  options: SearchOption[]
  /** Header link: «Ver los 23», «Borrar recientes». */
  action?: SearchGroupAction
}

const REMOTE_ORDER: readonly RemoteSearchScope[] = ['products', 'customers', 'sales', 'orders', 'quotations', 'shipments']

/** The same grant as «Nueva venta» (sources/actions): read:Sale + update:Sale. */
const SELL_REQUIRES: readonly PermissionTuple[] = [
  ['read', 'Sale'],
  ['update', 'Sale'],
]

/** Group label per server scope (shipments are «Guías», opened as their order). */
const REMOTE_LABELS: Record<RemoteSearchScope, string> = {
  products: SCOPE_LABELS.products,
  customers: SCOPE_LABELS.customers,
  sales: SCOPE_LABELS.sales,
  orders: SCOPE_LABELS.orders,
  quotations: SCOPE_LABELS.quotations,
  shipments: 'Guías',
}

/** Palette scope a «Ver los N» link applies. */
const SCOPE_OF_REMOTE: Record<RemoteSearchScope, GlobalSearchScope> = {
  products: 'products',
  customers: 'customers',
  sales: 'sales',
  orders: 'orders',
  quotations: 'quotations',
  shipments: 'orders',
}

const NOUNS: Partial<Record<SearchGroupId, [string, string]>> = {
  context: ['acción de la venta', 'acciones de la venta'],
  recents: ['reciente', 'recientes'],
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


export function useGlobalSearch(options: UseGlobalSearchOptions) {
  const debounceMs = options.debounceMs ?? 150
  const minChars = options.minChars ?? 2
  const liveDelayMs = options.liveDelayMs ?? 400

  const query = ref('')
  const scope = ref<GlobalSearchScope>('all')
  const activeId = ref<string | null>(null)
  /** The user moved the selection with the keyboard since the current query was typed. */
  let userMoved = false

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

  /** Sale-screen handlers for the business rows, only with the permissions they need. */
  const saleHandlers = computed(() => {
    const handlers = options.context()?.handlers
    return handlers && holdsAll(options.canAccess, handlers.requires) ? handlers : null
  })

  const rowDeps = computed<RemoteRowDeps>(() => ({
    navigate: (to) => options.navigate?.(to),
    sale: saleHandlers.value,
    sellNow: options.sellNow && holdsAll(options.canAccess, SELL_REQUIRES) ? options.sellNow : null,
  }))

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
  /** The debounce timer is running (a request for the current text is on its way). */
  const scheduled = ref(false)
  let requestSeq = 0
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function cancelRemote() {
    if (timer) clearTimeout(timer)
    timer = null
    scheduled.value = false
    controller?.abort()
    controller = null
    requestSeq++
  }

  function runRemote() {
    cancelRemote()
    // The query itself only travels in the request; it is never logged (risk item 2).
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
        // L7: the exact match is selected unless the user already chose a row with ↑/↓
        // for this query (a pointer resting over the list does not count).
        if (response?.exact && !userMoved) activeId.value = null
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
      scheduled.value = true
      timer = setTimeout(runRemote, debounceMs)
    },
    { immediate: true },
  )

  onScopeDispose(cancelRemote)

  function retry() {
    if (wantsRemote.value) runRemote()
  }

  /** A server answer for the current text is still pending (debounce or request). */
  const remotePending = computed(() => wantsRemote.value && (scheduled.value || remoteState.value === 'loading'))

  // ── Recents (T3c) ──────────────────────────────────────────────────────────
  const recentList = shallowRef<SearchRecent[]>([])
  let recentsController: AbortController | null = null

  function loadRecents() {
    const source = options.recents
    if (!source) return
    recentsController?.abort()
    const controller = new AbortController()
    recentsController = controller
    source
      .list(controller.signal)
      .then((list) => {
        if (recentsController === controller) recentList.value = Array.isArray(list) ? list : []
      })
      .catch(() => {
        // Fail soft: the palette works without «Recientes».
        if (recentsController === controller) recentList.value = []
      })
  }

  async function clearRecents() {
    const source = options.recents
    if (!source) return
    const previous = recentList.value
    recentList.value = []
    try {
      await source.clear()
    } catch {
      recentList.value = previous
    }
  }

  function record(input: SearchRecentInput) {
    const source = options.recents
    if (!source) return Promise.resolve()
    return source.add(input).catch(() => {
      // Fail soft: a lost recent never blocks the action.
    })
  }

  /** The query the user acted on (server searches only), then the item: the item ends on top. */
  function recordActed(entry: SearchEntry) {
    if (!options.recents) return
    const q = text.value
    // Privacy: a digits/separators-only query (a phone or a barcode) is never kept as a recent.
    const digitsOnly = /^[\d\s()+.-]+$/.test(q)
    const searched = !!entry.remote && q.length >= minChars && !digitsOnly
    void (async () => {
      if (searched) await record({ kind: 'query', label: q })
      if (entry.recent) await record(entry.recent)
    })()
  }

  watch(
    options.open,
    (isOpen) => {
      if (isOpen && text.value === '') loadRecents()
      if (!isOpen) recentsController?.abort()
    },
    { immediate: true },
  )

  const recentEntries = computed(() =>
    buildRecentEntries(recentList.value, {
      canAccess: options.canAccess,
      navigate: (to) => options.navigate?.(to),
      pages: pageEntries.value,
      searchFor: (label) => {
        query.value = label
      },
    }),
  )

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
    const push = (id: SearchGroupId, label: string, opts: SearchOption[], action?: SearchGroupAction) => {
      if (opts.length > 0) groups.push({ id, label, domId: `gs-group-${id.replace(':', '-')}`, options: opts, action })
    }
    const s = scope.value
    const empty = text.value === ''
    const ctx = options.context()

    if (empty && ctx && (s === 'all' || s === 'actions')) {
      push('context', `En esta venta · ${ctx.label()}`, toOptions(contextActions.value, false))
    }
    if (empty && s === 'all') {
      push('recents', 'Recientes', toOptions(recentEntries.value, false), {
        label: 'Borrar recientes',
        run: clearRecents,
      })
    }

    if (status.value === 'unavailable') {
      const ids = RELATED_PAGES[s] ?? []
      push('related', 'Mientras tanto', toOptions(pageEntries.value.filter((p) => ids.includes(p.id)), false))
      return groups
    }
    if (status.value === 'forbidden' || status.value === 'prompt') return groups

    const response = remoteState.value === 'done' ? remoteResponse.value : null
    const deps = rowDeps.value
    const exact = response?.exact ?? null
    if (exact) {
      push('exact', 'Coincidencia exacta', toOptions([buildRemoteEntry(exact.scope, exact.item, 'exact', deps)], false))
    }
    for (const remoteScope of REMOTE_ORDER) {
      const group = response?.groups.find((g) => g.scope === remoteScope)
      if (!group || group.items.length === 0) continue
      const id = `remote:${remoteScope}` as const
      // The exact item is shown once, at the top.
      const items = group.items.filter((item) => !(exact && exact.scope === remoteScope && exact.item.id === item.id))
      const total = group.totalCapped ? '99+' : String(group.total)
      const single = s !== 'all'
      const label = single && group.hasMore
        ? `${REMOTE_LABELS[remoteScope]} · Mostrando ${group.items.length} de ${total}`
        : `${REMOTE_LABELS[remoteScope]} · ${total}`
      const more: SearchGroupAction | undefined =
        !single && group.hasMore
          ? {
              label: group.totalCapped ? 'Ver más de 99' : `Ver los ${group.total}`,
              ariaLabel: `Ver ${group.totalCapped ? 'más de 99' : `los ${group.total}`} ${REMOTE_NOUNS[remoteScope]}`,
              run: () => setScope(SCOPE_OF_REMOTE[remoteScope]),
            }
          : undefined
      push(id, label, toOptions(items.map((item) => buildRemoteEntry(remoteScope, item, id, deps)), false), more)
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
    userMoved = false
  })

  /** Pointer hover (and keyboard moves through {@link moveActive}). */
  function setActiveIndex(index: number) {
    const list = options$.value
    if (list.length === 0) return
    const wrapped = ((index % list.length) + list.length) % list.length
    activeId.value = list[wrapped]!.entry.id
  }

  function moveActive(delta: 1 | -1) {
    if (options$.value.length === 0) return
    userMoved = true
    setActiveIndex(activeIndex.value + delta)
  }

  function jumpGroup(direction: 1 | -1) {
    const gs = groups.value
    if (gs.length === 0) return
    userMoved = true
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
    userMoved = false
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
    recordActed(entry)
    close()
    // Run after the palette closes so a dialog the action opens is not stacked under it.
    void nextTick(() => entry.run())
  }

  /** Ctrl ↵ / the row button: the row primary action in context (never offered when it cannot run). */
  function runPrimary(option: SearchOption | null) {
    const primary = option?.entry.primary
    if (!option || !primary) return
    recordActed(option.entry)
    close()
    void nextTick(() => primary.run())
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        moveActive(event.key === 'ArrowDown' ? 1 : -1)
        return
      case 'PageDown':
      case 'PageUp':
        event.preventDefault()
        jumpGroup(event.key === 'PageDown' ? 1 : -1)
        return
      case 'Enter':
        event.preventDefault()
        // Scanner (owner L7): an Enter before the answer would run a stale row or a
        // page. Ignore it; the exact match is then shown, selected, and waits for Enter.
        if (remotePending.value) return
        if (event.ctrlKey || event.metaKey) runPrimary(activeOption.value)
        else runOption(activeOption.value)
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

  const liveText = computed(() => {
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

  // The polite live region speaks once the results settle, not on every keystroke
  // or intermediate state (each new text restarts the quiet time).
  const announced = ref('')
  let liveTimer: ReturnType<typeof setTimeout> | null = null
  watch(liveText, (message) => {
    if (liveTimer) clearTimeout(liveTimer)
    liveTimer = setTimeout(() => {
      liveTimer = null
      announced.value = message
    }, liveDelayMs)
  })
  onScopeDispose(() => {
    if (liveTimer) clearTimeout(liveTimer)
  })
  const liveMessage = computed(() => announced.value)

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
    runPrimary,
    clearRecents,
    onKeydown,
    retry,
    close,
  }
}

export type GlobalSearchState = ReturnType<typeof useGlobalSearch>
