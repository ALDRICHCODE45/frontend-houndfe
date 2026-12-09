import { decimalMoneyTitle, formatDecimalMoney } from '@/core/shared/utils/currency.utils'
import type { RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import type { OrderTotal, PurchaseOrderStatus, PurchaseOrderSummary } from '../interfaces/purchase-order.types'
import { sumByBasis } from './order-money'

export const statusLabels: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Borrador', CONFIRMED: 'Confirmada', PARTIALLY_RECEIVED: 'Recibida parcialmente', RECEIVED: 'Recibida',
  CLOSED: 'Cerrada con faltante', CANCELLED: 'Cancelada',
}
// Domain state to badge tone, defined once for the list, the cards and the open order. Handoff 69: a confirmed
// order is now on its way (info) and only a received one is done (success).
export const statusTones = {
  DRAFT: 'neutral', CONFIRMED: 'info', PARTIALLY_RECEIVED: 'warning', RECEIVED: 'success', CLOSED: 'neutral', CANCELLED: 'neutral',
} as const satisfies Record<PurchaseOrderStatus, string>
/** Handoff 69 §2/§8: «Recibir mercancía» applies to these states only. */
export const receivable = (status: PurchaseOrderStatus) => status === 'CONFIRMED' || status === 'PARTIALLY_RECEIVED'
/** Owner 2026-12-09: a RECEIVED order still takes receipts (over-receipt or outside-order lines, per the branch policy). */
export const acceptsReceipts = (status: PurchaseOrderStatus) => receivable(status) || status === 'RECEIVED'
/** L2.8: the PDF and the email exist from confirmation on, except for a cancelled order. */
export const hasDocuments = (status: PurchaseOrderStatus) => acceptsReceipts(status) || status === 'CLOSED'
/** Handoff 69 §2: nothing received yet, so the order can still be cancelled (a PO with receipts is closed instead). */
export const cancellable = (status: PurchaseOrderStatus) => status === 'DRAFT' || status === 'CONFIRMED'
const basisLabels: Record<OrderTotal['taxBasis'], string> = { EXCLUDES_TAX: 'sin imp.', INCLUDES_TAX: 'con imp.' }

// The marker count is the server's checklist item count, shown as is. A response without it (older backend) keeps the generic wording while the draft has raw issues.
export function avisoText(order: Pick<PurchaseOrderSummary, 'status' | 'issueCount' | 'checklistItemCount'>): string | null {
  if (order.status !== 'DRAFT') return null
  const count = order.checklistItemCount
  if (count === undefined) return order.issueCount > 0 ? 'Con avisos' : null
  if (count <= 0) return null
  return count === 1 ? '1 aviso' : `${count} avisos`
}
export function orderRowLabel(order: Pick<PurchaseOrderSummary, 'status' | 'supplierDisplaySnapshot'>) {
  const supplier = order.supplierDisplaySnapshot?.displayName
  return `${supplier ? `la orden de ${supplier}` : 'la orden sin proveedor'}, ${statusLabels[order.status].toLowerCase()}`
}

// Server totals, one per tax basis. They are shown side by side and never summed; each says its basis (COMPRAS-12),
// because the list's totals row splits by it.
export function orderTotals(order: Pick<PurchaseOrderSummary, 'totals'>) {
  const totals = order.totals ?? []
  return totals.map(total => ({ key: total.taxBasis, text: formatDecimalMoney(total.amount, total.currency), title: decimalMoneyTitle(total.amount, total.currency), label: basisLabels[total.taxBasis] }))
}

/** "$790.00 sin imp. · $200.00 con imp." — one labelled amount per basis, EXCLUDES_TAX first. */
export function totalsText(totals: readonly OrderTotal[]): string {
  return totals.map(total => `${formatDecimalMoney(total.amount, total.currency)} ${basisLabels[total.taxBasis]}`).join(' · ')
}

/**
 * The orders' Total for the list's totals row (COMPRAS-02): one line per status that is money — Confirmadas
 * (committed) and Borradores — each with one exact sum per tax basis (never mixed) and how many orders have
 * no total yet. Cancelled orders are never added; they are only counted. Lines are joined with "\n".
 */
