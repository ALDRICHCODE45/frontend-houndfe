/**
 * linked-products T4 (S4, handoff 75 §5, §7; artboard 04): «¿Aplicar también en otras sucursales?».
 *
 * `run()` wraps a normal save of a linked product:
 *
 *   ASK            preview → dialog → (cancel: nothing saved) → save here → apply → result per branch
 *   ALL_EXCEPT_OWN preview → save here → apply everywhere it can, keeping each branch's own values
 *   ALL            preview → save here → apply every key everywhere it can
 *   NEVER          save here only (no preview)
 *
 * The source save is never undone or blocked by the other branches; apply runs only after it
 * succeeded. A product that is not linked saves exactly as before (no preference, no preview).
 * When the view does not know yet whether it is linked, the save waits for it (bounded); if it
 * cannot be checked, it saves here only and says so — the ask is never skipped silently.
 * Without the dialog a compact toast reports what was skipped or failed, with «Ver detalle».
 * Views mount one `ProductLinkedApplyDialog` and `provideLinkedApply()` it to child sections.
 */
import { inject, provide, reactive, type InjectionKey } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productLinksApi } from '../api/product-links.api'
import type {
  LinkedApplyMode,
  LinkedApplyResult,
  LinkedApplyTarget,
  LinkedPreview,
} from '../interfaces/product-links.types'
import {
  buildLinkedApplyRows,
  isLinkedCostKey,
  linkedFieldKeys,
  linkedApplyResultView,
  linkedAutoTargets,
  linkedChangeRows,
  linkedSkippedRowView,
  linkedTargetsFor,
  sanitizeLinkedChanges,
  type LinkedApplyResultView,
  type LinkedApplyRow,
  type LinkedChangeRow,
  type LinkedValueContext,
} from '../utils/linkedApply'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
    actions?: { label: string; color?: string; variant?: string; onClick?: () => void }[]
  }) => void
}

export interface LinkedSaveRequest {
  /** §5.1 keys of this edit (stock keys are dropped). */
  changes: readonly string[]
  /** The new values in the preview shape, for «antes → ahora» and the own-value warning. */
  after?: Readonly<Record<string, unknown>>
  /** «Antes» overrides (e.g. the name of a variant about to be deleted). */
  before?: Readonly<Record<string, unknown>>
  /** The normal save here; true when it succeeded. Omitted when the source is already saved. */
  save?: () => Promise<boolean>
  /** Dialog title; defaults to «¿Aplicar también en otras sucursales?». */
  title?: string
  /** Footer verbs: «<hereVerb> <actual>» and «<applyVerb> N sucursales» (default «Guardar solo en» / «Guardar y aplicar en»). */
  hereVerb?: string
  applyVerb?: string
  /**
   * T6: an explicit action of the user («Aplicar imágenes en…»). The preference only decides whether
   * the dialog shows: with `NEVER` it still opens it instead of doing nothing.
   */
  explicit?: boolean
}

export type LinkedRunOutcome = 'saved' | 'cancelled' | 'failed'

export interface LinkedResultRow {
  tenantId: string
  name: string
  view: LinkedApplyResultView
}

export interface LinkedApplyState {
  open: boolean
  phase: 'ask' | 'working' | 'result'
  /** The source is already saved: the dialog only applies. */
  afterSave: boolean
  title: string
  hereVerb: string
  applyVerb: string
  changes: string[]
  changeRows: LinkedChangeRow[]
  rows: LinkedApplyRow[]
  selected: string[]
  /** Keys excluded with «Ver detalle», per branch. */
  excluded: Record<string, string[]>
  /** The preference chosen in the dialog (saved on confirm). */
  mode: LinkedApplyMode
  savedMode: LinkedApplyMode
  results: LinkedResultRow[]
  /** What was saved here, in words (the «Guardado» row). */
  savedHere: string
  notice: string | null
  busy: Record<string, boolean>
}

export interface LinkedApplyOptions {
  productId: () => string
  /**
   * Whether the product is linked. A promise when the view does not know yet (/linked still
   * loading): the save waits for it, bounded by `linkedCheckTimeoutMs`. `null` = it could not be
   * checked: the source saves here only, with a notice (never blocked, never a silent skip).
   */
  isLinked: () => boolean | Promise<boolean | null>
  /** How long a save waits for an unknown link state (default 5 s). */
  linkedCheckTimeoutMs?: number
  currentBranchName: () => string
  /** `read:ProductCost` here: without it no cost key is ever sent (403 LINKED_COST_NOT_READABLE). */
  canReadCost: () => boolean
  context?: () => LinkedValueContext
  /** After any apply (e.g. refresh the detail: a new variant gets its link key). */
  onApplied?: () => void
}

