/**
 * Stock of a sale (handoff 70 §3, §8, reserved-stock T1/T2).
 *
 * - `stockMode: AT_DELIVERY`: the charge reserved the stock and the delivery deducts it.
 * - `items[].reservedQuantity`: units the line holds; `items[].stockShortageQuantity`: units another
 *   sale took with a manager PIN, still missing («Falta stock»).
 * - `409 STOCK_RESERVED_FOR_DEFERRED_SALE` on the counter charge, `409 SALE_STOCK_SHORTAGE` when a sale
 *   with a shortage is delivered or re-reserved.
 *
 * Raw codes never reach the screen.
 */
import type { SaleStockMode } from '../interfaces/sale.types'
import { lineStockFigure, lineStockUnit, type BulkLineFields } from './bulkLine.utils'
import { quantityText } from '@/features/POS/products/utils/bulk'

type Envelope = Record<string, unknown>

function responseData(error: unknown): { status: number | null; data: Envelope } | null {
  if (!error || typeof error !== 'object') return null
  const response = (error as { response?: { status?: unknown; data?: unknown } }).response
  const data = response?.data
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  return { status: typeof response?.status === 'number' ? response.status : null, data: data as Envelope }
}

const count = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const units = (value: number) => `${value} ${value === 1 ? 'unidad' : 'unidades'}`

// ─── Sale detail ────────────────────────────────────────────────────────────────

/** Header note of a sale that reserved at the charge. */
export function stockModeNote(mode: SaleStockMode | null | undefined): string | null {
  return mode === 'AT_DELIVERY' ? 'Descuenta al entregar' : null
}

export interface LineStockNote {
  text: string
  /** Units still missing (0 = none): the caller tones the note as a warning. */
  shortage: number
}

/**
 * «Apartado: 1 · Falta: 2» for a line; null when it holds nothing and misses nothing. Handoff 73 §9.2:
 * a bulk line's figures are base unit: «Apartado: 0.400 kg» (server text, else the shared helper).
 */
export function lineStockNote(
  item: {
    reservedQuantity?: number | null
    stockShortageQuantity?: number | null
    reservedQuantityDisplay?: string | null
    stockShortageQuantityDisplay?: string | null
  } & Partial<Pick<BulkLineFields, 'quantityScale' | 'displayUnit' | 'presentation'>>,
): LineStockNote | null {
  const reserved = count(item.reservedQuantity) && item.reservedQuantity > 0 ? item.reservedQuantity : 0
  const shortage = count(item.stockShortageQuantity) && item.stockShortageQuantity > 0 ? item.stockShortageQuantity : 0
  if (!reserved && !shortage) return null
  const figure = (value: number, display?: string | null) => lineStockFigure(item, value, display) ?? String(value)
  const parts = [
    reserved ? `Apartado: ${figure(reserved, item.reservedQuantityDisplay)}` : null,
    shortage ? `Falta: ${figure(shortage, item.stockShortageQuantityDisplay)}` : null,
  ].filter(Boolean)
  return { text: parts.join(' · '), shortage }
}

// ─── Charge: 409 STOCK_RESERVED_FOR_DEFERRED_SALE (§8.1) ─────────────────────────

export interface ReservedForDeferredSale {
  available: number
  reservedForDeferredSales: number
  /** The branch is on ALLOW_WITH_PIN: the charge may be re-sent with a manager's approval. */
  pinOverrideAllowed: boolean
}

export function readReservedForDeferredSale(error: unknown): ReservedForDeferredSale | null {
  const response = responseData(error)
  if (!response || response.data.error !== 'STOCK_RESERVED_FOR_DEFERRED_SALE') return null
  const { available, reservedForDeferredSales, pinOverrideAllowed } = response.data
  return {
    available: count(available) ? available : 0,
    reservedForDeferredSales: count(reservedForDeferredSales) ? reservedForDeferredSales : 0,
    pinOverrideAllowed: pinOverrideAllowed === true,
  }
}

