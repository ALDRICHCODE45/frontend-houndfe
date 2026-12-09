import { describe, expect, it } from 'vitest'
import { receiptCommandMessage, RECEIPT_ERROR_CODES, stockConsumedDetail } from '../receipt-errors'

const failure = (error: string, extra: Record<string, unknown> = {}) => ({ response: { status: 409, data: { error, ...extra } } })
// Handoff 69 §7, in table order, plus the settings code of §3.4.
const contractCodes = [
  'ORDER_NOT_RECEIVABLE', 'ORDER_SUPPLIER_MISMATCH', 'ORDER_LINE_NOT_FOUND', 'RECEIPT_LINE_PRODUCT_MISMATCH',
  'RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED', 'RECEIPT_QUANTITY_INVALID', 'LOTS_REQUIRED', 'LOTS_NOT_ENABLED', 'LOTS_QUANTITY_MISMATCH',
  'LOT_EXPIRATION_MISMATCH', 'OVER_RECEIPT_BLOCKED', 'OVER_RECEIPT_TOLERANCE_EXCEEDED', 'OVER_RECEIPT_NOTE_REQUIRED',
  'RECEIPT_STOCK_CONSUMED', 'RECEIPT_ALREADY_REVERSED', 'ORDER_HAS_RECEIPTS', 'VERSION_CONFLICT', 'IDEMPOTENCY_KEY_REUSED',
  'FOLIO_NUMBER_IN_USE',
]

describe('receiving error copy (handoff 69 §7)', () => {
  it('maps every contract code to its own Spanish message, never the generic one', () => {
    expect(RECEIPT_ERROR_CODES).toEqual(expect.arrayContaining(contractCodes))
    const generic = receiptCommandMessage(failure('SOMETHING_NEW'), false, 'create')
    expect(generic).toBe('No se pudo completar la operación.')
    const messages = contractCodes.map(code => receiptCommandMessage(failure(code), false, 'create'))
    for (const message of messages) {
      expect(message).not.toBe(generic)
      expect(message).not.toMatch(/[A-Z]{3,}_[A-Z]/)
    }
    expect(new Set(messages).size).toBe(messages.length)
  })
  it.each([
    ['ORDER_HAS_RECEIPTS', 'Esta orden ya tiene recepciones y no se puede cancelar. Para dar por terminado lo pendiente, usa «Cerrar con faltante».'],
    ['RECEIPT_STOCK_CONSUMED', 'No se puede revertir: parte de la mercancía de esta recepción ya se vendió o se usó, y el inventario nunca queda en negativo.'],
    ['LOT_EXPIRATION_MISMATCH', 'Ese número de lote ya existe con otra fecha de caducidad. Revisa la caducidad o usa otro número de lote.'],
    ['OVER_RECEIPT_BLOCKED', 'La sucursal no permite recibir más de lo pendiente en la orden. Ajusta la cantidad.'],
    ['OVER_RECEIPT_TOLERANCE_EXCEEDED', 'La cantidad rebasa la tolerancia de sobre-recepción de la sucursal. Ajusta la cantidad.'],
    ['OVER_RECEIPT_NOTE_REQUIRED', 'Si recibes más de lo pendiente, escribe una nota que lo explique.'],
    ['RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED', 'Por ahora solo se reciben cantidades enteras. Un renglón con decimales todavía no se puede recibir.'],
  ])('says %s clearly', (code, copy) => expect(receiptCommandMessage(failure(code), false, 'create')).toBe(copy))
  it('words a version conflict for the operation and an unconfirmed result plainly', () => {
    expect(receiptCommandMessage(failure('VERSION_CONFLICT'), false, 'settings')).toBe('La configuración cambió en otra sesión. Ya se cargó su versión actual; revísala y vuelve a guardar.')
    expect(receiptCommandMessage(failure('VERSION_CONFLICT'), false, 'reverse')).toBe('La recepción cambió en otra sesión. Ya se cargó su versión actual; revísala antes de continuar.')
    expect(receiptCommandMessage(new Error('network'), true, 'create')).toBe('El resultado no está confirmado. Reintenta: no se duplicará la recepción.')
    expect(receiptCommandMessage(null, false, 'create')).toBe('')
  })
  it('lists what is missing when the server details a consumed stock', () => {
    const error = failure('RECEIPT_STOCK_CONSUMED', { details: [{ productName: 'Amoxicilina', lotNumber: 'L-1', missingQuantity: 2 }, { productName: 'Gasas', missingQuantity: 1 }, 'ruido'] })
    expect(stockConsumedDetail(error)).toEqual(['Amoxicilina · lote L-1: faltan 2', 'Gasas: falta 1'])
    expect(stockConsumedDetail(failure('RECEIPT_STOCK_CONSUMED'))).toEqual([])
  })
})
