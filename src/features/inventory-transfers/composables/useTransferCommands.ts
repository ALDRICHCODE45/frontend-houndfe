import { onScopeDispose, readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { transferSettingsApi, transfersApi } from '../api/transfers.api'
import type {
  BranchTransfer, CancelInput, DraftInput, ReceiveInput, ResolveShortageInput, TransferSettings, UpdateDraftInput, VersionInput,
} from '../interfaces/transfer.types'

export interface TransferCommandContext {
  userId: string
  tenantId: string
  ready: boolean
  canCreate: boolean
  canSend: boolean
  canCancel: boolean
  canReceive: boolean
  canResolve: boolean
  canUpdateSettings: boolean
}
type Attempt = { key: string } & (
  | { kind: 'create'; input: DraftInput }
  | { kind: 'update'; id: string; input: UpdateDraftInput }
  | { kind: 'remove'; id: string; input: VersionInput }
  | { kind: 'send'; id: string; input: VersionInput }
  | { kind: 'cancel'; id: string; input: CancelInput }
  | { kind: 'receive'; id: string; input: ReceiveInput }
  | { kind: 'resolve'; id: string; input: ResolveShortageInput }
  | { kind: 'settings'; input: TransferSettings }
)
export type TransferCommandKind = Attempt['kind']
export type TransferOutcome =
  | { status: 'applied'; kind: Exclude<TransferCommandKind, 'settings' | 'remove'>; transfer: BranchTransfer }
  | { status: 'applied'; kind: 'remove'; transfer: null }
  | { status: 'applied'; kind: 'settings'; settings: TransferSettings }
  | { status: 'blocked' | 'discarded' | 'uncertain' | 'rejected' }

// What each write changes on the server, by query-key prefix (handoff 71 §2–§10). A draft never moves stock (creating
// one advances the folio of the settings); send, cancel, receive and resolve move stock and write the kardex.
const TRANSFER_KEYS = ['inventory-transfers', 'inventory-transfer']
// Audit B6: never the receive preview (a received transfer answers 409); a conflict reloads it on purpose.
const STOCK_WRITE_KEYS = [...TRANSFER_KEYS, 'inventory-stock', 'inventory-movements']
const INVALIDATES: Record<TransferCommandKind, string[]> = {
  // A deleted draft's detail is dropped (REMOVES), not read again: it would answer 404.
  create: [...TRANSFER_KEYS, 'inventory-transfer-settings'], update: TRANSFER_KEYS, remove: ['inventory-transfers'],
  // Receiving can create a copy of a product here (§10.2): the product searches read again so it shows up.
  send: STOCK_WRITE_KEYS, cancel: STOCK_WRITE_KEYS, resolve: STOCK_WRITE_KEYS,
  receive: [...STOCK_WRITE_KEYS, 'transfer-products', 'procurement-purchase-order-products', 'procurement-purchase-order-variants', 'products'],
  // `stale` depends on staleDays, so the list reads again too.
  settings: ['inventory-transfer-settings', 'inventory-transfers'],
}

function freezeDraft<T extends DraftInput>(input: T): T {
  return Object.freeze({
    ...input,
    lines: Object.freeze(input.lines.map(line => Object.freeze({
      ...line, ...(line.lots ? { lots: Object.freeze(line.lots.map(lot => Object.freeze({ ...lot }))) } : {}),
    }))),
  }) as T
}
function freezeReceive(input: ReceiveInput): ReceiveInput {
  return Object.freeze({
    expectedVersion: input.expectedVersion,
    lines: Object.freeze(input.lines.map(line => Object.freeze({ ...line, ...(line.destination ? { destination: Object.freeze({ ...line.destination }) } : {}) }))),
  }) as ReceiveInput
}

// Cloned from useGoodsReceiptCommands: one immutable attempt per intent (its Idempotency-Key included), late results
// fenced by session and branch, uncertain outcomes replayed only explicitly with the same key and body (§3: a
// retried send never takes the stock out twice).
export function useTransferCommands(context: MaybeRefOrGetter<TransferCommandContext>) {
  const client = useQueryClient()
  const isPending = shallowRef(false)
  const hasUncertainResult = shallowRef(false)
  const error = shallowRef<unknown>(null)
  const lastKind = shallowRef<TransferCommandKind | null>(null)
  let attempt: Attempt | null = null
  let epoch = 0
  let disposed = false
  let request: symbol | null = null
  let controller: AbortController | null = null

  function retire() {
    epoch++
    controller?.abort()
    controller = null
    attempt = null
    request = null
    isPending.value = false
    hasUncertainResult.value = false
    error.value = null
  }
  watch(() => {
    const scope = toValue(context)
    return [scope.userId, scope.tenantId, scope.ready, scope.canCreate, scope.canSend, scope.canCancel, scope.canReceive, scope.canResolve, scope.canUpdateSettings]
  }, retire, { flush: 'sync' })
  onScopeDispose(() => { disposed = true; retire() })

  function allowed(kind: TransferCommandKind) {
    const scope = toValue(context)
    const grants: Record<TransferCommandKind, boolean> = {
      create: scope.canCreate, update: scope.canCreate, remove: scope.canCreate, send: scope.canSend, cancel: scope.canCancel,
      receive: scope.canReceive, resolve: scope.canResolve, settings: scope.canUpdateSettings,
    }
    return !disposed && scope.ready && Boolean(scope.userId && scope.tenantId) && grants[kind]
  }
  function send(current: Attempt, signal: AbortSignal): Promise<BranchTransfer | TransferSettings | void> {
    switch (current.kind) {
      case 'create': return transfersApi.create(current.input, current.key, signal)
      case 'update': return transfersApi.updateDraft(current.id, current.input, current.key, signal)
      case 'remove': return transfersApi.remove(current.id, current.input, current.key, signal)
      case 'send': return transfersApi.send(current.id, current.input, current.key, signal)
      case 'cancel': return transfersApi.cancel(current.id, current.input, current.key, signal)
      case 'receive': return transfersApi.receive(current.id, current.input, current.key, signal)
      case 'resolve': return transfersApi.resolveShortage(current.id, current.input, current.key, signal)
      case 'settings': return transferSettingsApi.update(current.input, current.key, signal)
    }
  }
  function applied(current: Attempt, result: BranchTransfer | TransferSettings | void): TransferOutcome {
    if (current.kind === 'settings') return { status: 'applied', kind: 'settings', settings: result as TransferSettings }
    if (current.kind === 'remove') return { status: 'applied', kind: 'remove', transfer: null }
    return { status: 'applied', kind: current.kind, transfer: result as BranchTransfer }
  }

  async function run(current: Attempt): Promise<TransferOutcome> {
    if (!allowed(current.kind) || request !== null) return { status: 'blocked' }
    const origin = epoch
    const token = Symbol('branch-transfer-command')
    const owns = () => !disposed && origin === epoch && request === token && allowed(current.kind)
    request = token
    attempt = current
    lastKind.value = current.kind
    const dispatch = new AbortController()
    controller = dispatch
    isPending.value = true
    error.value = null
    let outcome: TransferOutcome = { status: 'discarded' }
    try {
      const result = await send(current, dispatch.signal)
      if (!owns()) return { status: 'discarded' }
      attempt = null
      hasUncertainResult.value = false
      outcome = applied(current, result)
      // Every screen that shows what this write changed reads it again; failures there never undo the write.
      if (current.kind === 'remove') {
        const scope = toValue(context)
        client.removeQueries({ queryKey: ['inventory-transfer', scope.userId, scope.tenantId] })
      }
      await Promise.allSettled(INVALIDATES[current.kind].map(key => client.invalidateQueries({ queryKey: [key] })))
    } catch (caught) {
      if (!owns()) return { status: 'discarded' }
      error.value = caught
      const response = (caught as { response?: { status?: number; data?: { error?: string } } } | null)?.response
      const status = response?.status
      const uncertain = status === undefined || status >= 500 || response?.data?.error === 'IDEMPOTENCY_KEY_IN_FLIGHT'
      hasUncertainResult.value = uncertain
      if (!uncertain) attempt = null
      outcome = { status: uncertain ? 'uncertain' : 'rejected' }
    } finally {
      if (controller === dispatch) controller = null
      if (request === token) {
        request = null
        isPending.value = false
      }
    }
    return disposed || origin !== epoch ? { status: 'discarded' } : outcome
  }

  const idle = (kind: TransferCommandKind) => !attempt && !request && allowed(kind)
  const key = () => crypto.randomUUID()
  function start(next: Attempt): Promise<TransferOutcome> {
    return idle(next.kind) ? run(next) : Promise.resolve({ status: 'blocked' })
  }
  const create = (input: DraftInput) => start({ kind: 'create', key: key(), input: freezeDraft(input) })
  const update = (id: string, input: UpdateDraftInput) => start({ kind: 'update', id, key: key(), input: freezeDraft(input) })
  const remove = (id: string, input: VersionInput) => start({ kind: 'remove', id, key: key(), input: Object.freeze({ expectedVersion: input.expectedVersion }) })
  const sendTransfer = (id: string, input: VersionInput) => start({ kind: 'send', id, key: key(), input: Object.freeze({ expectedVersion: input.expectedVersion }) })
  const cancel = (id: string, input: CancelInput) => start({ kind: 'cancel', id, key: key(), input: Object.freeze({ ...input }) })
  const receive = (id: string, input: ReceiveInput) => start({ kind: 'receive', id, key: key(), input: freezeReceive(input) })
  const resolve = (id: string, input: ResolveShortageInput) => start({ kind: 'resolve', id, key: key(), input: Object.freeze({ ...input }) })
  const updateSettings = (input: TransferSettings) => start({ kind: 'settings', key: key(), input: Object.freeze({ ...input }) })
  function retry(): Promise<TransferOutcome> {
    return attempt && hasUncertainResult.value ? run(attempt) : Promise.resolve({ status: 'blocked' })
  }
  /** Gives up an uncertain attempt (the person reloaded and saw the result): the next intent gets a new key. */
  function discardUncertain() {
    if (request) return
    attempt = null
    hasUncertainResult.value = false
    error.value = null
  }
  function clearFeedback() {
    if (!isPending.value && !hasUncertainResult.value) error.value = null
  }
  return { create, update, remove, send: sendTransfer, cancel, receive, resolve, updateSettings, retry, discardUncertain, clearFeedback,
    isPending: readonly(isPending), hasUncertainResult: readonly(hasUncertainResult), error: readonly(error), lastKind: readonly(lastKind) }
}
