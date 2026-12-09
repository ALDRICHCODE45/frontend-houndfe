import type { TransferLine, TransferScaleMismatch, TransferStockShortage } from '../interfaces/transfer.types'
import { countText, plural } from './plural'
import { isBulkLine, lineAmount } from './transfer-presentation'

export type TransferOperation = 'create' | 'update' | 'remove' | 'send' | 'cancel' | 'receive' | 'resolve' | 'settings' | 'read' | 'preview'

// Handoff 71 §9, one plain message per code (neutral Mexican Spanish, tú).
const copy: Record<string, string> = {
  MALFORMED: 'Algún dato no tiene el formato esperado. Revisa el traspaso e inténtalo de nuevo.',
  UNAUTHORIZED: 'La sesión dejó de estar disponible. Vuelve a iniciar sesión.',
  FORBIDDEN: 'No tienes permiso para realizar esta operación.',
  NOT_FOUND: 'Este traspaso no existe o es de otra sucursal. Si te pasaron el enlace, revisa que estés en la sucursal correcta.',
  TRANSFER_DESTINATION_INVALID: 'La sucursal destino no es válida: tiene que ser otra sucursal activa. Elige otra en «Envías a».',
  TRANSFER_LINE_DUPLICATE: 'Un producto está dos veces en el traspaso. Deja un solo renglón por producto y variante.',
  TRANSFER_QUANTITY_INVALID: 'Cada cantidad tiene que ser mayor que cero (al recibir, cero o más).',
  TRANSFER_DECIMAL_QUANTITY_UNSUPPORTED: 'Por ahora los traspasos solo admiten cantidades enteras.',
  TRANSFER_VARIANT_REQUIRED: 'Un producto con variantes necesita su variante. Elígela en ese renglón.',
  TRANSFER_PRODUCT_NOT_STOCKED: 'Un producto no lleva control de stock (o es un servicio) y no se puede traspasar. Quítalo del traspaso.',
  LOTS_NOT_ENABLED: 'Ese producto no maneja lotes elegidos a mano. Quita los lotes del renglón.',
  LOTS_QUANTITY_MISMATCH: 'La suma de los lotes tiene que ser igual a la cantidad del renglón.',
  TRANSFER_CANCEL_REASON_REQUIRED: 'Para cancelar un envío escribe el motivo.',
  TRANSFER_NOT_SOURCE: 'Solo la sucursal que envía puede editar, enviar, cancelar o resolver este traspaso. Cambia a esa sucursal para hacerlo.',
  TRANSFER_NOT_DESTINATION: 'Solo la sucursal que recibe puede ver la propuesta y recibir este traspaso. Cambia a esa sucursal para hacerlo.',
  TRANSFER_LINE_NOT_FOUND: 'Los productos del traspaso cambiaron. Cierra y vuelve a abrir el traspaso para recibirlo.',
  TRANSFER_SURPLUS_NOTE_REQUIRED: 'Si llegó más de lo enviado, escribe la nota del sobrante en ese renglón.',
  TRANSFER_DESTINATION_REQUIRED: 'Esta sucursal pide elegir dónde se guarda cada producto. Elige «Usar el que ya tienes», «Crear copia» u «Otro producto» en los renglones marcados.',
  TRANSFER_DESTINATION_PRODUCT_INVALID: 'Un producto elegido para guardar ya no sirve (está archivado, no lleva stock o le falta la variante), o la propuesta cambió. Vuelve a abrir el traspaso y elige otro.',
  TRANSFER_LOT_EXPIRED: 'Un lote elegido ya caducó y no puede salir. Quita ese lote del renglón.',
  TRANSFER_INSUFFICIENT_STOCK: 'No alcanza el stock disponible para enviar. Corrige las cantidades marcadas y vuelve a enviar; no salió nada.',
  TRANSFER_STATE_CONFLICT: 'El traspaso cambió de estado y esta acción ya no aplica. Ya se cargó su estado actual.',
  TRANSFER_NO_SHORTAGE: 'Ese faltante ya se resolvió. Ya se cargó el estado actual del traspaso.',
  TRANSFER_COPY_FAILED: 'No se pudo crear la copia de un producto en esta sucursal: sus datos no son válidos aquí. Elige «Otro producto» para guardarlo en uno que ya tengas. No se recibió nada.',
  TRANSFER_ALREADY_RECEIVED: 'El traspaso ya se recibió y no se puede cancelar. Si faltó algo, resuélvelo como faltante.',
  FOLIO_NUMBER_IN_USE: 'Con ese prefijo y número se volvería a emitir un folio que ya existe. Elige un número mayor o cambia el prefijo.',
  VERSION_CONFLICT: 'El traspaso cambió en otra sesión. Ya se cargó su versión actual; revísala antes de continuar.',
  IDEMPOTENCY_KEY_REUSED: 'Este intento ya se registró con otros datos. Vuelve a abrir el traspaso antes de intentarlo de nuevo.',
  IDEMPOTENCY_KEY_IN_FLIGHT: 'El intento sigue en proceso. Espera un momento y reintenta.',
  // Handoff 73 §10.2 / §12.13: the destination product (or the one sharing the copy's code) has another scale.
  TRANSFER_SCALE_MISMATCH: 'Un producto de esta sucursal se maneja con otra unidad (a granel contra piezas) y no puede recibir uno de los renglones. Revisa dónde se guarda cada producto a granel y elige otro con «Elegir otro producto», o pide que conviertan el producto. No se recibió nada.',
}
export const TRANSFER_ERROR_CODES = Object.keys(copy)

