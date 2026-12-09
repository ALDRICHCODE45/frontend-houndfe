import { describe, expect, it } from 'vitest'
import { orderHeaderActions, orderRowActions, receivable, statusLabels, statusTones } from '../order-presentation'
import type { PurchaseOrderStatus, PurchaseOrderSummary } from '../../interfaces/purchase-order.types'

const row = (status: PurchaseOrderStatus): PurchaseOrderSummary => ({
  id: 'order-id', version: 1, status, supplierDisplaySnapshot: null, lineCount: 1, issueCount: 0, note: null,
  locationDetail: null, totals: null, createdAt: '', updatedAt: '',
})
const keys = (actions: Array<{ key: string }>) => actions.map(action => action.key)
const rowGates = { canEdit: true, canConfirm: true, canCancel: true, canDelete: true, canReceive: true }
const headerGates = { canCancel: true, canDelete: true, cancelEnabled: true, busy: false, canSendEmail: true, canClose: true, closeEnabled: true }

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
})

describe('row actions per state and permission', () => {
  it('offers «Recibir mercancía…» with create:ProcurementGoodsReceipt on receivable orders only', () => {
    expect(keys(orderRowActions(row('CONFIRMED'), rowGates))).toEqual(['open', 'receive', 'cancel'])
    expect(keys(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates))).toEqual(['open', 'receive'])
    expect(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates)[1]!.label).toBe('Recibir mercancía')
    expect(keys(orderRowActions(row('CONFIRMED'), { ...rowGates, canReceive: false }))).toEqual(['open', 'cancel'])
    for (const status of ['RECEIVED', 'CLOSED', 'CANCELLED'] as const) expect(keys(orderRowActions(row(status), rowGates))).toEqual(['open'])
  })
  it('never offers cancel once something was received', () => {
    expect(keys(orderRowActions(row('PARTIALLY_RECEIVED'), rowGates))).not.toContain('cancel')
    expect(keys(orderRowActions(row('RECEIVED'), rowGates))).not.toContain('cancel')
  })
})

describe('header actions per state and permission', () => {
  it('offers «Cerrar con faltante…» on CONFIRMED and PARTIALLY_RECEIVED with create:ProcurementOrderClosure', () => {
    expect(keys(orderHeaderActions('PARTIALLY_RECEIVED', headerGates))).toEqual(['close'])
    expect(orderHeaderActions('PARTIALLY_RECEIVED', headerGates)[0]!.label).toBe('Cerrar con faltante…')
    expect(keys(orderHeaderActions('CONFIRMED', headerGates))).toEqual(['pdf', 'email', 'close', 'cancel'])
    expect(keys(orderHeaderActions('PARTIALLY_RECEIVED', { ...headerGates, canClose: false }))).toEqual([])
    expect(orderHeaderActions('PARTIALLY_RECEIVED', { ...headerGates, closeEnabled: false })[0]!.disabled).toBe(true)
  })
  it('has nothing to do on RECEIVED, CLOSED or CANCELLED', () => {
    for (const status of ['RECEIVED', 'CLOSED', 'CANCELLED'] as const) expect(orderHeaderActions(status, headerGates)).toEqual([])
  })
})
