/**
 * linked-customers T4 (S2, S4, S5; handoff 76 §6, board 05): «¿Aplicar también en otras
 * sucursales?» for customers — the same flow as products (`products/composables/useLinkedApply.ts`).
 *
 * `run()` wraps a normal save of a linked customer:
 *
 *   ASK            preview → dialog → (cancel: nothing saved) → save here → apply → result per branch
 *   ALL_EXCEPT_OWN preview → save here → apply everywhere it can, keeping each branch's own values
 *   ALL            preview → save here → apply every key everywhere it can
 *   NEVER          save here only (no preview)
 *
 * The source save is never undone or blocked by the other branches; apply runs only after it
 * succeeded. A customer that is not linked saves exactly as before (no preference, no preview).
 * When the view does not know yet whether it is linked, the save waits for it (bounded); if it
 * cannot be checked, it saves here only and says so. Without `save` the source is already saved
 * (an address or pet just added, an archive): the dialog asks «Ahora no» / «Agregar en N
 * sucursales». Money never travels (§6.1): money keys are dropped before anything is asked. A phone
 * the user may not read here is left out with a notice (403 LINKED_PHONE_NOT_READABLE likewise).
 */
import { inject, provide, reactive, type InjectionKey } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerLinksApi, linkErrorCode } from '../api/customer-links.api'
import { readCustomerMoved } from '@/features/POS/sales/utils/customerMovedError'
import type {
  CustomerApplyResult,
  CustomerApplyTarget,
  CustomerLinkedPreview,
  LinkedCustomerApplyMode,
} from '../interfaces/customer-links.types'
import {
  buildCustomerApplyRows,
  customerApplyResultView,
  customerAutoTargets,
  customerChangeRows,
  customerSkippedRowView,
  customerTargetsFor,
  linkedCustomerKeyLabels,
  sanitizeCustomerChanges,
  type CustomerApplyResultView,
  type CustomerApplyRow,
  type CustomerChangeRow,
  type LinkedValueContext,
} from '../utils/customerLinkedApply'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
    actions?: { label: string; color?: string; variant?: string; onClick?: () => void }[]
  }) => void
}

export interface CustomerLinkedSaveRequest {
  customerId: string
  /** §6.1 keys of this change (money keys are dropped). */
  changes: readonly string[]
  /** The new values in the preview shape, for «antes → ahora» and the own-value warning. */
  after?: Readonly<Record<string, unknown>>
  /** The normal save here; true when it succeeded. Omitted when the source is already saved. */
  save?: () => Promise<boolean>
  /** Dialog title; defaults to «¿Aplicar también en otras sucursales?». */
  title?: string
  /** Footer verb of the primary: «<applyVerb> N sucursales». */
  applyVerb?: string
}

export type CustomerLinkedRunOutcome = 'saved' | 'cancelled' | 'failed'

export interface CustomerLinkedResultRow {
  tenantId: string
  name: string
  view: CustomerApplyResultView
}

export interface CustomerLinkedApplyState {
  open: boolean
  phase: 'ask' | 'working' | 'result'
  /** The source is already saved: the dialog only applies. */
  afterSave: boolean
  title: string
  applyVerb: string
  changes: string[]
  changeRows: CustomerChangeRow[]
  rows: CustomerApplyRow[]
  selected: string[]
  /** Keys excluded with «Ver detalle», per branch. */
  excluded: Record<string, string[]>
  /** The preference chosen in the dialog (saved on confirm). */
  mode: LinkedCustomerApplyMode
  savedMode: LinkedCustomerApplyMode
  results: CustomerLinkedResultRow[]
  /** What was saved here, in words (the «Guardado» row). */
  savedHere: string
  notice: string | null
  busy: Record<string, boolean>
}

export interface CustomerLinkedApplyOptions {
  /**
   * Whether the customer is linked. A promise when the view does not know yet (/linked still
   * loading): the save waits for it, bounded. `null` = it could not be checked: the source saves
   * here only, with a notice (never blocked, never a silent skip).
   */
  isLinked: (customerId: string) => boolean | Promise<boolean | null>
  currentBranchName: () => string
  context?: () => LinkedValueContext
  /** How long a save waits for an unknown link state (default 5 s). */
  linkedCheckTimeoutMs?: number
  /** After any apply (e.g. refresh the page). */
  onApplied?: (customerId: string) => void
}

