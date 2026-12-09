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
  // Verify L3: codes the backend also returns on these endpoints.
  'MALFORMED', 'RECEIPT_VARIANT_REQUIRED', 'SUPPLIER_ARCHIVED', 'ORDER_STATE_CONFLICT',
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
    ['RECEIPT_STOCK_CONSUMED', 'No se puede revertir: parte de la mercancía de esta recepción ya se vendió, se usó o está apartada para pedidos por reposición, y el inventario nunca queda en negativo. Para revertir, libera o cancela antes esos pedidos.'],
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
  it('lists the shortages of details.shortages with the names of the receipt lines (L2.6)', () => {
    const lines = [
      { productId: 'p-1', variantId: null, productName: 'Amoxicilina', variantName: null, lots: [{ lotId: 'lot-1', lotNumber: 'L-1', expirationDate: null, manufactureDate: null, quantity: 4 }] },
      { productId: 'p-2', variantId: 'v-2', productName: 'Playera', variantName: 'Chica', lots: [] },
    ]
    const error = failure('RECEIPT_STOCK_CONSUMED', { message: 'stock consumed', details: { shortages: [
      { productId: 'p-1', variantId: null, lotId: 'lot-1', required: 4, available: 2 },
      { productId: 'p-2', variantId: 'v-2', lotId: null, required: 1, available: 0 },
      { productId: 'p-9', variantId: null, lotId: null, required: 3, available: 1 },
      'ruido',
    ] } })
    expect(stockConsumedDetail(error, lines)).toEqual([
      'Amoxicilina · lote L-1: se necesitan 4 y hay 2',
      'Playera · Chica: se necesitan 1 y hay 0',
      'Producto de la recepción: se necesitan 3 y hay 1',
    ])
  })
  it('falls back to the server message without shortages, and to nothing without either', () => {
    expect(stockConsumedDetail(failure('RECEIPT_STOCK_CONSUMED', { message: 'Faltan 2 piezas de Amoxicilina' }), [])).toEqual(['Faltan 2 piezas de Amoxicilina'])
    expect(stockConsumedDetail(failure('RECEIPT_STOCK_CONSUMED'), [])).toEqual([])
  })
})

describe('operation-specific copy (§9.10, §3.2)', () => {
  it('says how to fix FOLIO_NUMBER_IN_USE on a receipt and on the settings', () => {
    expect(receiptCommandMessage(failure('FOLIO_NUMBER_IN_USE'), false, 'create')).toBe('El folio que tocaba ya existe. Pide a quien administra la configuración de recepciones que corrija la numeración; no se guardó nada.')
    expect(receiptCommandMessage(failure('FOLIO_NUMBER_IN_USE'), false, 'settings')).toBe('Con ese prefijo y número se volvería a emitir un folio que ya existe. Elige un número mayor o cambia el prefijo.')
  })
  it('maps the generic codes of §7 plainly', () => {
    expect(receiptCommandMessage(failure('RECEIPT_ALREADY_REVERSED'), false, 'reverse')).toBe('Esta recepción ya estaba revertida.')
    expect(receiptCommandMessage({ response: { status: 403, data: { error: 'FORBIDDEN' } } }, false, 'payment')).toBe('No tienes permiso para realizar esta operación.')
    expect(receiptCommandMessage({ response: { status: 404, data: { error: 'NOT_FOUND' } } }, false, 'reverse')).toBe('La recepción, la orden o un producto ya no está disponible.')
    expect(receiptCommandMessage(failure('IDEMPOTENCY_KEY_IN_FLIGHT'), false, 'create')).toBe('El intento sigue en proceso. Espera un momento y reintenta.')
  })
})