const LINKED_CHECK_TIMEOUT_MS = 5_000
const COST_NOTICE = 'El costo no se aplicó en otras sucursales: no tienes permiso para ver el costo aquí.'
const DEFAULT_TITLE = '¿Aplicar también en otras sucursales?'

type Decision = 'cancel' | 'here' | 'apply'

function errorCode(error: unknown): string | null {
  const data = (error as { response?: { data?: { error?: unknown; code?: unknown } } })?.response?.data
  const code = data?.error ?? data?.code
  return typeof code === 'string' ? code : null
}

/** `load`: read it on mount (the preference control); the save flow reads it only when needed. */
/** « Norte conserva su valor propio.» / « Norte, Sur conservan su valor propio.» (empty when none). */
export function keptOwnText(names: readonly string[]): string {
  if (names.length === 0) return ''
  return ` ${names.join(', ')} ${names.length === 1 ? 'conserva' : 'conservan'} su valor propio.`
}

export function useLinkedApplyPreference(load = false) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const userId = () => authStore.user?.id ?? ''
  const queryKey = () => productQueryKeys.linkedPreference(userId())

  const query = useQuery({
    queryKey: productQueryKeys.linkedPreference(userId()),
    queryFn: () => productLinksApi.getPreference(),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    enabled: load,
  })

  /** The cached preference, loading it once; a failed read is ASK (§7 default). */
  async function read(): Promise<LinkedApplyMode> {
    try {
      const preference = await queryClient.fetchQuery({
        queryKey: queryKey(),
        queryFn: () => productLinksApi.getPreference(),
        staleTime: 5 * 60_000,
      })
      return preference.applyMode
    } catch {
      return 'ASK'
    }
  }

  const mutation = useMutation({
    mutationFn: (applyMode: LinkedApplyMode) => productLinksApi.setPreference(applyMode),
    onSuccess: (preference) => queryClient.setQueryData(queryKey(), preference),
  })

  return { query, read, save: (mode: LinkedApplyMode) => mutation.mutateAsync(mode), saving: mutation.isPending }
}

