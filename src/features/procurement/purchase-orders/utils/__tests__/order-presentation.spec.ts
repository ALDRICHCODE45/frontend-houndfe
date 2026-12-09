import { describe, expect, it } from 'vitest'
import { avisoText, orderHeaderActions, orderRowActions, orderRowLabel, orderTotals, ordersTotalText, statusLabels, statusTones } from '../order-presentation'
import type { PurchaseOrderSummary } from '../../interfaces/purchase-order.types'
const row = (patch: Partial<PurchaseOrderSummary> = {}): PurchaseOrderSummary => ({
  id: 'order-id', version: 1, status: 'DRAFT', supplierDisplaySnapshot: { id: 's', displayName: 'Distribuidora del Norte', status: 'ACTIVE' },
  lineCount: 2, issueCount: 0, note: null, locationDetail: null, totals: null, createdAt: '', updatedAt: '', ...patch,
})
const all = { canEdit: true, canConfirm: true, canCancel: true, canDelete: true }
const keys = (actions: Array<{ key: string }>) => actions.map(action => action.key)

describe('status presentation', () => {
  it('maps each status to its label and badge tone (a draft is neutral like every other draft, Confirmada success, Cancelada neutral)', () => {
    expect(statusLabels).toEqual({ DRAFT: 'Borrador', CONFIRMED: 'Confirmada', PARTIALLY_RECEIVED: 'Recibida parcialmente', RECEIVED: 'Recibida', CLOSED: 'Cerrada con faltante', CANCELLED: 'Cancelada' })
    expect(statusTones).toEqual({ DRAFT: 'neutral', CONFIRMED: 'info', PARTIALLY_RECEIVED: 'warning', RECEIVED: 'success', CLOSED: 'neutral', CANCELLED: 'neutral' })
  })
  it('words the marker from the server checklist count: 1 aviso, N avisos', () => {
    expect(avisoText(row({ issueCount: 4, checklistItemCount: 1 }))).toBe('1 aviso')
    expect(avisoText(row({ issueCount: 4, checklistItemCount: 3 }))).toBe('3 avisos')
  })
  it('falls back to Con avisos only when the count is absent and the draft has raw issues', () => {
    expect(avisoText(row({ issueCount: 2 }))).toBe('Con avisos')
    expect(avisoText(row({ issueCount: 0 }))).toBeNull()
  })
  it('shows no marker for a zero count, whatever the raw issue count says', () => {
    expect(avisoText(row({ issueCount: 2, checklistItemCount: 0 }))).toBeNull()
  })
  it('shows no marker on a confirmed or cancelled order', () => {
    expect(avisoText(row({ status: 'CONFIRMED', issueCount: 2, checklistItemCount: 2 }))).toBeNull()
    expect(avisoText(row({ status: 'CANCELLED', issueCount: 2 }))).toBeNull()
  })
  it('names the row for assistive tech without ids', () => {
    expect(orderRowLabel(row())).toBe('la orden de Distribuidora del Norte, borrador')
    expect(orderRowLabel(row({ status: 'CANCELLED', supplierDisplaySnapshot: null }))).toBe('la orden sin proveedor, cancelada')
  })
})