/**
 * «Solo hay 2 disponibles; 8 están apartados para ventas por entregar.» Handoff 73: with a bulk unit
 * the figures read kg («Solo hay 1.200 kg disponibles; 0.400 kg están apartados …»).
 */
export function reservedForDeferredSaleMessage(
  figures: { available: number; reservedForDeferredSales: number },
  bulk: ReturnType<typeof lineStockUnit> = null,
): string {
  const { available, reservedForDeferredSales: reserved } = figures
  if (bulk) {
    const kg = (value: number) => quantityText({ value, scale: bulk.scale, unit: bulk.unit })
    return `Solo hay ${kg(available)} disponibles; ${kg(reserved)} están apartados para ventas por entregar.`
  }
  const sellable = `Solo hay ${available} ${available === 1 ? 'disponible' : 'disponibles'}`
  const held = `${reserved} ${reserved === 1 ? 'está apartado' : 'están apartados'} para ventas por entregar`
  return `${sellable}; ${held}.`
}

export const RESERVED_STOCK_BLOCKED_HINT =
  'La venta sigue abierta: ajusta las cantidades para cobrar. Esta sucursal no permite vender stock apartado.'

export const RESERVED_STOCK_APPROVED_MESSAGE =
  'Se vendió stock apartado. La venta por entregar de la que se tomó quedó con faltante de stock.'

// ─── 409 SALE_STOCK_SHORTAGE (§8.4, §8.5) ────────────────────────────────────────

export interface StockShortageDetail {
  productId: string
  variantId: string | null
  missing: number
  available: number
}

function toDetail(row: unknown): StockShortageDetail | null {
  if (!row || typeof row !== 'object') return null
  const { productId, variantId, missing, available } = row as Envelope
  if (typeof productId !== 'string' || !count(missing) || !count(available)) return null
  return { productId, variantId: typeof variantId === 'string' ? variantId : null, missing, available }
}

/** The details of a `409 SALE_STOCK_SHORTAGE` (from `code` or `error`), or null for anything else. */
export function readStockShortage(error: unknown): StockShortageDetail[] | null {
  const response = responseData(error)
  if (!response) return null
  if (response.data.code !== 'SALE_STOCK_SHORTAGE' && response.data.error !== 'SALE_STOCK_SHORTAGE') return null
  const details = response.data.details
  return Array.isArray(details) ? details.map(toDetail).filter((row): row is StockShortageDetail => row !== null) : []
}

export type ShortageNameResolver = (detail: StockShortageDetail) => string | null

/**
 * «No se puede entregar: faltan 2 de Croquetas 20 kg (disponibles: 0).» The details carry ids only:
 * the caller names the product when it can (`resolveName`).
 */
export function stockShortageMessage(
  details: readonly StockShortageDetail[],
  resolveName?: ShortageNameResolver,
  lead = 'No se puede entregar',
): string {
  if (details.length === 0) return `${lead}: no hay stock disponible suficiente.`
  const parts = details.map((detail, index) => {
    const name = resolveName?.(detail)
    const verb = detail.missing === 1 ? 'falta' : 'faltan'
    const what = name ? `${detail.missing} de ${name}` : `${units(detail.missing)} de ${index === 0 ? 'un' : 'otro'} producto`
    return `${verb} ${what} (disponibles: ${detail.available})`
  })
  return `${lead}: ${parts.join('; ')}.`
}

/**
 * Names a shortage detail from a sale's lines when the match is certain: the sale detail lines carry
 * no product id, so only a single shortage line with a single detail is named.
 */
/** What a shortage message needs from a sale line. */
export interface ShortageLine {
  productName: string
  variantName?: string | null
  stockShortageQuantity?: number | null
}

export function shortageNameFromLines(
  items: ReadonlyArray<ShortageLine>,
  details: readonly StockShortageDetail[],
): ShortageNameResolver | undefined {
  const short = items.filter((item) => (item.stockShortageQuantity ?? 0) > 0)
  if (short.length !== 1 || details.length !== 1) return undefined
  const line = short[0]!
  const name = line.variantName ? `${line.productName} · ${line.variantName}` : line.productName
  return () => name
}