export function useLinkedApply(options: LinkedApplyOptions) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const toast = useToast()
  const preference = useLinkedApplyPreference()
  const context = () => options.context?.() ?? {}
  const here = () => options.currentBranchName() || 'esta sucursal'

  const state = reactive<LinkedApplyState>({
    open: false,
    phase: 'ask',
    afterSave: false,
    title: DEFAULT_TITLE,
    hereVerb: 'Guardar solo en',
    applyVerb: 'Guardar y aplicar en',
    changes: [],
    changeRows: [],
    rows: [],
    selected: [],
    excluded: {},
    mode: 'ASK',
    savedMode: 'ASK',
    results: [],
    savedHere: '',
    notice: null,
    busy: {},
  })

  let decide: ((decision: Decision) => void) | null = null
  let work: Promise<unknown> = Promise.resolve()
  /** Every branch of the last preview (for the result list) and what was asked per branch. */
  let allRows: LinkedApplyRow[] = []
  const resultsByTenant = new Map<string, LinkedApplyResult>()
  const askedTargets = new Map<string, LinkedApplyTarget>()
  /** Without the dialog: branches left alone because every change there was their own value. */
  const keptOwn = new Set<string>()
  const branchesWord = (count: number) => (count === 1 ? '1 sucursal' : `${count} sucursales`)

  /** T6: the keys «Aplicar sin el SKU / el código» leaves out there; empty when it cannot help. */
  function excludableKeys(tenantId: string, view: LinkedApplyResultView): string[] {
    if (view.action !== 'exclude' || !view.excludeField) return []
    const already = askedTargets.get(tenantId)?.excludeChanges ?? []
    const keys = linkedFieldKeys(state.changes, view.excludeField).filter((key) => !already.includes(key))
    const left = state.changes.filter((key) => !already.includes(key) && !keys.includes(key))
    return left.length > 0 ? keys : []
  }

  function resultView(tenantId: string, result: LinkedApplyResult, name: string): LinkedApplyResultView {
    const view = linkedApplyResultView(result, name, context())
    if (view.action === 'exclude' && excludableKeys(tenantId, view).length === 0) return { ...view, action: 'none' }
    return view
  }

  function rebuildResults() {
    state.results = allRows.map((row) => {
      const result = resultsByTenant.get(row.tenantId)
      if (result) return { tenantId: row.tenantId, name: row.name, view: resultView(row.tenantId, result, row.name) }
      if (!row.selectable) return { tenantId: row.tenantId, name: row.name, view: linkedSkippedRowView(row) }
      if (keptOwn.has(row.tenantId)) {
        const own = row.keys.filter((key) => key.ownValue).map((key) => key.label)
        return {
          tenantId: row.tenantId,
          name: row.name,
          view: {
            tone: 'neutral',
            badge: 'Conserva su valor',
            text: `${row.name} tiene su propio valor en ${own.join(', ') || 'estos campos'}; se quedó como estaba.`,
            notes: [],
            action: 'none',
          },
        }
      }
      return {
        tenantId: row.tenantId,
        name: row.name,
        view: { tone: 'neutral', badge: 'Sin aplicar', text: `No la elegiste; ${row.name} se quedó como estaba.`, notes: [], action: 'none' },
      }
    })
  }

  async function invalidateLinked() {
    const tenant = authStore.currentTenantId ?? ''
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.linked(tenant, options.productId()) }),
      // linked-products T7: the apply wrote history events; «Historial de sucursales» reads them on open.
      queryClient.invalidateQueries({ queryKey: productQueryKeys.linkHistory(tenant, options.productId()), refetchType: 'none' }),
    ])
  }

  /** POST apply; a 403 LINKED_COST_NOT_READABLE drops the cost keys and tries once more (no tokens). */
  async function apply(changes: string[], targets: LinkedApplyTarget[]): Promise<void> {
    if (targets.length === 0) return
    for (const target of targets) askedTargets.set(target.tenantId, target)
    let results: LinkedApplyResult[]
    try {
      results = await productLinksApi.apply(options.productId(), { changes, targets })
    } catch (error) {
      if (errorCode(error) !== 'LINKED_COST_NOT_READABLE') {
        results = targets.map((target) => ({ tenantId: target.tenantId, status: 'FAILED' as const }))
      } else {
        state.notice = COST_NOTICE
        const without = changes.filter((key) => !isLinkedCostKey(key))
        state.changes = without
        const retargets = targets
          .map((target) => {
            const exclude = (target.excludeChanges ?? []).filter((key) => without.includes(key))
            return { tenantId: target.tenantId, ...(exclude.length > 0 ? { excludeChanges: exclude } : {}) }
          })
          .filter((target) => without.some((key) => !(target.excludeChanges ?? []).includes(key)))
        if (retargets.length === 0) return
        for (const target of retargets) askedTargets.set(target.tenantId, target)
        try {
          results = await productLinksApi.apply(options.productId(), { changes: without, targets: retargets })
        } catch {
          results = retargets.map((target) => ({ tenantId: target.tenantId, status: 'FAILED' as const }))
        }
      }
    }
    for (const result of results) resultsByTenant.set(result.tenantId, result)
    rebuildResults()
    void invalidateLinked()
    options.onApplied?.()
  }

  async function persistMode() {
    if (state.mode === state.savedMode) return
    try {
      const saved = await preference.save(state.mode)
      state.savedMode = saved.applyMode
    } catch {
      toast.add({ title: 'No se pudo guardar tu preferencia', description: 'Inténtalo de nuevo la próxima vez que guardes.', color: 'warning' })
    }
  }

  function openAsk(input: { title: string; changeRows: LinkedChangeRow[]; rows: LinkedApplyRow[]; afterSave: boolean }) {
    state.title = input.title
    state.changeRows = input.changeRows
    state.rows = input.rows
    state.afterSave = input.afterSave
    state.selected = input.rows.filter((row) => row.selectable).map((row) => row.tenantId)
    for (const row of input.rows) state.excluded[row.tenantId] ??= []
    state.phase = 'ask'
    state.open = true
    return new Promise<Decision>((resolve) => {
      decide = resolve
    })
  }

  function summaryToast() {
    if (state.results.length === 0) return
    const kept = state.results.filter((row) => keptOwn.has(row.tenantId))
    // «Sin cambios» is never counted as applied (design/system.md, per-branch result list).
    const same = state.results.filter((row) => row.view.unchanged)
    const done = state.results.filter((row) => row.view.tone === 'success' && !row.view.unchanged)
    const problems = state.results.filter((row) => row.view.tone !== 'success' && !keptOwn.has(row.tenantId))
    const sameText =
      same.length === 0
        ? ''
        : ` ${same.map((row) => row.name).join(', ')} ${same.length === 1 ? 'ya tenía' : 'ya tenían'} esos mismos valores.`
    const keptText = `${sameText}${keptOwnText(kept.map((row) => row.name))}`
    const details = [{ label: 'Ver detalle', color: 'neutral', variant: 'outline', onClick: openResults }]
    if (problems.length > 0) {
      toast.add({
        title: `${here()} quedó guardado`,
        description: `Se aplicó en ${done.length} de ${branchesWord(state.results.length)}. ${problems.map((row) => `${row.name}: ${row.view.badge}`).join('; ')}.${keptText}`,
        color: 'warning',
        actions: details,
      })
      return
    }
    if (done.length === 0 && same.length > 0 && kept.length === 0) {
      toast.add({ title: `${here()} quedó guardado`, description: sameText.trim(), color: 'neutral' })
      return
    }
    if (done.length > 0) {
      toast.add({
        title: 'También se aplicó en otras sucursales',
        description: `${done.map((row) => row.name).join(', ')}.${keptText}`,
        color: 'success',
      })
      return
    }
    toast.add({ title: `${here()} quedó guardado`, description: keptText.trim(), color: 'neutral', actions: details })
  }

  function openResults() {
    state.phase = 'result'
    state.open = true
  }

  /** The pending link state, or null when it failed or took longer than the bound. */
  function boundedLinkCheck(pending: Promise<boolean | null>): Promise<boolean | null> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.linkedCheckTimeoutMs ?? LINKED_CHECK_TIMEOUT_MS)
    })
    return Promise.race([pending.catch(() => null), timeout]).finally(() => clearTimeout(timer))
  }

  async function execute(request: LinkedSaveRequest): Promise<LinkedRunOutcome> {
    const save = request.save ?? (async () => true)
    const afterSave = !request.save
    const saveHere = async (): Promise<LinkedRunOutcome> => ((await save()) ? 'saved' : 'failed')
    let changes = sanitizeLinkedChanges(request.changes)
    if (changes.length === 0) return saveHere()
    // Known and not linked: saves at once, exactly as before (no wait, no preference read).
    const linkedNow = options.isLinked()
    if (linkedNow === false) return saveHere()
    const linked = linkedNow === true ? true : await boundedLinkCheck(linkedNow)
    if (linked === false) return saveHere()
    if (linked === null) {
      const outcome = await saveHere()
      if (outcome === 'saved') {
        toast.add({ title: `Se guardó solo en ${here()}: no se pudo revisar las sucursales vinculadas.`, color: 'warning' })
      }
      return outcome
    }

    const mode = await preference.read()
    if (mode === 'NEVER' && !request.explicit) return saveHere()
    const ask = mode === 'ASK' || mode === 'NEVER'

    state.notice = null
    if (!options.canReadCost()) {
      const without = changes.filter((key) => !isLinkedCostKey(key))
      if (without.length !== changes.length) state.notice = COST_NOTICE
      changes = without
    }
    if (changes.length === 0) return saveHere()

    let preview: LinkedPreview
    try {
      preview = await productLinksApi.preview(options.productId(), changes)
    } catch {
      toast.add({
        title: 'No se pudo revisar las otras sucursales',
        description: afterSave ? `Se guardó solo en ${here()}.` : `Se guarda solo en ${here()}.`,
        color: 'warning',
      })
      return saveHere()
    }
    if (!preview.groupId || preview.branches.length === 0) return saveHere()

    const after = request.after ?? {}
    const rows = buildLinkedApplyRows(preview, { changes, after, context: context(), afterSave, before: request.before })
    const changeRows = linkedChangeRows(changes, preview.source, after, context(), { before: request.before, afterSave })
    allRows = rows
    resultsByTenant.clear()
    askedTargets.clear()
    keptOwn.clear()
    state.changes = changes
    state.excluded = {}
    state.busy = {}
    state.results = []
    state.savedHere = changeRows.map((row) => row.label).join(', ')
    state.mode = mode
    state.savedMode = mode
    state.hereVerb = request.hereVerb ?? 'Guardar solo en'
    state.applyVerb = request.applyVerb ?? (afterSave ? 'Aplicar en' : 'Guardar y aplicar en')

    let targets: LinkedApplyTarget[]
    if (ask) {
      const decision = await openAsk({ title: request.title ?? DEFAULT_TITLE, changeRows, rows, afterSave })
      decide = null
      if (decision === 'cancel') {
        state.open = false
        return 'cancelled'
      }
      void persistMode()
      if (decision === 'here') {
        state.open = false
        return saveHere()
      }
      targets = linkedTargetsFor(rows, state.selected, state.excluded)
      state.phase = 'working'
    } else {
      targets = linkedAutoTargets(rows, mode as 'ALL' | 'ALL_EXCEPT_OWN')
      for (const row of rows) {
        if (row.selectable && !targets.some((target) => target.tenantId === row.tenantId)) keptOwn.add(row.tenantId)
      }
    }

    if (!(await save())) {
      state.open = false
      return 'failed'
    }
    await apply(changes, targets)
    rebuildResults()
    if (ask) state.phase = 'result'
    else summaryToast()
    return 'saved'
  }

  /** Saves through the dialog when the product is linked; resolves when everything is done. */
  function run(request: LinkedSaveRequest): Promise<LinkedRunOutcome> {
    const promise = execute(request)
    work = promise.catch(() => undefined)
    return promise
  }

  /** «Guardar y aplicar en N sucursales» / «Aplicar en N sucursales». */
  async function confirm() {
    decide?.('apply')
    await work
  }

  /** «Guardar solo en <actual>» / «Ahora no». */
  async function saveHereOnly() {
    if (state.afterSave && state.results.length > 0) {
      state.phase = 'result'
      decide?.('cancel')
      state.open = true
      return
    }
    decide?.('here')
    await work
  }

  /** ✕ / Esc: nothing is saved (ask) or the dialog just closes (result). */
  function cancel() {
    if (decide) decide('cancel')
    state.open = false
  }

  function toggleKey(tenantId: string, key: string) {
    const current = state.excluded[tenantId] ?? []
    state.excluded[tenantId] = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
  }

  /** «Reintentar»: apply again to that branch only, as it was asked, without token. */
  async function retry(tenantId: string) {
    if (state.busy[tenantId]) return
    const asked = askedTargets.get(tenantId) ?? { tenantId }
    const { token: _token, ...target } = asked
    state.busy[tenantId] = true
    try {
      await apply(state.changes, [target])
    } finally {
      state.busy[tenantId] = false
    }
  }

  /** T6 «Aplicar sin el SKU / el código»: apply again to that branch only, without that field. */
  async function applyWithout(tenantId: string) {
    if (state.busy[tenantId]) return
    const row = state.results.find((item) => item.tenantId === tenantId)
    const keys = row ? excludableKeys(tenantId, row.view) : []
    if (keys.length === 0) return
    const asked = askedTargets.get(tenantId) ?? { tenantId }
    const { token: _token, ...target } = asked
    const excludeChanges = [...new Set([...(target.excludeChanges ?? []), ...keys])]
    state.busy[tenantId] = true
    try {
      await apply(state.changes, [{ ...target, excludeChanges }])
    } finally {
      state.busy[tenantId] = false
    }
  }

  /** «Revisar de nuevo» (CONFLICT): a new preview, the dialog for that branch only, then apply. */
  async function review(tenantId: string) {
    if (state.busy[tenantId]) return
    state.busy[tenantId] = true
    let preview: LinkedPreview
    try {
      preview = await productLinksApi.preview(options.productId(), state.changes)
    } catch {
      state.busy[tenantId] = false
      toast.add({ title: 'No se pudo revisar la sucursal', description: 'Inténtalo de nuevo en un momento.', color: 'warning' })
      return
    }
    state.busy[tenantId] = false
    const rows = buildLinkedApplyRows(preview, { changes: state.changes, after: {}, context: context(), afterSave: true }).filter(
      (row) => row.tenantId === tenantId,
    )
    if (rows.length === 0) return
    allRows = allRows.map((row) => rows.find((next) => next.tenantId === row.tenantId) ?? row)
    const changeRows = linkedChangeRows(state.changes, preview.source, {}, context(), { afterSave: true })
    const promise = (async () => {
      state.applyVerb = 'Aplicar en'
      const decision = await openAsk({ title: `Revisar ${rows[0]!.name}`, changeRows, rows, afterSave: true })
      decide = null
      if (decision !== 'apply') {
        rebuildResults()
        state.phase = 'result'
        return
      }
      void persistMode()
      state.phase = 'working'
      await apply(state.changes, linkedTargetsFor(rows, state.selected, state.excluded))
      state.phase = 'result'
    })()
    work = promise
    await Promise.resolve()
  }

  function close() {
    if (decide) decide('cancel')
    state.open = false
  }

  return {
    state,
    run,
    confirm,
    saveHereOnly,
    cancel,
    close,
    toggleKey,
    retry,
    applyWithout,
    review,
    openResults,
    currentBranchName: here,
  }
}

