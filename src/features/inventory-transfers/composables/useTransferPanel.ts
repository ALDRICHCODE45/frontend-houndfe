import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { BranchTransfer, DraftInput, ReceiveInput, ShortageAction } from '../interfaces/transfer.types'
import { errorCodeOf, insufficientStockDetail, RELOAD_CODES, scaleMismatchDetail, transferCommandMessage, type TransferOperation } from '../utils/transfer-errors'
import { useTransferCommands, type TransferCommandKind, type TransferOutcome } from './useTransferCommands'
import { useBranches, useReceivePreview, useTransfer } from './useTransfers'

export interface TransferPanelContext {
  userId: string
  tenantId: string
  ready: boolean
  canRead: boolean
  canCreate: boolean
  canSend: boolean
  canCancel: boolean
  canReceive: boolean
  canResolve: boolean
  canReadProduct: boolean
}
export type PanelMode = 'loading' | 'error' | 'new' | 'draft' | 'receive' | 'received' | 'view'
export type PanelDialog = 'send' | 'cancel' | 'delete' | null
export interface PendingDraft {
  input: DraftInput; dirty: boolean; pieces: number; destinationName: string; /** Lines above availableAtSource (read gap §11). */ short: number
  /** Handoff 73 §12.15: with a bulk line, what leaves in words («3 piezas y 0.500 kg de Croqueta»); absent otherwise. */
  amountText?: string
}

