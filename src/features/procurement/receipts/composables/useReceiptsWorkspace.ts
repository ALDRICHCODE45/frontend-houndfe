import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { PaymentStatus, ReceivingSettings } from '../interfaces/goods-receipt.types'
import { errorCodeOf, receiptCommandMessage, stockConsumedDetail, type ReceiptOperation } from '../utils/receipt-errors'
import { useGoodsReceiptCommands } from './useGoodsReceiptCommands'
import { useGoodsReceipt, useReceivingSettings } from './useGoodsReceipts'

export interface ReceiptsWorkspaceContext {
  userId: string
  tenantId: string
  ready: boolean
  canRead: boolean
  canReverse: boolean
  canUpdatePayment: boolean
  canReadSettings: boolean
  canUpdateSettings: boolean
}
// Codes after which the open receipt or settings no longer match the server: they are read again.
const STALE = ['VERSION_CONFLICT', 'RECEIPT_ALREADY_REVERSED', 'NOT_FOUND']

/** The receipts screen: the open receipt (by id), its reversal and payment dialogs, and the branch settings. */
export function useReceiptsWorkspace(context: MaybeRefOrGetter<ReceiptsWorkspaceContext>, selectedId: MaybeRefOrGetter<string | null>) {
  const commands = useGoodsReceiptCommands(() => {
    const c = toValue(context)
    return { userId: c.userId, tenantId: c.tenantId, ready: c.ready, canCreate: false, canReverse: c.canRead && c.canReverse,
      canUpdatePayment: c.canRead && c.canUpdatePayment, canUpdateSettings: c.canReadSettings && c.canUpdateSettings }
  })
  const detail = useGoodsReceipt(selectedId, context)
  const settingsQuery = useReceivingSettings(() => ({ ...toValue(context), canRead: toValue(context).canReadSettings }))
  const notice = shallowRef('')
  const dialog = shallowRef<'reverse' | 'payment' | 'settings' | null>(null)
  const reason = shallowRef('')
  const paymentStatus = shallowRef<PaymentStatus | ''>('')
  const dueDate = shallowRef('')
  const settingsDirty = shallowRef(false)
  const locked = computed(() => commands.isPending.value || commands.hasUncertainResult.value)
  const operation = computed<ReceiptOperation>(() => commands.lastKind.value ?? 'reverse')
  const message = computed(() => receiptCommandMessage(commands.error.value, commands.hasUncertainResult.value, operation.value))
  const consumed = computed(() => errorCodeOf(commands.error.value) === 'RECEIPT_STOCK_CONSUMED' ? stockConsumedDetail(commands.error.value, detail.receipt.value?.lines ?? []) : [])
  const rejected = computed(() => commands.error.value !== null && !commands.hasUncertainResult.value)
  // A session or branch change retires the commands; the dialogs and notices of the old branch go with them.
  watch(() => { const c = toValue(context); return [c.userId, c.tenantId, c.ready] }, () => {
    dialog.value = null; notice.value = ''; reason.value = ''; settingsDirty.value = false
  }, { flush: 'sync' })
  watch(() => toValue(selectedId), () => { notice.value = ''; if (!locked.value) { dialog.value = null; commands.clearFeedback() } })

  const receipt = detail.receipt
  const canReverse = computed(() => toValue(context).canReverse && receipt.value?.status === 'ACTIVE')
  // A reversed receipt keeps its payment as it was; changing it there would only confuse the debt.
  const canChangePayment = computed(() => toValue(context).canUpdatePayment && receipt.value?.status === 'ACTIVE')

  function open(kind: 'reverse' | 'payment' | 'settings') {
    if (locked.value) return
    commands.clearFeedback()
    notice.value = ''
    if (kind === 'reverse') reason.value = ''
    if (kind === 'payment') { paymentStatus.value = receipt.value?.payment.status ?? ''; dueDate.value = receipt.value?.payment.dueDate ?? '' }
    if (kind === 'settings') settingsDirty.value = false
    dialog.value = kind
  }
  function dismiss() { if (!locked.value) { dialog.value = null; commands.clearFeedback() } }

  async function settle(outcome: Awaited<ReturnType<typeof commands.reverse>>, success: string) {
    if (outcome.status === 'applied') {
      dialog.value = null
      settingsDirty.value = false
      notice.value = success
      return
    }
    if (outcome.status === 'rejected' && STALE.includes(errorCodeOf(commands.error.value) ?? '')) {
      await Promise.allSettled([detail.refresh(), settingsQuery.refresh()])
    }
  }
  const REVERSED = 'Recepción revertida: se restó del inventario todo lo recibido, incluidos sus lotes. El costo de los productos no se revirtió; si quieres corregirlo, revisa el costo anterior de cada renglón.'
  async function confirmReverse() {
    const current = receipt.value
    const text = reason.value.trim()
    if (!current || !text || !canReverse.value || locked.value) return
    await settle(await commands.reverse(current.id, { expectedVersion: current.version, reason: text }), REVERSED)
  }
  async function confirmPayment() {
    const current = receipt.value
    if (!current || !paymentStatus.value || !canChangePayment.value || locked.value) return
    await settle(await commands.updatePayment(current.id, { expectedVersion: current.version, status: paymentStatus.value, ...(paymentStatus.value === 'OWED' ? { dueDate: dueDate.value || null } : {}) }), 'Estado de pago actualizado.')
  }
  async function saveSettings(input: ReceivingSettings) {
    if (locked.value) return
    await settle(await commands.updateSettings(input), 'Configuración de recepciones guardada.')
  }
  async function retry() {
    const kind = commands.lastKind.value
    await settle(await commands.retry(), kind === 'settings' ? 'Configuración de recepciones guardada.' : kind === 'payment' ? 'Estado de pago actualizado.' : REVERSED)
  }
  return { commands, detail, receipt, settings: settingsQuery.settings, settingsQuery, notice, dialog, reason, paymentStatus, dueDate, settingsDirty,
    locked, message, consumed, rejected, canReverse, canChangePayment, open, dismiss, confirmReverse, confirmPayment, saveSettings, retry }
}