export type LinkedApplyFlow = ReturnType<typeof useLinkedApply>

/** What a section needs: run one save through «¿Aplicar también en…?» (the flow, or a session). */
export interface LinkedSaveRunner {
  run: (request: LinkedSaveRequest) => Promise<LinkedRunOutcome>
}

const LINKED_APPLY_KEY: InjectionKey<LinkedSaveRunner> = Symbol('linked-apply')

/** The detail shares its flow with its sections (prices, variants…); a modal may share a session. */
export function provideLinkedApply(flow: LinkedSaveRunner) {
  provide(LINKED_APPLY_KEY, flow)
}

/** The flow of the surrounding view, or null outside one (then a section saves as always). */
export function useInjectedLinkedApply(): LinkedSaveRunner | null {
  return inject(LINKED_APPLY_KEY, null)
}

/** Runs `request` through the injected flow, or just saves when there is none. */
export async function saveWithLinkedApply(flow: LinkedSaveRunner | null, request: LinkedSaveRequest): Promise<LinkedRunOutcome> {
  if (flow) return flow.run(request)
  if (!request.save) return 'saved'
  return (await request.save()) ? 'saved' : 'failed'
}

export interface LinkedApplySessionOptions {
  /** The dialog title when the session ends (e.g. «¿Aplicar los cambios de Chico…?»). */
  title: () => string
}