const LINKED_CHECK_TIMEOUT_MS = 5_000
const DEFAULT_TITLE = '¿Aplicar también en otras sucursales?'
const PHONE_NOTICE = 'El teléfono no se aplica en otras sucursales: no tienes permiso para ver teléfonos aquí.'

type Decision = 'cancel' | 'here' | 'apply'

/** « Norte conserva su valor propio.» / « Norte, Sur conservan su valor propio.» (empty when none). */
export function keptOwnText(names: readonly string[]): string {
  if (names.length === 0) return ''
  return ` ${names.join(', ')} ${names.length === 1 ? 'conserva' : 'conservan'} su valor propio.`
}

/** The preference (§6): read once and cached per user; a failed read is ASK. */
export function useCustomerApplyPreference() {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const queryKey = () => customerQueryKeys.linkedPreference(authStore.user?.id ?? '')

  async function read(): Promise<LinkedCustomerApplyMode> {
    try {
      const preference = await queryClient.fetchQuery({
        queryKey: queryKey(),
        queryFn: () => customerLinksApi.getPreference(),
        staleTime: 5 * 60_000,
      })
      return preference.applyMode
    } catch {
      return 'ASK'
    }
  }

  async function save(mode: LinkedCustomerApplyMode) {
    const saved = await customerLinksApi.setPreference(mode)
    queryClient.setQueryData(queryKey(), saved)
    return saved
  }

  return { read, save, queryKey }
}

