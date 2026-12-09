import { describe, expect, it } from 'vitest'
import { getPermissionDescription, getPermissionLabel, getPermissionModule, getSubjectArea, getSubjectLabel } from '../permissions'

describe('goods receipt permissions in the role editor (handoff 69 §6)', () => {
  it.each([
    ['ProcurementGoodsReceipt', 'Recepciones de compra'],
    ['ProcurementGoodsReceiptReversal', 'Reversa de recepciones de compra'],
    ['ProcurementOrderClosure', 'Cierre de órdenes de compra con faltante'],
    ['ProcurementReceivingSettings', 'Configuración de recepciones de compra'],
  ])('names %s «%s» in the purchasing area', (subject, label) => {
    expect(getSubjectLabel(subject)).toBe(label)
    expect(getSubjectArea(subject).id).toBe('procurement')
  })
  it.each([
    ['ProcurementGoodsReceipt', 'read', 'Ver recepciones de compra'],
    ['ProcurementGoodsReceipt', 'create', 'Recibir mercancía y registrar compras directas'],
    ['ProcurementGoodsReceipt', 'update', 'Cambiar el estado de pago de las recepciones'],
    ['ProcurementGoodsReceiptReversal', 'create', 'Revertir recepciones de compra'],
    ['ProcurementOrderClosure', 'create', 'Cerrar órdenes de compra con faltante'],
    ['ProcurementReceivingSettings', 'read', 'Ver la configuración de recepciones'],
    ['ProcurementReceivingSettings', 'update', 'Cambiar la configuración de recepciones'],
  ])('labels %s:%s «%s» with a description', (subject, action, label) => {
    expect(getPermissionLabel(subject, action)).toBe(label)
    expect(getPermissionDescription(subject, action)).not.toBe('')
  })
  it('groups closure with the orders, and receipts with their reversal and settings', () => {
    expect(getPermissionModule('ProcurementOrderClosure').id).toBe('purchase-orders')
    expect(getPermissionModule('ProcurementGoodsReceipt').id).toBe('goods-receipts')
    expect(getPermissionModule('ProcurementGoodsReceiptReversal').id).toBe('goods-receipts')
    expect(getPermissionModule('ProcurementReceivingSettings').id).toBe('goods-receipts')
  })
})