/**
 * T6: one ask per modal session. Each change saves at once (autosave, no dialog) and its keys are
 * collected; `finish()` (the modal closes) runs the flow ONCE with every key, as an already-saved
 * edit: «Antes» is the value when the session started, the footer reads «Ahora no» / «Aplicar en N
 * sucursales», and the preference works as for any save. Without a flow it just saves.
 */
export function useLinkedApplySession(flow: LinkedSaveRunner | null, options: LinkedApplySessionOptions) {
  let changes: string[] = []
  let before: Record<string, unknown> = {}
  let after: Record<string, unknown> = {}
  const pending = new Set<Promise<unknown>>()

  function reset() {
    changes = []
    before = {}
    after = {}
  }

  async function record(request: LinkedSaveRequest): Promise<LinkedRunOutcome> {
    const saved = request.save ? await request.save() : true
    if (!saved) return 'failed'
    for (const key of sanitizeLinkedChanges(request.changes)) {
      if (!changes.includes(key)) {
        changes.push(key)
        if (request.before && key in request.before) before[key] = request.before[key]
      }
      if (request.after && key in request.after) after[key] = request.after[key]
    }
    return 'saved'
  }

  const runner: LinkedSaveRunner = {
    run(request) {
      if (!flow) return saveWithLinkedApply(null, request)
      const promise = record(request)
      pending.add(promise)
      void promise.finally(() => pending.delete(promise)).catch(() => undefined)
      return promise
    },
  }

  /** Waits for the saves still running, then asks once; null when there was nothing to ask. */
  async function finish(): Promise<LinkedRunOutcome | null> {
    await Promise.allSettled([...pending])
    if (!flow || changes.length === 0) {
      reset()
      return null
    }
    const request: LinkedSaveRequest = {
      changes: [...changes],
      before: { ...before },
      after: { ...after },
      title: options.title(),
      applyVerb: 'Aplicar en',
    }
    reset()
    return flow.run(request)
  }

  return { runner, finish, reset }
}