/** Codes whose copy says the current state was loaded again: the panel refetches on them (verify M1). */
export const RELOAD_CODES = new Set(['TRANSFER_STATE_CONFLICT', 'TRANSFER_NO_SHORTAGE', 'VERSION_CONFLICT', 'TRANSFER_ALREADY_RECEIVED', 'TRANSFER_LINE_NOT_FOUND'])

export const errorCodeOf = (error: unknown): string | undefined =>
  (error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error

const UNCERTAIN: Partial<Record<TransferOperation, string>> = {
  send: 'El resultado no está confirmado. Reintenta: el stock no se descontará dos veces.',
  receive: 'El resultado no está confirmado. Reintenta: el stock no entrará dos veces.',
  create: 'El resultado no está confirmado. Reintenta: no se duplicará el borrador.',
}

export function transferCommandMessage(error: unknown, uncertain: boolean, operation: TransferOperation): string {
  if (uncertain) return UNCERTAIN[operation] ?? 'El resultado no está confirmado. Reintenta: no se repetirá la operación.'
  if (!error) return ''
  const code = errorCodeOf(error)
  if (code === 'VERSION_CONFLICT' && operation === 'settings') return 'La configuración cambió en otra sesión. Ya se cargó su versión actual; revísala y vuelve a guardar.'
  if (code === 'FOLIO_NUMBER_IN_USE' && operation === 'create') return 'El folio que tocaba ya existe. Pide a quien administra la configuración de traspasos que corrija la numeración; no se guardó nada.'
  // §3.1: on a draft command NOT_FOUND is a product, variant or lot of the source, not the transfer.
  if (code === 'NOT_FOUND' && (operation === 'create' || operation === 'update' || operation === 'send')) return 'Un producto, variante o lote del traspaso ya no existe en esta sucursal. Quítalo del traspaso o vuelve a agregarlo.'
  if (code === 'TRANSFER_STATE_CONFLICT' && operation === 'preview') return 'Este traspaso ya no está por recibir: se recibió o se canceló. Ya se cargó su estado actual.'
  // §10.3: an empty reason to resolve is MALFORMED (no code of its own).
  if (code === 'MALFORMED' && operation === 'resolve') return 'Escribe el motivo para resolver el faltante.'
  // §10.2: at send time it means the product changed scale since the draft (the conversion should have been blocked).
  if (code === 'TRANSFER_SCALE_MISMATCH' && operation !== 'receive') return 'Un producto del traspaso cambió de unidad (a granel o a piezas) desde que se armó el borrador. Quítalo y vuelve a agregarlo con la cantidad en su unidad nueva.'
  return code && Object.prototype.hasOwnProperty.call(copy, code) ? copy[code]! : 'No se pudo completar la operación.'
}

// `available` is base units (grams on a bulk line); `availableText` is how it reads («0.500 kg», «3»).
export interface ShortageNotice { lineId: string; text: string; available: number; availableText: string }

// §3.2: TRANSFER_INSUFFICIENT_STOCK lists every short line; the transfer's own lines name products and lots.
type NamedLine = Pick<TransferLine, 'id' | 'productName' | 'variantName' | 'sentLots'> & Partial<Pick<TransferLine, 'quantityScale' | 'displayUnit' | 'unit'>> & { lots?: { lotId: string; lotNumber: string }[] }
export function insufficientStockDetail(error: unknown, lines: readonly NamedLine[]): ShortageNotice[] {
  if (errorCodeOf(error) !== 'TRANSFER_INSUFFICIENT_STOCK') return []
  const shortages = (error as { response?: { data?: { details?: { shortages?: unknown } } } }).response?.data?.details?.shortages
  if (!Array.isArray(shortages)) return []
  return shortages.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const entry = item as Partial<TransferStockShortage>
    if (typeof entry.lineId !== 'string' || typeof entry.required !== 'number' || typeof entry.available !== 'number') return []
    const line = lines.find(candidate => candidate.id === entry.lineId)
    const name = line ? [line.productName, line.variantName].filter(Boolean).join(' · ') : 'Producto del traspaso'
    const lot = entry.lotId ? [...(line?.sentLots ?? []), ...(line?.lots ?? [])].find(candidate => candidate.lotId === entry.lotId)?.lotNumber : undefined
    // §3.2: the server texts and unit win; without them (older backend) a bulk line uses the shared helper.
    if (typeof entry.requiredDisplay === 'string' && typeof entry.availableDisplay === 'string') {
      const text = (display: string) => entry.displayUnit ? `${display} ${entry.displayUnit}` : display
      const availableWord = entry.displayUnit ? 'disponibles' : plural(entry.available, 'disponible', 'disponibles')
      return [{ lineId: entry.lineId, text: `${name}${lot ? ` · lote ${lot}` : ''}: envías ${text(entry.requiredDisplay)} y hay ${text(entry.availableDisplay)} ${availableWord}`, available: entry.available, availableText: text(entry.availableDisplay) }]
    }
    const scaled = line && isBulkLine({ quantityScale: line.quantityScale, displayUnit: line.displayUnit, unit: line.unit ?? null })
    const amount = (value: number) => scaled ? lineAmount({ quantityScale: line!.quantityScale, displayUnit: line!.displayUnit, unit: line!.unit ?? null }, value) : String(value)
    const available = scaled ? `${amount(entry.available)} ${plural(2, 'disponible', 'disponibles')}` : countText(entry.available, 'disponible', 'disponibles')
    return [{ lineId: entry.lineId, text: `${name}${lot ? ` · lote ${lot}` : ''}: envías ${amount(entry.required)} y hay ${available}`, available: entry.available, availableText: amount(entry.available) }]
  })
}

/**
 * §9 / handoff 73 §10.2: the lines TRANSFER_SCALE_MISMATCH names (every failing line, on send and on receive), so the
 * screen marks exactly those rows. Malformed entries are skipped; any other error gives [].
 */
export function scaleMismatchDetail(error: unknown): TransferScaleMismatch[] {
  if (errorCodeOf(error) !== 'TRANSFER_SCALE_MISMATCH') return []
  const mismatches = (error as { response?: { data?: { details?: { mismatches?: unknown } } } }).response?.data?.details?.mismatches
  if (!Array.isArray(mismatches)) return []
  return mismatches.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const entry = item as Partial<TransferScaleMismatch>
    if (typeof entry.lineId !== 'string' || typeof entry.quantityScale !== 'number' || typeof entry.productQuantityScale !== 'number') return []
    return [{ lineId: entry.lineId, productId: entry.productId ?? '', variantId: entry.variantId ?? null, destinationProductId: entry.destinationProductId ?? null, quantityScale: entry.quantityScale, productQuantityScale: entry.productQuantityScale }]
  })
}
