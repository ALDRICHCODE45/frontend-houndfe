import { computed, onScopeDispose, readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { parseContentDispositionFileName, saveBlobAsFile } from '@/core/shared/utils/downloadFile'
import { purchaseOrdersApi } from '../api/purchase-orders.api'
import type { PurchaseOrder } from '../interfaces/purchase-order.types'
import { hasDocuments } from '../utils/order-presentation'

export interface PurchaseOrderDocumentContext {
  userId: string
  tenantId: string
  ready: boolean
  canRead: boolean
  // Sending uses the same permission as «Confirmar orden» (create:ProcurementOrderConfirmation).
  canConfirm: boolean
}
const errorCodeOf = (caught: unknown) => (caught as { response?: { data?: { error?: string } } } | null)?.response?.data?.error
const statusOf = (caught: unknown) => (caught as { response?: { status?: number } } | null)?.response?.status
const SEND_MESSAGES: Record<string, string> = {
  SUPPLIER_EMAIL_MISSING: 'El proveedor no tiene correo.',
  EMAIL_DELIVERY_FAILED: 'El servicio de correo rechazó el mensaje y no se envió nada. Puedes intentarlo de nuevo.',
  ORDER_STATE_CONFLICT: 'La orden ya no está en un estado que permita enviarla. Ciérrala y vuelve a abrirla para ver su estado.',
  NOT_FOUND: 'La orden ya no está disponible en esta sucursal.',
  FORBIDDEN: 'No tienes permiso para enviar órdenes por correo.',
  UNAUTHORIZED: 'La sesión dejó de estar disponible. Vuelve a iniciar sesión.',
}

// D29 / COMPRAS-07: PDF download and email of a confirmed order, also once received or closed (handoff 69 L2.8). Each send emails the supplier again
// (no idempotency key), so the screen asks first and allows one send at a time. Results are fenced by context.
export function usePurchaseOrderDocuments(context: MaybeRefOrGetter<PurchaseOrderDocumentContext>) {
  const emailTarget = shallowRef<PurchaseOrder | null>(null)
  const sending = shallowRef(false)
  const downloading = shallowRef(false)
  const sendError = shallowRef<unknown>(null)
  const notice = shallowRef('')
  const documentError = shallowRef('')
  let epoch = 0
  let download: AbortController | null = null
  function reset() {
    epoch++
    download?.abort()
    download = null
    emailTarget.value = null
    sending.value = false
    downloading.value = false
    sendError.value = null
    notice.value = ''
    documentError.value = ''
  }
  watch(() => {
    const scope = toValue(context)
    return [scope.userId, scope.tenantId, scope.ready, scope.canRead, scope.canConfirm]
  }, reset, { flush: 'sync' })
  onScopeDispose(reset)
  const allowed = (send: boolean) => {
    const scope = toValue(context)
    return scope.ready && scope.canRead && Boolean(scope.userId && scope.tenantId) && (!send || scope.canConfirm)
  }

  async function downloadPdf(order: PurchaseOrder) {
    if (!hasDocuments(order.status) || downloading.value || !allowed(false)) return
    const origin = epoch
    const controller = new AbortController()
    download = controller
    downloading.value = true
    notice.value = ''
    documentError.value = ''
    try {
      const { blob, contentDisposition } = await purchaseOrdersApi.pdf(order.id, controller.signal)
      if (origin !== epoch) return
      saveBlobAsFile(blob, parseContentDispositionFileName(contentDisposition, `orden-de-compra-OC-${order.id.slice(0, 8)}.pdf`, '.pdf'))
    } catch {
      if (origin === epoch && !controller.signal.aborted) documentError.value = 'No se pudo descargar el PDF de la orden. Intenta de nuevo.'
    } finally {
      if (origin === epoch) { downloading.value = false; download = null }
    }
  }
  function requestEmail(order: PurchaseOrder) {
    if (!hasDocuments(order.status) || sending.value || !allowed(true)) return
    sendError.value = null
    notice.value = ''
    documentError.value = ''
    emailTarget.value = order
  }
  function cancelEmail() {
    if (sending.value) return
    emailTarget.value = null
    sendError.value = null
  }
  async function sendEmail() {
    const order = emailTarget.value
    if (!order || sending.value || !allowed(true)) return
    const origin = epoch
    sending.value = true
    sendError.value = null
    try {
      const receipt = await purchaseOrdersApi.sendEmail(order.id)
      if (origin !== epoch) return
      emailTarget.value = null
      notice.value = `Orden enviada por correo a ${receipt.sentTo.join(', ')}.`
    } catch (caught) {
      if (origin === epoch) sendError.value = caught
    } finally {
      if (origin === epoch) sending.value = false
    }
  }
  const sendErrorCode = computed(() => sendError.value ? errorCodeOf(sendError.value) ?? null : null)
  const sendMessage = computed(() => {
    if (!sendError.value) return ''
    const code = sendErrorCode.value
    if (code && SEND_MESSAGES[code]) return SEND_MESSAGES[code]
    // Without an answer the email may have left: a retry could send it again.
    if (statusOf(sendError.value) === undefined) return 'No se pudo confirmar el envío. Revisa tu conexión; si reintentas y el correo ya había salido, el proveedor lo recibirá dos veces.'
    return 'No se pudo enviar la orden por correo. Intenta de nuevo.'
  })
  const missingEmail = computed(() => sendErrorCode.value === 'SUPPLIER_EMAIL_MISSING')
  function clearFeedback() {
    notice.value = ''
    documentError.value = ''
  }
  return { emailTarget: readonly(emailTarget), sending: readonly(sending), downloading: readonly(downloading), notice: readonly(notice), documentError: readonly(documentError),
    sendMessage, missingEmail, downloadPdf, requestEmail, cancelEmail, sendEmail, clearFeedback }
}
