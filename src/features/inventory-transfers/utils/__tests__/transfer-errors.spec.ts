import { describe, expect, it } from 'vitest'
import { insufficientStockDetail, TRANSFER_ERROR_CODES, transferCommandMessage } from '../transfer-errors'
import { httpError, lines } from '../../__tests__/fixtures'

// Handoff 71 §9: every code of the table has its own plain Spanish (tú).
const HANDOFF_CODES = [
  'MALFORMED', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'TRANSFER_DESTINATION_INVALID', 'TRANSFER_LINE_DUPLICATE', 'TRANSFER_QUANTITY_INVALID',
  'TRANSFER_DECIMAL_QUANTITY_UNSUPPORTED', 'TRANSFER_VARIANT_REQUIRED', 'TRANSFER_PRODUCT_NOT_STOCKED', 'LOTS_NOT_ENABLED', 'LOTS_QUANTITY_MISMATCH',
  'TRANSFER_CANCEL_REASON_REQUIRED', 'TRANSFER_NOT_SOURCE', 'TRANSFER_NOT_DESTINATION', 'TRANSFER_LINE_NOT_FOUND', 'TRANSFER_SURPLUS_NOTE_REQUIRED',
  'TRANSFER_DESTINATION_REQUIRED', 'TRANSFER_DESTINATION_PRODUCT_INVALID', 'TRANSFER_LOT_EXPIRED', 'TRANSFER_INSUFFICIENT_STOCK', 'TRANSFER_STATE_CONFLICT',
  'TRANSFER_NO_SHORTAGE', 'TRANSFER_COPY_FAILED', 'TRANSFER_ALREADY_RECEIVED', 'FOLIO_NUMBER_IN_USE', 'VERSION_CONFLICT', 'IDEMPOTENCY_KEY_REUSED',
  'IDEMPOTENCY_KEY_IN_FLIGHT',
  // Handoff 73 §10.2 (bulk): the destination product has another scale.
  'TRANSFER_SCALE_MISMATCH',
]

describe('transfer error copy', () => {
  it('maps every handoff code', () => {
    expect([...TRANSFER_ERROR_CODES].sort()).toEqual([...HANDOFF_CODES].sort())
    for (const code of HANDOFF_CODES) {
      const text = transferCommandMessage(httpError(400, code), false, 'send')
      expect(text, code).not.toBe('No se pudo completar la operación.')
      expect(text, code).not.toMatch(/\bvos\b|tenés|podés|usted/)
    }
  })
  it('says a third branch cannot see it (404) and that only the source acts (403)', () => {
    expect(transferCommandMessage(httpError(404, 'NOT_FOUND'), false, 'read')).toBe('Este traspaso no existe o es de otra sucursal. Si te pasaron el enlace, revisa que estés en la sucursal correcta.')
    expect(transferCommandMessage(httpError(403, 'TRANSFER_NOT_SOURCE'), false, 'cancel')).toBe('Solo la sucursal que envía puede editar, enviar, cancelar o resolver este traspaso. Cambia a esa sucursal para hacerlo.')
    expect(transferCommandMessage(httpError(403, 'TRANSFER_NOT_DESTINATION'), false, 'receive')).toMatch(/Solo la sucursal que recibe/)
  })
  it('NOT_FOUND on a draft command is a missing product, variant or lot of the source', () => {
    for (const operation of ['create', 'update', 'send'] as const) {
      expect(transferCommandMessage(httpError(404, 'NOT_FOUND'), false, operation)).toBe('Un producto, variante o lote del traspaso ya no existe en esta sucursal. Quítalo del traspaso o vuelve a agregarlo.')
    }
    expect(transferCommandMessage(httpError(404, 'NOT_FOUND'), false, 'cancel')).toMatch(/^Este traspaso no existe/)
  })
  it('maps the receive preview errors', () => {
    expect(transferCommandMessage(httpError(403, 'TRANSFER_NOT_DESTINATION'), false, 'preview')).toMatch(/^Solo la sucursal que recibe/)
    expect(transferCommandMessage(httpError(404, 'NOT_FOUND'), false, 'preview')).toMatch(/^Este traspaso no existe o es de otra sucursal/)
    expect(transferCommandMessage(httpError(409, 'TRANSFER_STATE_CONFLICT'), false, 'preview')).toBe('Este traspaso ya no está por recibir: se recibió o se canceló. Ya se cargó su estado actual.')
  })
  it('names the receive codes that the draft of the contract did not have', () => {
    expect(transferCommandMessage(httpError(400, 'TRANSFER_DESTINATION_REQUIRED'), false, 'receive')).toBe('Esta sucursal pide elegir dónde se guarda cada producto. Elige «Usar el que ya tienes», «Crear copia» u «Otro producto» en los renglones marcados.')
    expect(transferCommandMessage(httpError(409, 'TRANSFER_COPY_FAILED'), false, 'receive')).toBe('No se pudo crear la copia de un producto en esta sucursal: sus datos no son válidos aquí. Elige «Otro producto» para guardarlo en uno que ya tengas. No se recibió nada.')
  })
  it('words the uncertain result per operation and the settings version conflict', () => {
    expect(transferCommandMessage(null, true, 'send')).toBe('El resultado no está confirmado. Reintenta: el stock no se descontará dos veces.')
    expect(transferCommandMessage(null, true, 'receive')).toBe('El resultado no está confirmado. Reintenta: el stock no entrará dos veces.')
    expect(transferCommandMessage(httpError(409, 'VERSION_CONFLICT'), false, 'settings')).toMatch(/configuración cambió/)
    expect(transferCommandMessage(httpError(500, 'BOOM'), false, 'send')).toBe('No se pudo completar la operación.')
    expect(transferCommandMessage(null, false, 'send')).toBe('')
  })
  it('lists every short line of TRANSFER_INSUFFICIENT_STOCK by name and lot', () => {
    const error = httpError(409, 'TRANSFER_INSUFFICIENT_STOCK', { details: { shortages: [
      { lineId: 'arena', productId: 'p-arena', variantId: null, lotId: null, required: 24, available: 20 },
      { lineId: 'amox', productId: 'p-amox', variantId: null, lotId: 'lot-2', required: 4, available: 1 },
    ] } })
    expect(insufficientStockDetail(error, [lines.arena, lines.amox])).toEqual([
      { lineId: 'arena', text: 'Arena aglutinante para gato Ever Clean 9 kg: envías 24 y hay 20 disponibles', available: 20, availableText: '20' },
      { lineId: 'amox', text: 'Antibiótico Veterinario Amoxicilina 250 mg · lote AMX-2702: envías 4 y hay 1 disponible', available: 1, availableText: '1' },
    ])
    expect(insufficientStockDetail(httpError(409, 'TRANSFER_STATE_CONFLICT'), [lines.arena])).toEqual([])
  })
})
