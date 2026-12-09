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
import type { BulkDisplayUnit } from '../interfaces/bulk.types'
import { quantityText } from './bulk'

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
  /** Handoff 73 §5: bulk products carry their scale, unit and ready texts. */
  soldInBulk?: boolean | null
  quantityScale?: number | null
  displayUnit?: BulkDisplayUnit | null
  stockOnHandDisplay?: string | null
  availableToSellDisplay?: string | null
  reservedTotalDisplay?: string | null
}

/** Handoff 73 §5: how to write the figures of a bulk reading (added only for bulk products). */
export interface BulkReadingUnit {
  unit: BulkDisplayUnit
  scale: number
  onHandText?: string
  availableText?: string
  reservedText?: string
}

export interface StockReading {
  onHand: number
  available: number
  reserved: ReservedBreakdown
  bulk?: BulkReadingUnit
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
  const bulk = bulkUnitOfFacts(facts)
  return bulk ? { onHand, available, reserved, bulk } : { onHand, available, reserved }
}

function bulkUnitOfFacts(facts: StockFacts): BulkReadingUnit | null {
  if (!facts.displayUnit || !count(facts.quantityScale) || facts.quantityScale <= 1) return null
  const unit: BulkReadingUnit = { unit: facts.displayUnit, scale: facts.quantityScale }
  if (facts.stockOnHandDisplay) unit.onHandText = facts.stockOnHandDisplay
  if (facts.availableToSellDisplay) unit.availableText = facts.availableToSellDisplay
  if (facts.reservedTotalDisplay) unit.reservedText = facts.reservedTotalDisplay
  return unit
}

const TEXT_KEY = { onHand: 'onHandText', available: 'availableText', reserved: 'reservedText' } as const

/** One figure of a reading: «810» for units; «12.400 kg» for bulk (server text, else the scale helper). */
export function readingFigure(reading: StockReading, which: 'onHand' | 'available' | 'reserved'): string {
  const value = which === 'reserved' ? reading.reserved.total : reading[which]
  const bulk = reading.bulk
  if (!bulk) return figure(value)
  return quantityText({ value, display: bulk[TEXT_KEY[which]], scale: bulk.scale, unit: bulk.unit })
}

function bulkFigure(reading: StockReading, value: number): string {
  return reading.bulk ? quantityText({ value, scale: reading.bulk.scale, unit: reading.bulk.unit }) : figure(value)
}

const figure = (value: number) => value.toLocaleString('es-MX')
const apartados = (value: number) => `${figure(value)} ${value === 1 ? 'apartado' : 'apartados'}`
const reservedWords = (reading: StockReading) =>
  reading.bulk ? `${readingFigure(reading, 'reserved')} apartados` : apartados(reading.reserved.total)

/** «810 · 20 apartados»; «12.800 kg · 0.400 kg apartados» for bulk. */
export function stockReadingText(reading: StockReading): string {
  return `${readingFigure(reading, 'onHand')} · ${reservedWords(reading)}`
}

export function reservedUnitsText(reading: StockReading): string {
  return reservedWords(reading)
}

/** «15 en ventas por entregar · 5 en pedidos por reposición» (an empty part is skipped). */
export function reservedBreakdownText(reading: StockReading): string {
  const { deferredSales, backorders } = reading.reserved
  const parts: string[] = []
  if (deferredSales > 0) {
    parts.push(`${bulkFigure(reading, deferredSales)} en ${deferredSales === 1 || reading.bulk ? 'venta' : 'ventas'} por entregar`)
  }
  if (backorders > 0) {
    parts.push(`${bulkFigure(reading, backorders)} en ${backorders === 1 || reading.bulk ? 'pedido' : 'pedidos'} por reposición`)
  }
  return parts.join(' · ')
}

/** Every figure in words, for assistive tech. */
export function stockReadingLabel(reading: StockReading): string {
  return `${readingFigure(reading, 'onHand')} en almacén, ${reservedWords(reading)}, ${readingFigure(reading, 'available')} disponibles para vender`
}
