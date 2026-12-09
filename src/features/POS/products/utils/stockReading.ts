/**
 * Physical / reserved / available stock (handoff 70 §6, reserved-stock T1).
 *
 * - physical («en almacén») = `stockOnHand`
 * - reserved = `reserved.total` (= backorders + deferred sales)
 * - available = `quantity` / `availableToSell`: still the only figure that can be sold.
 *
 * The reading exists only when something is reserved; otherwise callers keep their plain figure. A
 * response from before handoff 70 (no `reserved` object) still reads its backorder reservation.
 */
export interface ReservedBreakdown {
  total: number
  backorders: number
  deferredSales: number
}

/** The stock fields a product, a variant or an inventory snapshot may carry. */
export interface StockFacts {
  stockOnHand?: number | null
  reservedForBackorders?: number | null
  reserved?: ReservedBreakdown | null
}

export interface StockReading {
  onHand: number
  available: number
  reserved: ReservedBreakdown
}

const count = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** A well-formed `reserved` object from the wire, or null. */
export function parseReservedBreakdown(value: unknown): ReservedBreakdown | null {
  if (!value || typeof value !== 'object') return null
  const { total, backorders, deferredSales } = value as Record<string, unknown>
  if (!count(total) || !count(backorders) || !count(deferredSales)) return null
  return { total, backorders, deferredSales }
}

export function readStock(available: number, facts: StockFacts | null | undefined): StockReading | null {
  if (!facts) return null
  const legacy = facts.reservedForBackorders
  const reserved =
    facts.reserved ?? (count(legacy) && legacy > 0 ? { total: legacy, backorders: legacy, deferredSales: 0 } : null)
  if (!reserved || reserved.total <= 0) return null
  const onHand = count(facts.stockOnHand) ? facts.stockOnHand : available + reserved.total
  return { onHand, available, reserved }
}

const figure = (value: number) => value.toLocaleString('es-MX')
const apartados = (value: number) => `${figure(value)} ${value === 1 ? 'apartado' : 'apartados'}`

/** «810 · 20 apartados». */
export function stockReadingText(reading: StockReading): string {
  return `${figure(reading.onHand)} · ${apartados(reading.reserved.total)}`
}

export function reservedUnitsText(reading: StockReading): string {
  return apartados(reading.reserved.total)
}

/** «15 en ventas por entregar · 5 en pedidos por reposición» (an empty part is skipped). */
export function reservedBreakdownText(reading: StockReading): string {
  const { deferredSales, backorders } = reading.reserved
  const parts: string[] = []
  if (deferredSales > 0) {
    parts.push(`${figure(deferredSales)} en ${deferredSales === 1 ? 'venta' : 'ventas'} por entregar`)
  }
  if (backorders > 0) {
    parts.push(`${figure(backorders)} en ${backorders === 1 ? 'pedido' : 'pedidos'} por reposición`)
  }
  return parts.join(' · ')
}

/** Every figure in words, for assistive tech. */
export function stockReadingLabel(reading: StockReading): string {
  return `${figure(reading.onHand)} en almacén, ${apartados(reading.reserved.total)}, ${figure(reading.available)} disponibles para vender`
}
