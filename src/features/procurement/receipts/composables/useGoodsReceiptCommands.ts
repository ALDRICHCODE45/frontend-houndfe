import { onScopeDispose, readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { goodsReceiptsApi, receivingSettingsApi } from '../api/goods-receipts.api'
import type { CreateReceiptInput, GoodsReceipt, ReceivingSettings, ReverseReceiptInput, UpdatePaymentInput } from '../interfaces/goods-receipt.types'

export interface GoodsReceiptCommandContext {
  userId: string
  tenantId: string
  ready: boolean
  canCreate: boolean
  canReverse: boolean
  canUpdatePayment: boolean
  canUpdateSettings: boolean
}
type Attempt = { key: string } & (
  | { kind: 'create'; input: CreateReceiptInput }
  | { kind: 'reverse'; id: string; input: ReverseReceiptInput }
  | { kind: 'payment'; id: string; input: UpdatePaymentInput }
  | { kind: 'settings'; input: ReceivingSettings }
)
export type ReceiptCommandKind = Attempt['kind']
export type ReceiptOutcome =
  | { status: 'applied'; kind: 'create' | 'reverse' | 'payment'; receipt: GoodsReceipt }
  | { status: 'applied'; kind: 'settings'; settings: ReceivingSettings }
  | { status: 'blocked' | 'discarded' | 'uncertain' | 'rejected' }

// What each write changes on the server, by query-key prefix. A receipt adds or removes stock and lots (kardex),
// moves the order's received quantities and state, and updates costs; payment only touches the receipt.
const RECEIPT_KEYS = ['procurement-goods-receipts', 'procurement-goods-receipt']
const STOCK_WRITE_KEYS = ['procurement-purchase-orders', 'procurement-purchase-order', ...RECEIPT_KEYS, 'inventory-stock', 'inventory-movements']
const INVALIDATES: Record<ReceiptCommandKind, string[]> = {
  create: STOCK_WRITE_KEYS, reverse: STOCK_WRITE_KEYS, payment: RECEIPT_KEYS, settings: ['procurement-receiving-settings'],
}

function freezeReceipt(input: CreateReceiptInput): CreateReceiptInput {
  return Object.freeze({
    ...input,
    payment: Object.freeze({ ...input.payment }),
    lines: Object.freeze(input.lines.map(line => Object.freeze({
      ...line,
      unitCost: Object.freeze({ ...line.unitCost }),
      ...(line.lots ? { lots: Object.freeze(line.lots.map(lot => Object.freeze({ ...lot }))) as CreateReceiptInput['lines'][number]['lots'] } : {}),
    }))) as CreateReceiptInput['lines'],
  })
}

// Cloned from usePurchaseOrderCommands: one immutable attempt per intent (its Idempotency-Key included), late
// results fenced by session and branch, uncertain outcomes replayed only explicitly with the same key and body.
export function useGoodsReceiptCommands(context: MaybeRefOrGetter<GoodsReceiptCommandContext>) {
  const client = useQueryClient()
  const isPending = shallowRef(false)
  const hasUncertainResult = shallowRef(false)
  const error = shallowRef<unknown>(null)
  const lastKind = shallowRef<ReceiptCommandKind | null>(null)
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
    return [scope.userId, scope.tenantId, scope.ready, scope.canCreate, scope.canReverse, scope.canUpdatePayment, scope.canUpdateSettings]
  }, retire, { flush: 'sync' })
  onScopeDispose(() => { disposed = true; retire() })

  function allowed(kind: ReceiptCommandKind) {
    const scope = toValue(context)
    return !disposed && scope.ready && Boolean(scope.userId && scope.tenantId)
      && { create: scope.canCreate, reverse: scope.canReverse, payment: scope.canUpdatePayment, settings: scope.canUpdateSettings }[kind]
  }
  function send(current: Attempt, signal: AbortSignal): Promise<GoodsReceipt | ReceivingSettings> {
    switch (current.kind) {
      case 'create': return goodsReceiptsApi.create(current.input, current.key, signal)
      case 'reverse': return goodsReceiptsApi.reverse(current.id, current.input, current.key, signal)
      case 'payment': return goodsReceiptsApi.updatePayment(current.id, current.input, current.key, signal)
      case 'settings': return receivingSettingsApi.update(current.input, current.key, signal)
    }
  }

  async function run(current: Attempt): Promise<ReceiptOutcome> {
    if (!allowed(current.kind) || request !== null) return { status: 'blocked' }
    const origin = epoch
    const token = Symbol('goods-receipt-command')
    const owns = () => !disposed && origin === epoch && request === token && allowed(current.kind)
    request = token
    attempt = current
    lastKind.value = current.kind
    const dispatch = new AbortController()
    controller = dispatch
    isPending.value = true
    error.value = null
    let outcome: ReceiptOutcome = { status: 'discarded' }
    try {
      const result = await send(current, dispatch.signal)
      if (!owns()) return { status: 'discarded' }
      attempt = null
      hasUncertainResult.value = false
      outcome = current.kind === 'settings'
        ? { status: 'applied', kind: 'settings', settings: result as ReceivingSettings }
        : { status: 'applied', kind: current.kind, receipt: result as GoodsReceipt }
      // Every screen that shows what this write changed reads it again; failures there never undo the write.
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

  const idle = (kind: ReceiptCommandKind) => !attempt && !request && allowed(kind)
  function create(input: CreateReceiptInput): Promise<ReceiptOutcome> {
    if (!idle('create')) return Promise.resolve({ status: 'blocked' })
    return run({ kind: 'create', key: crypto.randomUUID(), input: freezeReceipt(input) })
  }
  function reverse(id: string, input: ReverseReceiptInput): Promise<ReceiptOutcome> {
    if (!idle('reverse')) return Promise.resolve({ status: 'blocked' })
    return run({ kind: 'reverse', id, key: crypto.randomUUID(), input: Object.freeze({ expectedVersion: input.expectedVersion, reason: input.reason }) })
  }
  function updatePayment(id: string, input: UpdatePaymentInput): Promise<ReceiptOutcome> {
    if (!idle('payment')) return Promise.resolve({ status: 'blocked' })
    return run({ kind: 'payment', id, key: crypto.randomUUID(), input: Object.freeze({ ...input }) })
  }
  function updateSettings(input: ReceivingSettings): Promise<ReceiptOutcome> {
    if (!idle('settings')) return Promise.resolve({ status: 'blocked' })
    return run({ kind: 'settings', key: crypto.randomUUID(), input: Object.freeze({ ...input }) })
  }
  function retry(): Promise<ReceiptOutcome> {
    return attempt && hasUncertainResult.value ? run(attempt) : Promise.resolve({ status: 'blocked' })
  }
  function clearFeedback() {
    if (!isPending.value && !hasUncertainResult.value) error.value = null
  }
  return { create, reverse, updatePayment, updateSettings, retry, clearFeedback, isPending: readonly(isPending),
    hasUncertainResult: readonly(hasUncertainResult), error: readonly(error), lastKind: readonly(lastKind) }
}
