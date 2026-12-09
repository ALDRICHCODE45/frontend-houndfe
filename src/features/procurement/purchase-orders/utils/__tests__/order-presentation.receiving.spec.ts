import { describe, expect, it } from 'vitest'
import { acceptsReceipts, orderHeaderActions, orderRowActions, receivable, statusLabels, statusTones } from '../order-presentation'
import type { PurchaseOrderStatus, PurchaseOrderSummary } from '../../interfaces/purchase-order.types'

const row = (status: PurchaseOrderStatus): PurchaseOrderSummary => ({
  id: 'order-id', version: 1, status, supplierDisplaySnapshot: null, lineCount: 1, issueCount: 0, note: null,
  locationDetail: null, totals: null, createdAt: '', updatedAt: '',
})
const keys = (actions: Array<{ key: string }>) => actions.map(action => action.key)
const rowGates = { canEdit: true, canConfirm: true, canCancel: true, canDelete: true, canReceive: true }
const headerGates = { canCancel: true, canDelete: true, cancelEnabled: true, busy: false, canSendEmail: true, canClose: true, closeEnabled: true, canReceive: false }

describe('receiving states of a purchase order (handoff 69 §2)', () => {
  it('names and tones every new state', () => {
    expect(statusLabels.PARTIALLY_RECEIVED).toBe('Recibida parcialmente')
    expect(statusLabels.RECEIVED).toBe('Recibida')
    expect(statusLabels.CLOSED).toBe('Cerrada con faltante')
    expect(statusTones.PARTIALLY_RECEIVED).toBe('warning')
    expect(statusTones.RECEIVED).toBe('success')
    expect(statusTones.CLOSED).toBe('neutral')
    expect(statusTones.CONFIRMED).toBe('info')
  })
  it('receives only CONFIRMED and PARTIALLY_RECEIVED orders', () => {
    const all: PurchaseOrderStatus[] = ['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED']
    expect(all.filter(receivable)).toEqual(['CONFIRMED', 'PARTIALLY_RECEIVED'])
  })
  it('still accepts receipts on a RECEIVED order (owner 2026-12-09), never on DRAFT, CLOSED or CANCELLED', () => {
    const all: PurchaseOrderStatus[] = ['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED']
    expect(all.filter(acceptsReceipts)).toEqual(['CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED'])
  })
})

describe('row actions per state and permission', () => {
  it('offers «Recibir mercancía» with create:ProcurementGoodsReceipt on orders that accept receipts', () => {
    expect(keys(orderRowActions(row('CONFIRMED'), rowGates))).toEqual(['open', 'receive', 'cancel'])
    expect(keys(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates))).toEqual(['open', 'receive'])
    expect(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates)[1]!.label).toBe('Recibir mercancía')
    expect(keys(orderRowActions(row('CONFIRMED'), { ...rowGates, canReceive: false }))).toEqual(['open', 'cancel'])
    expect(keys(orderRowActions(row('RECEIVED'), rowGates))).toEqual(['open', 'receive'])
    for (const status of ['CLOSED', 'CANCELLED'] as const) expect(keys(orderRowActions(row(status), rowGates))).toEqual(['open'])
  })
  it('never offers cancel once something was received', () => {
    expect(keys(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates))).not.toContain('cancel')
    expect(keys(orderRowActions(row('RECEIVED'), rowGates))).not.toContain('cancel')
  })
})

describe('header actions per state and permission', () => {
  it('offers «Cerrar con faltante…» on CONFIRMED and PARTIALLY_RECEIVED with create:ProcurementOrderClosure', () => {
    expect(keys(orderHeaderActions('PARTIALLY_RECEIVED', headerGates))).toEqual(['pdf', 'email', 'close'])
    expect(orderHeaderActions('PARTIALLY_RECEIVED', headerGates)[2]!.label).toBe('Cerrar con faltante…')
    expect(keys(orderHeaderActions('CONFIRMED', headerGates))).toEqual(['pdf', 'email', 'close', 'cancel'])
    expect(keys(orderHeaderActions('PARTIALLY_RECEIVED', { ...headerGates, canClose: false }))).toEqual(['pdf', 'email'])
    expect(orderHeaderActions('PARTIALLY_RECEIVED', { ...headerGates, closeEnabled: false })[2]!.disabled).toBe(true)
  })
  it('keeps the PDF and the email once received or closed (L2.8), and nothing on CANCELLED', () => {
    for (const status of ['RECEIVED', 'CLOSED'] as const) expect(keys(orderHeaderActions(status, headerGates))).toEqual(['pdf', 'email'])
    expect(orderHeaderActions('CANCELLED', headerGates)).toEqual([])
  })  // N3: closing cancels what is pending and cancelling ends the order: both are destructive, so the ⋮ puts them last,
  // after a separator, in --hf-danger (RowActionsMenu groups destructive items).
  it('marks «Cerrar con faltante…» and «Cancelar orden…» as destructive, the rest not', () => {
    const actions = orderHeaderActions('CONFIRMED', headerGates)
    expect(actions.filter(action => action.destructive).map(action => action.key)).toEqual(['close', 'cancel'])
    expect(actions.filter(action => !action.destructive).map(action => action.key)).toEqual(['pdf', 'email'])
  })
})

describe('receiving more on a RECEIVED order (owner 2026-12-09)', () => {
  it('is a secondary header action there, and stays the primary elsewhere', () => {
    const gates = { canCancel: true, canDelete: true, cancelEnabled: true, busy: false, canSendEmail: true, canClose: true, closeEnabled: true, canReceive: true }
    const received = orderHeaderActions('RECEIVED', gates)
    expect(received.map(action => action.key)).toEqual(['pdf', 'email', 'receive'])
    expect(received[2]!.label).toBe('Recibir mercancía adicional…')
    expect(orderHeaderActions('RECEIVED', { ...gates, canReceive: false }).map(action => action.key)).toEqual(['pdf', 'email'])
    expect(orderHeaderActions('RECEIVED', { ...gates, busy: true })[2]!.disabled).toBe(true)
    for (const status of ['CONFIRMED', 'PARTIALLY_RECEIVED', 'CLOSED', 'CANCELLED', 'DRAFT'] as const)
      expect(orderHeaderActions(status, gates).map(action => action.key)).not.toContain('receive')
  })
})
