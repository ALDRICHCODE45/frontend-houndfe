export type ReceiptOperation = 'create' | 'reverse' | 'payment' | 'settings'

// Handoff 69 §7 (and FOLIO_NUMBER_IN_USE of §3.4), one plain message per code.
const copy: Record<string, string> = {
  ORDER_NOT_RECEIVABLE: 'La orden ya no admite recepciones: está en borrador, cancelada o cerrada. Revisa su estado actual.',
  ORDER_SUPPLIER_MISMATCH: 'El proveedor no coincide con el de la orden de compra.',
  ORDER_LINE_NOT_FOUND: 'Un renglón ya no pertenece a la orden de compra. Vuelve a abrir la orden y registra la recepción de nuevo.',
  RECEIPT_LINE_PRODUCT_MISMATCH: 'El producto o la variante de un renglón no coincide con el de la orden de compra.',
  RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED: 'Por ahora solo se reciben cantidades enteras. Un renglón con decimales todavía no se puede recibir.',
  RECEIPT_QUANTITY_INVALID: 'Cada cantidad recibida debe ser mayor que cero.',
  LOTS_REQUIRED: 'Un producto con lotes y caducidades necesita sus lotes: captura el número de lote, la caducidad y la cantidad.',
  LOTS_NOT_ENABLED: 'Un producto sin control de lotes no lleva lotes. Quita los lotes de ese renglón.',
  LOTS_QUANTITY_MISMATCH: 'La suma de los lotes debe ser igual a la cantidad recibida del renglón.',
  LOT_EXPIRATION_MISMATCH: 'Ese número de lote ya existe con otra fecha de caducidad. Revisa la caducidad o usa otro número de lote.',
  OVER_RECEIPT_BLOCKED: 'La sucursal no permite recibir más de lo pendiente en la orden. Ajusta la cantidad.',
  OVER_RECEIPT_TOLERANCE_EXCEEDED: 'La cantidad rebasa la tolerancia de sobre-recepción de la sucursal. Ajusta la cantidad.',
  OVER_RECEIPT_NOTE_REQUIRED: 'Si recibes más de lo pendiente, escribe una nota que lo explique.',
  RECEIPT_STOCK_CONSUMED: 'No se puede revertir: parte de la mercancía de esta recepción ya se vendió o se usó, y el inventario nunca queda en negativo.',
  RECEIPT_ALREADY_REVERSED: 'Esta recepción ya estaba revertida.',
  ORDER_HAS_RECEIPTS: 'Esta orden ya tiene recepciones y no se puede cancelar. Para dar por terminado lo pendiente, usa «Cerrar con faltante».',
  VERSION_CONFLICT: 'La recepción cambió en otra sesión. Ya se cargó su versión actual; revísala antes de continuar.',
  IDEMPOTENCY_KEY_REUSED: 'Este intento ya se registró con otros datos. Consulta la lista de recepciones antes de volver a intentarlo.',
  FOLIO_NUMBER_IN_USE: 'El siguiente folio no puede ser menor que el último folio emitido. Elige un número mayor.',
  IDEMPOTENCY_KEY_IN_FLIGHT: 'El intento sigue en proceso.',
  NOT_FOUND: 'La recepción, la orden o un producto ya no está disponible.',
  FORBIDDEN: 'No tienes permiso para realizar esta operación.',
  UNAUTHORIZED: 'La sesión dejó de estar disponible. Vuelve a iniciar sesión.',
}
export const RECEIPT_ERROR_CODES = Object.keys(copy)

export const errorCodeOf = (error: unknown): string | undefined =>
  (error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error

export function receiptCommandMessage(error: unknown, uncertain: boolean, operation: ReceiptOperation): string {
  if (uncertain) return operation === 'create'
    ? 'El resultado no está confirmado. Reintenta: no se duplicará la recepción.'
    : 'El resultado no está confirmado. Reintenta: no se repetirá la operación.'
  if (!error) return ''
  const code = errorCodeOf(error)
  if (code === 'VERSION_CONFLICT' && operation === 'settings') return 'La configuración cambió en otra sesión. Ya se cargó su versión actual; revísala y vuelve a guardar.'
  return code && Object.prototype.hasOwnProperty.call(copy, code) ? copy[code]! : 'No se pudo completar la operación.'
}

// §3.2: RECEIPT_STOCK_CONSUMED comes "con el detalle de qué falta". The shape is not spelled out, so each entry
// is read defensively (product, lot, missing quantity) and anything unreadable is skipped.
export function stockConsumedDetail(error: unknown): string[] {
  const details = (error as { response?: { data?: { details?: unknown } } } | null)?.response?.data?.details
  if (!Array.isArray(details)) return []
  return details.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const entry = item as Record<string, unknown>
    const name = typeof entry.productName === 'string' ? entry.productName : typeof entry.productId === 'string' ? entry.productId : null
    const missing = entry.missingQuantity ?? entry.missing ?? entry.shortfall
    if (!name || (typeof missing !== 'number' && typeof missing !== 'string')) return []
    const lot = typeof entry.lotNumber === 'string' ? ` · lote ${entry.lotNumber}` : ''
    return [`${name}${lot}: ${Number(missing) === 1 ? 'falta' : 'faltan'} ${missing}`]
  })
}