// One transfer in the slideover (design 01): the draft for the source, the receive checklist for the destination,
// the result (and the shortage resolution) afterwards. Every write goes through useTransferCommands.
export function useTransferPanel(transferId: MaybeRefOrGetter<string | null>, context: MaybeRefOrGetter<TransferPanelContext>, hooks: { created: (id: string) => void; deleted: () => void; branchChanged?: () => void }) {
  const id = shallowRef<string | null>(toValue(transferId))
  const scope = computed(() => toValue(context))
  const detail = useTransfer(id, scope)
  // A command answers the whole transfer: it shows at once, and the refetch replaces it when it is as new.
  const latest = shallowRef<BranchTransfer | null>(null)
  const transfer = computed(() => {
    const read = detail.transfer.value
    if (latest.value && (!read || read.id !== latest.value.id || read.version < latest.value.version)) return latest.value
    return read
  })
  const commands = useTransferCommands(() => ({ ...scope.value, canUpdateSettings: false }))
  const received = shallowRef<BranchTransfer | null>(null)
  /** Lines received as a new copy (audit A3: «Se creó …» on the success screen). */
  const receivedCopies = shallowRef<string[]>([])
  const receivable = computed(() => transfer.value?.direction === 'INCOMING' && transfer.value.status === 'SENT' && scope.value.canReceive)
  const preview = useReceivePreview(id, () => ({ ...scope.value, canRead: scope.value.canReceive }), () => receivable.value)
  const isDraft = computed(() => id.value === null || (transfer.value?.direction === 'OUTGOING' && transfer.value.status === 'DRAFT'))
  const branches = useBranches(() => ({ ...scope.value, canRead: scope.value.canRead && isDraft.value && scope.value.canCreate }))

  const mode = computed<PanelMode>(() => {
    if (received.value) return 'received'
    if (id.value === null) return 'new'
    if (!transfer.value) return detail.error.value ? 'error' : 'loading'
    if (isDraft.value && scope.value.canCreate) return 'draft'
    if (receivable.value) return 'receive'
    return 'view'
  })

  const dialog = shallowRef<PanelDialog>(null)
  const reason = shallowRef('')
  const notice = shallowRef('')
  const pending = shallowRef<PendingDraft | null>(null)
  const formKey = shallowRef(0)
  const operationOf: Record<TransferCommandKind, TransferOperation> = { create: 'create', update: 'update', remove: 'remove', send: 'send', cancel: 'cancel', receive: 'receive', resolve: 'resolve', settings: 'settings' }
  const message = computed(() => transferCommandMessage(commands.error.value, commands.hasUncertainResult.value, operationOf[commands.lastKind.value ?? 'send']))
  const readMessage = computed(() => detail.error.value ? transferCommandMessage(detail.error.value, false, 'read') : '')
  const previewMessage = computed(() => preview.error.value ? transferCommandMessage(preview.error.value, false, 'preview') : '')
  // A preview refused because the transfer moved on (received or cancelled): read its current state.
  watch(() => errorCodeOf(preview.error.value), code => { if (code === 'TRANSFER_STATE_CONFLICT') void detail.refresh() })
  const locked = computed(() => commands.isPending.value || commands.hasUncertainResult.value)
  const shortages = computed(() => commands.lastKind.value === 'send' ? insufficientStockDetail(commands.error.value, transfer.value?.lines ?? []) : [])
  // §9 / handoff 73 §10.2: the lines TRANSFER_SCALE_MISMATCH named, for the draft (send) or the receive checklist.
  const sendMismatches = computed(() => commands.lastKind.value === 'send' ? scaleMismatchDetail(commands.error.value) : [])
  const receiveMismatches = computed(() => commands.lastKind.value === 'receive' ? scaleMismatchDetail(commands.error.value) : [])

  function adopt(next: BranchTransfer) {
    latest.value = next
    if (id.value !== next.id) { id.value = next.id; hooks.created(next.id) }
  }
  function startFeedback() { notice.value = ''; commands.clearFeedback() }
  // Verify M1: the copy of these codes says the current state was loaded; make it true.
  function settle(outcome: TransferOutcome) {
    if (outcome.status !== 'rejected' || !RELOAD_CODES.has(errorCodeOf(commands.error.value) ?? '')) return
    latest.value = null
    void detail.refresh()
    void preview.refresh()
  }
  // Verify M2: another session or branch never sees this transfer, its answers or its dialogs.
  watch(() => [scope.value.userId, scope.value.tenantId], () => {
    latest.value = null
    received.value = null
    dialog.value = null
    pending.value = null
    notice.value = ''
    hooks.branchChanged?.()
  })

  /** Saves the draft (create or replace) and answers the saved transfer, or null when it did not save. */
  async function save(input: DraftInput): Promise<BranchTransfer | null> {
    const current = transfer.value
    const outcome = id.value === null || !current ? await commands.create(input) : await commands.update(current.id, { ...input, expectedVersion: current.version })
    settle(outcome)
    if (outcome.status !== 'applied' || outcome.kind === 'remove' || outcome.kind === 'settings') return null
    adopt(outcome.transfer)
    return outcome.transfer
  }
  async function saveDraft(input: DraftInput) {
    startFeedback()
    const saved = await save(input)
    if (saved) { notice.value = `Borrador ${saved.folio} guardado. Aún no sale stock.`; formKey.value++ }
  }
  function requestSend(draft: PendingDraft) {
    startFeedback()
    pending.value = draft
    dialog.value = 'send'
  }
  async function confirmSend() {
    const draft = pending.value
    if (!draft) return
    let current = transfer.value
    if (id.value === null || !current || draft.dirty) {
      current = await save(draft.input)
      if (!current) { dialog.value = null; return }
      formKey.value++
    }
    const outcome = await commands.send(current.id, { expectedVersion: current.version })
    dialog.value = null
    settle(outcome)
    if (outcome.status === 'applied' && outcome.kind === 'send') sent(outcome.transfer)
  }
  function sent(next: BranchTransfer) {
    adopt(next)
    pending.value = null
    notice.value = `Traspaso ${next.folio} enviado. El stock ya salió de ${next.source.name}.`
  }
  function open(next: Exclude<PanelDialog, null>) { startFeedback(); reason.value = ''; dialog.value = next }
  function dismiss() { if (!locked.value) { dialog.value = null; commands.clearFeedback() } }
  async function confirmCancel() {
    const current = transfer.value
    if (!current) return
    const outcome = await commands.cancel(current.id, { expectedVersion: current.version, reason: reason.value })
    settle(outcome)
    if (outcome.status === 'applied' && outcome.kind === 'cancel') {
      dialog.value = null
      adopt(outcome.transfer)
      notice.value = current.status === 'SENT' ? `Envío cancelado. El stock regresó a ${current.source.name}.` : 'Borrador cancelado. No se movió stock.'
    }
  }
  async function confirmDelete() {
    const current = transfer.value
    if (!current) return
    const outcome = await commands.remove(current.id, { expectedVersion: current.version })
    dialog.value = null
    settle(outcome)
    if (outcome.status === 'applied') hooks.deleted()
  }
  async function receive(input: ReceiveInput, copies: string[] = []) {
    const current = transfer.value
    if (!current) return
    startFeedback()
    receivedCopies.value = copies
    const outcome = await commands.receive(current.id, input)
    settle(outcome)
    if (outcome.status === 'applied' && outcome.kind === 'receive') { adopt(outcome.transfer); received.value = outcome.transfer }
  }
  async function resolve(lineId: string, action: ShortageAction, text: string) {
    const current = transfer.value
    if (!current) return
    startFeedback()
    const outcome = await commands.resolve(current.id, { expectedVersion: current.version, lineId, action, reason: text })
    settle(outcome)
    if (outcome.status === 'applied' && outcome.kind === 'resolve') {
      adopt(outcome.transfer)
      notice.value = outcome.transfer.status === 'RECEIVED' ? `Faltante resuelto. El traspaso ${outcome.transfer.folio} quedó cerrado.` : 'Faltante resuelto.'
    }
  }
  async function retry() {
    const kind = commands.lastKind.value
    const outcome = await commands.retry()
    settle(outcome)
    if (outcome.status !== 'applied' || outcome.kind === 'settings') return
    if (outcome.kind === 'remove') { hooks.deleted(); return }
    dialog.value = null
    if (kind === 'send') sent(outcome.transfer)
    else adopt(outcome.transfer)
    if (kind === 'receive') received.value = outcome.transfer
    if (kind === 'create' || kind === 'update') { formKey.value++; notice.value = `Borrador ${outcome.transfer.folio} guardado. Aún no sale stock.` }
    // §4.2: a replay with the same key answers the stored response; the command's invalidation reads the live GET.
  }
  function showTransfer() { received.value = null }
  /** Audit A4: a line edit after an out-of-stock send makes its banner and footer stale. */
  function dropStaleShortages() {
    if (commands.lastKind.value === 'send' && commands.error.value && !commands.isPending.value && !commands.hasUncertainResult.value) commands.clearFeedback()
  }

  return { id, transfer, detail, preview, branches, commands, mode, dialog, reason, notice, pending, formKey, message, readMessage, previewMessage, locked, shortages, sendMismatches, receiveMismatches, receivedCopies, dropStaleShortages,
    saveDraft, requestSend, confirmSend, open, dismiss, confirmCancel, confirmDelete, receive, resolve, retry, showTransfer }
}