export function useCustomerLinkedApply(options: CustomerLinkedApplyOptions) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  const toast = useToast()
  const preference = useCustomerApplyPreference()
  const context = () => options.context?.() ?? {}
  const here = () => options.currentBranchName() || 'esta sucursal'

  const state = reactive<CustomerLinkedApplyState>({
    open: false,
    phase: 'ask',
    afterSave: false,
    title: DEFAULT_TITLE,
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
  let customerId = ''
  let allRows: CustomerApplyRow[] = []
  const resultsByTenant = new Map<string, CustomerApplyResult>()
  const askedTargets = new Map<string, CustomerApplyTarget>()
  /** Without the dialog: branches left alone because every change there was their own value. */
  const keptOwn = new Set<string>()
  const branchesWord = (count: number) => (count === 1 ? '1 sucursal' : `${count} sucursales`)

  function rebuildResults() {
    state.results = allRows.map((row) => {
      const result = resultsByTenant.get(row.tenantId)
      if (result) return { tenantId: row.tenantId, name: row.name, view: customerApplyResultView(result, row.name, context()) }
      if (!row.selectable) return { tenantId: row.tenantId, name: row.name, view: customerSkippedRowView(row) }
      if (keptOwn.has(row.tenantId)) {
        const own = row.keys.filter((key) => key.ownValue).map((key) => key.label)
        return {
          tenantId: row.tenantId,
          name: row.name,
          view: {
            tone: 'neutral' as const,
            badge: 'Conserva su valor',
            text: `${row.name} tiene su propio valor en ${own.join(', ') || 'estos campos'}; se quedó como estaba.`,
            notes: [],
            action: 'none' as const,
          },
        }
      }
      return {
        tenantId: row.tenantId,
        name: row.name,
        view: { tone: 'neutral' as const, badge: 'Sin aplicar', text: `No la elegiste; ${row.name} se quedó como estaba.`, notes: [], action: 'none' as const },
      }
    })
  }

  async function invalidate() {
    const tenant = authStore.currentTenantId ?? ''
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.linked(tenant, customerId) }),
      // The apply wrote history events; «Historial de sucursales» reads them on open.
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.linkHistory(tenant, customerId), refetchType: 'none' }),
    ])
  }

  /** POST apply; a 403 LINKED_PHONE_NOT_READABLE drops the phone and tries once more (no tokens). */
  async function apply(changes: string[], targets: CustomerApplyTarget[]): Promise<void> {
    if (targets.length === 0) return
    for (const target of targets) askedTargets.set(target.tenantId, target)
    let results: CustomerApplyResult[]
    try {
      results = await customerLinksApi.apply(customerId, { changes, targets })
    } catch (error) {
      // move-user-customer T4: THIS customer moved (409): nothing to retry; say it instead of «Falló».
      const moved = readCustomerMoved(error)
      if (moved) {
        state.notice = `Este cliente se movió a ${moved.branchName ?? 'otra sucursal'}: ya no se aplica en otras sucursales desde aquí.`
        toast.add({ title: state.notice, color: 'warning' })
        return
      }
      if (linkErrorCode(error) !== 'LINKED_PHONE_NOT_READABLE') {
        results = targets.map((target) => ({ tenantId: target.tenantId, status: 'FAILED' as const }))
      } else {
        state.notice = PHONE_NOTICE
        const without = changes.filter((key) => key !== 'phone')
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
          results = await customerLinksApi.apply(customerId, { changes: without, targets: retargets })
        } catch {
          results = retargets.map((target) => ({ tenantId: target.tenantId, status: 'FAILED' as const }))
        }
      }
    }
    for (const result of results) resultsByTenant.set(result.tenantId, result)
    rebuildResults()
    void invalidate()
    options.onApplied?.(customerId)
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

  function openAsk(input: { title: string; changeRows: CustomerChangeRow[]; rows: CustomerApplyRow[]; afterSave: boolean }) {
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
      same.length === 0 ? '' : ` ${same.map((row) => row.name).join(', ')} ${same.length === 1 ? 'ya tenía' : 'ya tenían'} esos mismos valores.`
    // ALL_EXCEPT_OWN: a branch that got some changes but kept its own value in others says which.
    const partlyKept = done
      .map((row) => {
        const result = resultsByTenant.get(row.tenantId)
        return result?.status === 'APPLIED' && result.excluded.length > 0 ? `${row.name} conserva su valor propio en ${linkedCustomerKeyLabels(result.excluded)}.` : ''
      })
      .filter(Boolean)
      .map((text) => ` ${text}`)
      .join('')
    const keptText = `${sameText}${keptOwnText(kept.map((row) => row.name))}${partlyKept}`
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
      toast.add({ title: 'También se aplicó en otras sucursales', description: `${done.map((row) => row.name).join(', ')}.${keptText}`, color: 'success' })
      return
    }
    toast.add({ title: `${here()} quedó guardado`, description: keptText.trim(), color: 'neutral', actions: details })
  }

  function openResults() {
    state.phase = 'result'
    state.open = true
  }

  function boundedLinkCheck(pending: Promise<boolean | null>): Promise<boolean | null> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.linkedCheckTimeoutMs ?? LINKED_CHECK_TIMEOUT_MS)
    })
    return Promise.race([pending.catch(() => null), timeout]).finally(() => clearTimeout(timer))
  }

  async function execute(request: CustomerLinkedSaveRequest): Promise<CustomerLinkedRunOutcome> {
    const save = request.save ?? (async () => true)
    const afterSave = !request.save
    const saveHere = async (): Promise<CustomerLinkedRunOutcome> => ((await save()) ? 'saved' : 'failed')
    let changes = sanitizeCustomerChanges(request.changes)
    if (changes.length === 0) return saveHere()
    // Known and not linked: saves at once, exactly as before (no wait, no preference read).
    const linkedNow = options.isLinked(request.customerId)
    if (linkedNow === false) return saveHere()
    const linked = linkedNow === true ? true : await boundedLinkCheck(linkedNow)
    if (linked === false) return saveHere()
    if (linked === null) {
      const outcome = await saveHere()
      if (outcome === 'saved') toast.add({ title: `Se guardó solo en ${here()}: no se pudo revisar las sucursales vinculadas.`, color: 'warning' })
      return outcome
    }

    const mode = await preference.read()
    if (mode === 'NEVER') return saveHere()
    const ask = mode === 'ASK'

    let preview: CustomerLinkedPreview
    try {
      preview = await customerLinksApi.preview(request.customerId, changes)
    } catch (error) {
      // move-user-customer T4: THIS customer moved (409): read only here; nothing is saved here.
      const moved = readCustomerMoved(error)
      if (moved) {
        toast.add({
          title: `Este cliente se movió a ${moved.branchName ?? 'otra sucursal'}`,
          description: 'Ya no se edita aquí ni se aplica en otras sucursales. Trabaja con su ficha de allá.',
          color: 'warning',
        })
        return afterSave ? 'saved' : 'failed'
      }
      toast.add({
        title: 'No se pudo revisar las otras sucursales',
        description: afterSave ? `Se guardó solo en ${here()}.` : `Se guarda solo en ${here()}.`,
        color: 'warning',
      })
      return saveHere()
    }
    if (!preview.groupId || preview.branches.length === 0) return saveHere()

    state.notice = null
    // §6.1: `phone` needs read:CustomerPhone here; the preview says so by hiding it.
    if (changes.includes('phone') && preview.source.redacted.includes('phone')) {
      state.notice = PHONE_NOTICE
      changes = changes.filter((key) => key !== 'phone')
      if (changes.length === 0) return saveHere()
    }

    customerId = request.customerId
    const after = request.after ?? {}
    const rows = buildCustomerApplyRows(preview, { changes, after, context: context(), afterSave })
    const changeRows = customerChangeRows(changes, preview.source, after, context(), { afterSave })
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
    state.applyVerb = request.applyVerb ?? (afterSave ? 'Aplicar en' : 'Guardar y aplicar en')

    let targets: CustomerApplyTarget[]
    if (ask) {
      const decision = await openAsk({ title: request.title ?? DEFAULT_TITLE, changeRows, rows, afterSave })
      decide = null
      if (decision === 'cancel') {
        state.open = false
        return afterSave ? 'saved' : 'cancelled'
      }
      void persistMode()
      if (decision === 'here') {
        state.open = false
        return saveHere()
      }
      targets = customerTargetsFor(rows, state.selected, state.excluded)
      state.phase = 'working'
    } else {
      targets = customerAutoTargets(rows, mode)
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

  /** Saves through the dialog when the customer is linked; resolves when everything is done. */
  function run(request: CustomerLinkedSaveRequest): Promise<CustomerLinkedRunOutcome> {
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
      decide?.('cancel')
      state.phase = 'result'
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
    const { token: _token, ...target } = askedTargets.get(tenantId) ?? { tenantId }
    state.busy[tenantId] = true
    try {
      await apply(state.changes, [target])
    } finally {
      state.busy[tenantId] = false
    }
  }

  /** «Revisar de nuevo» (CONFLICT): a new preview, the dialog for that branch only, then apply. */
  async function review(tenantId: string) {
    if (state.busy[tenantId]) return
    state.busy[tenantId] = true
    let preview: CustomerLinkedPreview
    try {
      preview = await customerLinksApi.preview(customerId, state.changes)
    } catch {
      state.busy[tenantId] = false
      toast.add({ title: 'No se pudo revisar la sucursal', description: 'Inténtalo de nuevo en un momento.', color: 'warning' })
      return
    }
    state.busy[tenantId] = false
    const rows = buildCustomerApplyRows(preview, { changes: state.changes, after: {}, context: context(), afterSave: true }).filter(
      (row) => row.tenantId === tenantId,
    )
    if (rows.length === 0) return
    allRows = allRows.map((row) => rows.find((next) => next.tenantId === row.tenantId) ?? row)
    const changeRows = customerChangeRows(state.changes, preview.source, {}, context(), { afterSave: true })
    const promise = (async () => {
      state.applyVerb = 'Aplicar en'
      const decision = await openAsk({ title: `Revisar ${rows[0]!.name}`, changeRows, rows, afterSave: true })
      decide = null
      if (decision !== 'apply') {
        rebuildResults()
        state.phase = 'result'
        state.open = true
        return
      }
      void persistMode()
      state.phase = 'working'
      await apply(state.changes, customerTargetsFor(rows, state.selected, state.excluded))
      state.phase = 'result'
    })()
    work = promise
    await Promise.resolve()
  }

  function close() {
    if (decide) decide('cancel')
    state.open = false
  }

  return { state, run, confirm, saveHereOnly, cancel, close, toggleKey, retry, review, openResults, currentBranchName: here }
}

export type CustomerLinkedApplyFlow = ReturnType<typeof useCustomerLinkedApply>

/** What a section needs: run one save through «¿Aplicar también en…?». */
export interface CustomerLinkedSaveRunner {
  run: (request: CustomerLinkedSaveRequest) => Promise<CustomerLinkedRunOutcome>
}

export const CUSTOMER_LINKED_APPLY_KEY: InjectionKey<CustomerLinkedSaveRunner> = Symbol('customer-linked-apply')

/** The view shares its flow with the sections inside it (pets, addresses). */
export function provideCustomerLinkedApply(flow: CustomerLinkedSaveRunner) {
  provide(CUSTOMER_LINKED_APPLY_KEY, flow)
}

/** The flow of the surrounding view, or null outside one (the sale path: nothing changes). */
export function useInjectedCustomerLinkedApply(): CustomerLinkedSaveRunner | null {
  return inject(CUSTOMER_LINKED_APPLY_KEY, null)
}
