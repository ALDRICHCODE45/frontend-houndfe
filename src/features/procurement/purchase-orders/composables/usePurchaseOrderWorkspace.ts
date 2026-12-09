import { computed, nextTick, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { confirmLeave } from '@/core/shared/composables/useLeaveGuard'
import { usePurchaseOrderCommands, type PurchaseOrderCommandContext } from './usePurchaseOrderCommands'
import { usePurchaseOrder, type PurchaseOrderReadContext } from './usePurchaseOrders'
import type { OrderInput, PurchaseOrder, PurchaseOrderSummary } from '../interfaces/purchase-order.types'
import { commandMessage } from '../utils/order-diagnostics'
import { cancellable, receivable } from '../utils/order-presentation'
export type OrderTransition = 'confirm' | 'cancel' | 'close'
// What a discard needs from an order: the list rows and the open order both fit.
export type DiscardTarget = Pick<PurchaseOrderSummary, 'id' | 'version' | 'supplierDisplaySnapshot'> & { note?: string | null; lineCount?: number; lines?: readonly unknown[] }
/** What «salir sin guardar» says for an order, both closing the editor and leaving the page. */
export const ORDER_LEAVE_COPY = { description: 'Tienes cambios sin guardar en el borrador de la orden.' }
export interface OrderWorkspaceContext extends PurchaseOrderCommandContext, PurchaseOrderReadContext { canReadProduct: boolean; canReadSupplier: boolean }
// `transitionFocus` names where focus goes back to when a confirmation dialog closes and no button was focused when it opened (menu items disappear).
export function usePurchaseOrderWorkspace(context: MaybeRefOrGetter<OrderWorkspaceContext>, refresh: () => Promise<unknown>, transitionFocus?: () => HTMLElement | null) {
  const commands = usePurchaseOrderCommands(() => {
    const c = toValue(context)
    return { ...c, canCreate: c.canRead && c.canCreate && c.canReadProduct && c.canReadSupplier,
      canUpdate: c.canRead && c.canUpdate && c.canReadProduct && c.canReadSupplier,
      canDelete: c.canRead && c.canDelete, canConfirm: c.canRead && c.canConfirm, canCancel: c.canRead && c.canCancel, canClose: c.canRead && c.canClose === true }
  })
  const id = shallowRef<string | null>(null)
  const detail = usePurchaseOrder(id, context)
  const selected = shallowRef<PurchaseOrder | null>(null)
  const open = shallowRef(false)
  const dirty = shallowRef(false)
  const formKey = shallowRef(0)
  const detailLoading = shallowRef(false)
  const detailError = shallowRef('')
  const deleteTarget = shallowRef<DiscardTarget | null>(null)
  const transition = shallowRef<OrderTransition | null>(null)
  // Handoff 69 §2: closing with shortfall says why; the reason travels with the command.
  const closeReason = shallowRef('')
  // §9.1: close the whole order, or only some lines with something pending.
  const closeScope = shallowRef<'order' | 'lines'>('order')
  const closeLineIds = shallowRef<string[]>([])
  // §9.7: each receipt and close bumps the order version, so cancel and close re-read it when their dialog opens.
  let fresh: Promise<void> | null = null
  // The intent of the last command owns how its error reads and what its success says.
  const lastKind = shallowRef<'save' | 'delete' | OrderTransition>('save')
  const notice = shallowRef('')
  const locked = computed(() => commands.isPending.value || commands.hasUncertainResult.value)
  const message = computed(() => commandMessage(commands.error.value, commands.hasUncertainResult.value, lastKind.value === 'save' || lastKind.value === 'delete' ? 'edit' : lastKind.value))
  const errorCode = computed(() => (commands.error.value as { response?: { data?: { error?: string } } } | null)?.response?.data?.error)
  const conflict = computed(() => errorCode.value === 'ORDER_VERSION_CONFLICT' && (lastKind.value === 'save' || lastKind.value === 'delete'))
  const deleteRejected = computed(() => commands.error.value !== null && !commands.hasUncertainResult.value)
  const transitionRejected = deleteRejected
  // A rejected transition means the order moved on: show its current state instead of retrying.
  // ORDER_HAS_RECEIPTS (handoff 69): the cancel found receipts, so the order is re-read to show its real state and the close option.
  const staleCodes = ['ORDER_NOT_READY', 'ELIGIBILITY_CHANGED', 'SUPPLIER_VERSION_CONFLICT', 'ORDER_VERSION_CONFLICT', 'VERSION_CONFLICT', 'ORDER_STATE_CONFLICT', 'SUPPLIER_ARCHIVED', 'ORDER_HAS_RECEIPTS', 'ORDER_NOT_RECEIVABLE']
  function transitionAllowed(kind: OrderTransition) {
    const c = toValue(context); const order = selected.value
    if (!order || !c.ready || !c.canRead) return false
    if (kind === 'confirm') return c.canConfirm && order.status === 'DRAFT' && order.canConfirm === true
    if (kind === 'close') return c.canClose === true && receivable(order.status)
    return c.canCancel && cancellable(order.status)
  }
  const canConfirm = computed(() => !dirty.value && !locked.value && transitionAllowed('confirm'))
  const canCancel = computed(() => !dirty.value && !locked.value && transitionAllowed('cancel'))
  const canClose = computed(() => !dirty.value && !locked.value && transitionAllowed('close'))
  // The re-read order no longer allows the open dialog's action (for example a receipt arrived meanwhile).
  const transitionStale = computed(() => transition.value !== null && transition.value !== 'confirm' && !detailLoading.value && !transitionAllowed(transition.value))
  const pendingOf = (value: string | null | undefined) => Boolean(value) && !/^0+(\.0+)?$/.test(value!)
  const closableLines = computed(() => {
    const order = selected.value
    if (!order) return []
    return order.lines.filter(line => pendingOf(line.pendingQuantity)).map(line => {
      const display = order.lineDisplaySnapshots.find(item => item.lineId === line.lineId)
      const name = [display?.productName || 'Sin producto', display?.variantName].filter(Boolean).join(' · ')
      return { lineId: line.lineId, label: `${name} · pendiente ${line.pendingQuantity}` }
    })
  })
  // A created draft becomes an update target: create-only users must not keep
  // an enabled form whose save would be silently refused.
  const canSave = computed(() => {
    const c = toValue(context)
    const references = c.canRead && c.canReadSupplier && c.canReadProduct
    return references && (selected.value ? c.canUpdate && selected.value.status === 'DRAFT' : c.canCreate)
  })
  let epoch = 0
  let request = 0
  let invoker: HTMLElement | null = null
  // The transition dialog opens over the editor, so it keeps its own invoker.
  let transitionInvoker: HTMLElement | null = null
  function captureInvoker() { invoker = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null }
  function restoreInvoker(event: Event) {
    event.preventDefault()
    const button = invoker; const origin = epoch
    invoker = null
    void nextTick(() => { if (origin === epoch && !open.value && !deleteTarget.value && !transition.value && button?.isConnected && !(button as HTMLButtonElement).disabled) button.focus({ preventScroll: true }) })
  }
  function restoreTransitionInvoker(event: Event) {
    event.preventDefault()
    const button = transitionInvoker; const origin = epoch
    transitionInvoker = null
    void nextTick(() => { if (origin === epoch && open.value && !transition.value && button?.isConnected && !(button as HTMLButtonElement).disabled) button.focus({ preventScroll: true }) })
  }
  function reset() {
    epoch++; request++; invoker = null; transitionInvoker = null; id.value = null; selected.value = null; open.value = false; dirty.value = false
    deleteTarget.value = null; transition.value = null; closeReason.value = ''; closeScope.value = 'order'; closeLineIds.value = []; fresh = null; lastKind.value = 'save'; detailLoading.value = false; detailError.value = ''; notice.value = ''
  }
  watch(() => { const c = toValue(context); return [c.userId, c.tenantId, c.ready, c.canRead, c.canCreate, c.canUpdate, c.canDelete, c.canConfirm, c.canCancel, c.canClose, c.canReadProduct, c.canReadSupplier] }, reset, { flush: 'sync' })
  onScopeDispose(reset)
  // Synchronous when nothing is unsaved, so a clean close takes effect at once.
  function canLeave(): boolean | Promise<boolean> {
    if (locked.value) return false
    return !dirty.value || confirmLeave(ORDER_LEAVE_COPY)
  }
  async function close() {
    const allowed = canLeave()
    if (allowed instanceof Promise ? !(await allowed) : !allowed) return false
    open.value = false; dirty.value = false; request++; detailLoading.value = false
    return true
  }
  const editorOpen = computed({ get: () => open.value, set: value => { if (!value) void close() } })
  const deleteOpen = computed({ get: () => deleteTarget.value !== null, set: value => { if (!value && !locked.value) deleteTarget.value = null } })
  const transitionOpen = computed({ get: () => transition.value !== null, set: value => { if (!value && !locked.value) transition.value = null } })
  function create() {
    const c = toValue(context)
    if (!c.ready || !c.canCreate || locked.value || detailLoading.value) return
    captureInvoker(); commands.clearFeedback(); selected.value = null; id.value = null; dirty.value = false; formKey.value++; open.value = true
  }
  // `from` is the element focus returns to on close; a row menu passes its row button because the menu item is gone by then.
  async function show(row: Pick<PurchaseOrderSummary, 'id'>, reload = false, from?: HTMLElement | null) {
    const c = toValue(context)
    if (!c.ready || !c.canRead || locked.value || detailLoading.value) return
    if (reload && dirty.value) {
      const replace = await useConfirm().confirm({ title: '¿Reemplazar tus cambios?', description: 'Se cargará la versión más reciente y se perderán tus cambios locales.', confirmLabel: 'Reemplazar', tone: 'danger' })
      if (!replace || locked.value || detailLoading.value) return
    }
    if (!open.value) { if (from) invoker = from; else captureInvoker() }
    const origin = epoch; const token = ++request
    id.value = row.id; detailLoading.value = true; detailError.value = ''
    await nextTick()
    try {
      const result = await detail.refresh()
      if (origin !== epoch || token !== request) return
      if (result?.isError || !detail.order.value) {
        detailError.value = commandMessage(result?.error ?? new Error('detail'))
        return
      }
      selected.value = detail.order.value; commands.clearFeedback(); dirty.value = false; formKey.value++; open.value = true
    } catch (error) {
      if (origin === epoch && token === request) detailError.value = commandMessage(error)
    } finally { if (origin === epoch && token === request) detailLoading.value = false }
  }
  // Replaces the selection with the current server state, keeping the command message.
  async function reread(origin: number) {
    const order = selected.value
    if (!order) return
    id.value = order.id; detailLoading.value = true
    const token = ++request
    try {
      const result = await detail.refresh()
      if (origin !== epoch || token !== request) return
      if (result?.isError || !detail.order.value) detailError.value = commandMessage(result?.error ?? new Error('detail'))
      else { selected.value = detail.order.value; dirty.value = false; formKey.value++; detailError.value = '' }
    } catch (error) {
      if (origin === epoch && token === request) detailError.value = commandMessage(error)
    } finally { if (origin === epoch && token === request) detailLoading.value = false }
  }
  async function finish(outcome: Awaited<ReturnType<typeof commands.create>>, origin: number) {
    const transitioning = lastKind.value === 'confirm' || lastKind.value === 'cancel' || lastKind.value === 'close'
    if (origin === epoch && transitioning && outcome.status === 'rejected' && staleCodes.includes(errorCode.value ?? '')) {
      transition.value = null
      await reread(origin)
      try { await refresh() } catch { /* the list stays stale until the next manual refresh */ }
      return
    }
    if (origin !== epoch || !['applied', 'deleted'].includes(outcome.status)) return
    if (outcome.status === 'applied') {
      selected.value = outcome.order; id.value = outcome.order.id; dirty.value = false; formKey.value++; transition.value = null
      notice.value = { save: 'Borrador guardado correctamente.', confirm: 'Orden confirmada correctamente.', cancel: 'Orden cancelada correctamente.', close: closedNotice(), delete: '' }[lastKind.value]
    } else if (outcome.status === 'deleted') {
      // Discarding the open draft from its header closes the editor with it; a list row has no editor to close.
      if (selected.value?.id === outcome.id) { open.value = false; selected.value = null; id.value = null; dirty.value = false; formKey.value++; request++; detailLoading.value = false } else invoker = null
      deleteTarget.value = null; notice.value = 'Borrador descartado correctamente.'
    }
    try { const result = await refresh() as { isError?: boolean } | undefined
      if (origin === epoch && result?.isError) notice.value += ' No se pudo actualizar la lista. Actualízala sin repetir la operación.'
    } catch { if (origin === epoch) notice.value += ' No se pudo actualizar la lista. Actualízala sin repetir la operación.' }
  }
  async function save(input: OrderInput) {
    const c = toValue(context)
    if (locked.value || detailLoading.value || !open.value || !(selected.value ? c.canUpdate : c.canCreate)) return
    const origin = epoch
    lastKind.value = 'save'
    const outcome = selected.value ? await commands.save(selected.value.id, { expectedVersion: selected.value.version, order: input }) : await commands.create(input)
    await finish(outcome, origin)
  }
  function requestDelete(row: DiscardTarget) {
    const c = toValue(context)
    if (!c.ready || !c.canRead || !c.canDelete || locked.value || detailLoading.value) return
    // With the editor open the row that opened it stays the focus target; a menu button would be gone.
    if (!open.value) captureInvoker()
    commands.clearFeedback(); deleteTarget.value = row
  }
  async function confirmDelete() {
    const c = toValue(context); const target = deleteTarget.value
    if (!target || !c.ready || !c.canRead || !c.canDelete || locked.value || deleteRejected.value) return
    const origin = epoch
    lastKind.value = 'delete'
    await finish(await commands.delete(target.id, { expectedVersion: target.version }), origin)
  }
  function requestTransition(kind: OrderTransition, from?: HTMLElement | null) {
    if (detailLoading.value || locked.value || dirty.value || !transitionAllowed(kind)) return
    transitionInvoker = from ?? (document.activeElement instanceof HTMLButtonElement ? document.activeElement : null) ?? transitionFocus?.() ?? null
    commands.clearFeedback(); closeReason.value = ''; closeScope.value = 'order'; closeLineIds.value = []; transition.value = kind
    if (kind !== 'confirm') {
      const origin = epoch
      fresh = reread(origin).finally(() => { if (origin === epoch) fresh = null })
    }
  }
  let closedLines = 0
  function closedNotice() {
    if (!closedLines) return 'Orden cerrada con faltante. Lo pendiente quedó cancelado.'
    return closedLines === 1 ? 'Se cerró con faltante 1 renglón. Lo pendiente de ese renglón quedó cancelado.'
      : `Se cerraron con faltante ${closedLines} renglones. Lo pendiente de esos renglones quedó cancelado.`
  }
  // Row menu Confirmar… / Cancelar…: open the order first so the dialog summarizes the freshly read version.
  async function showThenTransition(row: Pick<PurchaseOrderSummary, 'id'>, kind: OrderTransition, from?: HTMLElement | null) {
    await show(row, false, from)
    // Let the editor render so its focus target exists when the invoker is chosen.
    await nextTick()
    if (open.value && selected.value?.id === row.id) requestTransition(kind)
  }
  async function confirmTransition() {
    if (fresh) await fresh
    const kind = transition.value; const order = selected.value
    if (!kind || !order || locked.value || detailLoading.value || dirty.value || transitionRejected.value || !transitionAllowed(kind)) return
    const reason = closeReason.value.trim()
    if (kind === 'close' && !reason) return
    const lineIds = kind === 'close' && closeScope.value === 'lines' ? closeLineIds.value.filter(id => closableLines.value.some(line => line.lineId === id)) : []
    if (kind === 'close' && closeScope.value === 'lines' && !lineIds.length) return
    closedLines = lineIds.length
    const origin = epoch
    lastKind.value = kind
    await finish(kind === 'confirm'
      ? await commands.confirm(order.id, { expectedVersion: order.version, expectedSupplierVersion: order.supplierCurrentVersion, expectedReferenceToken: order.referenceToken })
      : kind === 'close' ? await commands.close(order.id, { expectedVersion: order.version, reason, ...(lineIds.length ? { lineIds } : {}) })
      : await commands.cancel(order.id, { expectedVersion: order.version }), origin)
  }
  async function retry() { const origin = epoch; await finish(await commands.retry(), origin) }
  function reload() { if (selected.value) return show(selected.value, true) }
  return { commands, selected, open, editorOpen, deleteOpen, dirty, formKey, detailLoading, detailError, deleteTarget, notice, locked, message, conflict, deleteRejected, canSave,
    transition, transitionOpen, transitionRejected, canConfirm, canCancel, canClose, closeReason, closeScope, closeLineIds, closableLines, transitionStale,
    create, show, showThenTransition, save, close, requestDelete, confirmDelete, requestTransition, confirmTransition, retry, reload, restoreInvoker, restoreTransitionInvoker }
}