export function ordersTotalText(orders: readonly Pick<PurchaseOrderSummary, 'status' | 'totals'>[]): string {
  const groups = [
    { status: 'CONFIRMED', label: 'Confirmadas' }, { status: 'PARTIALLY_RECEIVED', label: 'Recibidas parcialmente' },
    { status: 'RECEIVED', label: 'Recibidas' }, { status: 'CLOSED', label: 'Cerradas con faltante' }, { status: 'DRAFT', label: 'Borradores' },
  ] as const
  const lines: string[] = []
  for (const group of groups) {
    const inGroup = orders.filter(order => order.status === group.status)
    if (!inGroup.length) continue
    const { totals } = sumByBasis(inGroup.flatMap(order => order.totals ?? []))
    const missing = inGroup.filter(order => !order.totals?.length).length
    const parts = [totalsText(totals), missing > 0 ? `${missing} sin total` : ''].filter(Boolean)
    lines.push(`${group.label}: ${parts.join(' · ')}`)
  }
  const cancelled = orders.filter(order => order.status === 'CANCELLED').length
  if (cancelled === 1) lines.push('1 cancelada, no suma')
  else if (cancelled > 1) lines.push(`${cancelled} canceladas, no suman`)
  return lines.join('\n')
}

export interface RowActionGates { canEdit: boolean; canConfirm: boolean; canCancel: boolean; canDelete: boolean; canReceive?: boolean; disabled?: boolean }
export type OrderRowActionKey = 'open' | 'receive' | 'confirm' | 'cancel' | 'discard'
export function orderRowActions(order: PurchaseOrderSummary, gates: RowActionGates): Array<RowAction & { key: OrderRowActionKey }> {
  const draft = order.status === 'DRAFT'
  const editable = draft && gates.canEdit
  const actions: Array<RowAction & { key: OrderRowActionKey }> = [
    { key: 'open', label: editable ? 'Continuar' : 'Ver orden', icon: editable ? 'i-lucide-pencil' : 'i-lucide-eye' },
  ]
  // The list only knows the issue count, but an order with avisos can never be confirmed.
  if (draft && gates.canConfirm) actions.push({ key: 'confirm', label: 'Confirmar…', icon: 'i-lucide-check', disabled: order.issueCount > 0 })
  if (acceptsReceipts(order.status) && gates.canReceive) actions.push({ key: 'receive', label: 'Recibir mercancía', icon: 'i-lucide-package-check' })
  if (cancellable(order.status) && gates.canCancel) actions.push({ key: 'cancel', label: 'Cancelar…', icon: 'i-lucide-ban' })
  if (draft && gates.canDelete) actions.push({ key: 'discard', label: 'Descartar borrador', icon: 'i-lucide-trash-2', destructive: true })
  return gates.disabled ? actions.map(action => ({ ...action, disabled: true })) : actions
}

export interface HeaderActionGates { canCancel: boolean; canDelete: boolean; cancelEnabled: boolean; busy: boolean; canSendEmail: boolean; canClose?: boolean; closeEnabled?: boolean; canReceive?: boolean }
export type OrderHeaderActionKey = 'pdf' | 'email' | 'receive' | 'close' | 'cancel' | 'discard'
export function orderHeaderActions(status: PurchaseOrderStatus, gates: HeaderActionGates): Array<RowAction & { key: OrderHeaderActionKey }> {
  const actions: Array<RowAction & { key: OrderHeaderActionKey }> = []
  // D29 / COMPRAS-07: only a confirmed order has a PDF; emailing it takes the confirm permission.
  if (hasDocuments(status)) {
    actions.push({ key: 'pdf', label: 'Descargar PDF', icon: 'i-lucide-file-down', disabled: gates.busy })
    if (gates.canSendEmail) actions.push({ key: 'email', label: 'Enviar por correo…', icon: 'i-lucide-mail', disabled: gates.busy })
  }
  // On a RECEIVED order receiving is no longer the main thing to do, so it moves to the menu (owner 2026-12-09).
  if (status === 'RECEIVED' && gates.canReceive) actions.push({ key: 'receive', label: 'Recibir mercancía adicional…', icon: 'i-lucide-package-plus', disabled: gates.busy })
  // Handoff 69 §2: closing with shortfall ends what is still pending, from CONFIRMED or PARTIALLY_RECEIVED. Closing and
  // cancelling are destructive: the ⋮ puts them last, after a separator, in --hf-danger (report N3).
  if (receivable(status) && gates.canClose) actions.push({ key: 'close', label: 'Cerrar con faltante…', icon: 'i-lucide-circle-slash', destructive: true, disabled: !gates.closeEnabled })
  if (cancellable(status) && gates.canCancel) actions.push({ key: 'cancel', label: 'Cancelar orden…', icon: 'i-lucide-ban', destructive: true, disabled: !gates.cancelEnabled })
  if (status === 'DRAFT' && gates.canDelete) actions.push({ key: 'discard', label: 'Descartar borrador', icon: 'i-lucide-trash-2', destructive: true, disabled: gates.busy })
  return actions
}