describe('list total', () => {
  it('has no entries for null totals (the cell reads a dash) or for a legacy row without the field', () => {
    expect(orderTotals(row({ totals: null }))).toEqual([])
    expect(orderTotals({ ...row(), totals: undefined } as never)).toEqual([])
  })
  // COMPRAS-12: the footer splits by tax basis, so every row says which basis its total is in.
  it('labels a single total with its tax basis too, formatted from the server decimal', () => {
    expect(orderTotals(row({ totals: [{ amount: '1540.00', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' }] }))).toEqual([{ key: 'EXCLUDES_TAX', text: '$1,540.00', title: undefined, label: 'sin imp.' }])
    expect(orderTotals(row({ totals: [{ amount: '150.00', currency: 'MXN', taxBasis: 'INCLUDES_TAX' }] }))[0]!.label).toBe('con imp.')
  })
  it('shows two decimals and keeps the exact server amount for the title where it was rounded', () => {
    expect(orderTotals(row({ totals: [{ amount: '128.125', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' }] }))).toEqual([{ key: 'EXCLUDES_TAX', text: '$128.13', title: '$128.125', label: 'sin imp.' }])
  })
  it('keeps two bases apart, in server order, each labelled and never summed', () => {
    const entries = orderTotals(row({ totals: [{ amount: '1000.50', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' }, { amount: '580.00', currency: 'MXN', taxBasis: 'INCLUDES_TAX' }] }))
    expect(entries).toEqual([{ key: 'EXCLUDES_TAX', text: '$1,000.50', title: undefined, label: 'sin imp.' }, { key: 'INCLUDES_TAX', text: '$580.00', title: undefined, label: 'con imp.' }])
  })
})

describe('row ⋮ menu by status and permission', () => {
  it('drafts: Continuar, Confirmar…, Cancelar…, then the destructive Descartar borrador', () => {
    const actions = orderRowActions(row(), all)
    expect(actions.map(action => action.label)).toEqual(['Continuar', 'Confirmar…', 'Cancelar…', 'Descartar borrador'])
    expect(keys(actions)).toEqual(['open', 'confirm', 'cancel', 'discard'])
    expect(actions.filter(action => action.destructive).map(action => action.key)).toEqual(['discard'])
  })
  it('offers Ver orden instead of Continuar when the user cannot edit', () => {
    expect(orderRowActions(row(), { ...all, canEdit: false })[0]!.label).toBe('Ver orden')
  })
  it('hides Confirmar… without the confirm permission, Cancelar… without cancel and Descartar without delete', () => {
    expect(keys(orderRowActions(row(), { ...all, canConfirm: false }))).toEqual(['open', 'cancel', 'discard'])
    expect(keys(orderRowActions(row(), { ...all, canCancel: false }))).toEqual(['open', 'confirm', 'discard'])
    expect(keys(orderRowActions(row(), { ...all, canDelete: false }))).toEqual(['open', 'confirm', 'cancel'])
    expect(keys(orderRowActions(row(), { canEdit: false, canConfirm: false, canCancel: false, canDelete: false }))).toEqual(['open'])
  })
  it('disables Confirmar… while the draft still has avisos, since the server cannot confirm it', () => {
    const confirm = (patch: Partial<PurchaseOrderSummary>) => orderRowActions(row(patch), all).find(action => action.key === 'confirm')!
    expect(confirm({ issueCount: 0 }).disabled).toBeFalsy()
    expect(confirm({ issueCount: 2 }).disabled).toBe(true)
  })
  it('confirmed orders: Ver orden and Cancelar…; cancelled: Ver orden only; never Continuar, Confirmar… or Descartar', () => {
    expect(orderRowActions(row({ status: 'CONFIRMED' }), all).map(action => action.label)).toEqual(['Ver orden', 'Cancelar…'])
    expect(orderRowActions(row({ status: 'CONFIRMED' }), { ...all, canCancel: false }).map(action => action.label)).toEqual(['Ver orden'])
    expect(orderRowActions(row({ status: 'CANCELLED' }), all).map(action => action.label)).toEqual(['Ver orden'])
  })
  it('disables every item while the workspace is locked', () => {
    expect(orderRowActions(row(), { ...all, disabled: true }).every(action => action.disabled)).toBe(true)
  })
})

describe('open-order header ⋮ menu', () => {
  const gates = { canCancel: true, canDelete: true, cancelEnabled: true, busy: false, canSendEmail: true }
  it('draft: Cancelar orden… then the separated destructive Descartar borrador', () => {
    const actions = orderHeaderActions('DRAFT', gates)
    expect(actions.map(action => action.label)).toEqual(['Cancelar orden…', 'Descartar borrador'])
    expect(actions[1]!.destructive).toBe(true)
  })
  // D29 / COMPRAS-07: only a confirmed order has a PDF and can be emailed.
  it('confirmed: Descargar PDF, Enviar por correo… and Cancelar orden…; cancelled: nothing at all', () => {
    expect(orderHeaderActions('CONFIRMED', gates).map(action => action.label)).toEqual(['Descargar PDF', 'Enviar por correo…', 'Cancelar orden…'])
    expect(orderHeaderActions('CANCELLED', gates)).toEqual([])
    expect(orderHeaderActions('DRAFT', gates).map(action => action.key)).not.toContain('pdf')
  })
  it('offers Enviar por correo… only with the confirm permission, and disables both while busy', () => {
    expect(orderHeaderActions('CONFIRMED', { ...gates, canSendEmail: false }).map(action => action.key)).toEqual(['pdf', 'cancel'])
    expect(orderHeaderActions('CONFIRMED', { ...gates, busy: true }).filter(action => action.key === 'pdf' || action.key === 'email').every(action => action.disabled)).toBe(true)
  })
  it('follows the permissions and disables Cancelar while unsaved changes or a lock block it', () => {
    expect(orderHeaderActions('DRAFT', { ...gates, canCancel: false }).map(action => action.key)).toEqual(['discard'])
    expect(orderHeaderActions('DRAFT', { ...gates, canDelete: false }).map(action => action.key)).toEqual(['cancel'])
    expect(orderHeaderActions('DRAFT', { ...gates, cancelEnabled: false }).find(action => action.key === 'cancel')!.disabled).toBe(true)
    expect(orderHeaderActions('DRAFT', { ...gates, busy: true }).find(action => action.key === 'discard')!.disabled).toBe(true)
    expect(orderHeaderActions('CONFIRMED', { ...gates, canDelete: false, canCancel: false, canSendEmail: false }).map(action => action.key)).toEqual(['pdf'])
  })
})

// Premium tables T7 (S5) + COMPRAS-02: the list's totals row adds the server decimals exactly, one sum
// per tax basis (never mixed), split by status: money committed (Confirmadas) apart from drafts, and
// cancelled orders never added.
describe('ordersTotalText', () => {
  const total = (amount: string, taxBasis: 'INCLUDES_TAX' | 'EXCLUDES_TAX' = 'INCLUDES_TAX') => ({ amount, currency: 'MXN' as const, taxBasis })
  const confirmed = (totals: PurchaseOrderSummary['totals']) => row({ status: 'CONFIRMED', totals })
  it('adds the decimal strings exactly with the decimal money formatter', () => {
    expect(ordersTotalText([confirmed([total('0.1')]), confirmed([total('0.2')]), confirmed([total('1200.125')])])).toBe('Confirmadas: $1,200.43 con imp.')
  })
  it('keeps one sum per tax basis, each labelled', () => {
    const orders = [confirmed([total('100', 'EXCLUDES_TAX')]), confirmed([total('50.5', 'EXCLUDES_TAX'), total('116', 'INCLUDES_TAX')])]
    expect(ordersTotalText(orders)).toBe('Confirmadas: $150.50 sin imp. · $116.00 con imp.')
  })
  it('never adds cancelled orders and keeps drafts on their own line', () => {
    const orders = [
      confirmed([total('790', 'EXCLUDES_TAX')]),
      row({ status: 'CANCELLED', totals: [total('50', 'EXCLUDES_TAX'), total('200')] }),
      row({ status: 'DRAFT', totals: [total('119.60')] }), row({ status: 'DRAFT', totals: [total('165')] }),
    ]
    expect(ordersTotalText(orders)).toBe('Confirmadas: $790.00 sin imp.\nBorradores: $284.60 con imp.\n1 cancelada, no suma')
  })
  it('counts the orders without a total in their own status instead of hiding them', () => {
    expect(ordersTotalText([row({ totals: [total('10')] }), row({ totals: null }), row({ totals: null })])).toBe('Borradores: $10.00 con imp. · 2 sin total')
    expect(ordersTotalText([row({ totals: null })])).toBe('Borradores: 1 sin total')
    expect(ordersTotalText([row({ status: 'CANCELLED' }), row({ status: 'CANCELLED' })])).toBe('2 canceladas, no suman')
    expect(ordersTotalText([])).toBe('')
  })
})
