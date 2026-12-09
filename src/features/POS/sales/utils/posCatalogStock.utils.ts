/**
 * Live audit H1 (handoff 70 §2, §8.1): what the POS catalog says about a product's stock and whether
 * its card can add it. Units held by DEFERRED sales can be sold with a manager PIN when the branch is
 * in `ALLOW_WITH_PIN`: POST /sales/drafts/:id/items accepts the line with a non-blocking
 * `stockWarning` and the charge asks for the PIN (409 → `reservedStockApproval`). Under `BLOCK` the
 * charge would refuse it, so the card stays sold out. Units held for restock backorders never open.
 */
import type { ReservedStockPolicy } from '@/features/system/pos-settings/interfaces/pos-settings.types'
import { quantityText } from '@/features/POS/products/utils/bulk'
import { posReservedStockText, type PosBulkUnit } from './posStockText'

export interface CatalogStockFacts {
  quantity: number
  minQuantity: number
  reservedForBackorders?: number
  reserved?: { total: number; backorders: number; deferredSales: number }
  /** Handoff 73 §5: ready texts of a bulk product's stock («12.400»). */
  quantityDisplay?: string
  availableToSellDisplay?: string
}

export interface CatalogStockReading {
  label: string
  tone: 'ok' | 'low' | 'reserved'
  soldOut: boolean
  /** Why a product with nothing available still shows (or stays blocked); `null` otherwise. */
  note: string | null
}

const NOTES: Record<ReservedStockPolicy | 'UNKNOWN', string> = {
  ALLOW_WITH_PIN: 'Apartado · se pide PIN al cobrar',
  BLOCK: 'Apartado para ventas por entregar',
  UNKNOWN: 'Apartado · se revisa al cobrar',
}

export function reservedUnitsOf(stock: CatalogStockFacts): { deferred: number; backorders: number } {
  return {
    deferred: stock.reserved?.deferredSales ?? 0,
    backorders: stock.reserved?.backorders ?? stock.reservedForBackorders ?? 0,
  }
}

/**
 * bulk-selling × live audit H1: `bulk` only changes how the figures are WRITTEN («12.400 kg», server
 * text first, else the shared scale helper); the policy decision (sold out, PIN note) always runs on
 * the base-unit numbers, so a bulk product follows the same deferred-sale rule as any other.
 */
export function catalogStockReading(
  stock: CatalogStockFacts,
  hasVariants: boolean,
  policy: ReservedStockPolicy | null,
  bulk: PosBulkUnit | null = null,
): CatalogStockReading {
  const { quantity, minQuantity } = stock
  const { deferred, backorders } = reservedUnitsOf(stock)
  const reserved = deferred + backorders
  const nothingAvailable = !hasVariants && quantity <= 0
  const sellableWithPin = deferred > 0 && policy !== 'BLOCK'
  const soldOut = nothingAvailable && !sellableWithPin
  const note = nothingAvailable && deferred > 0 ? NOTES[policy ?? 'UNKNOWN'] : null
  if (reserved > 0) {
    const label = bulk ? posReservedStockText(stock, reserved, bulk) : `Disponible ${quantity} · Apartado ${reserved}`
    return { label, tone: 'reserved', soldOut, note }
  }
  if (nothingAvailable) return { label: 'Agotado', tone: 'low', soldOut, note }
  const units = bulk
    ? `${quantityText({ value: quantity, display: stock.availableToSellDisplay ?? stock.quantityDisplay, scale: bulk.scale, unit: bulk.unit })} disponibles`
    : `${quantity} ${quantity === 1 ? 'disponible' : 'disponibles'}`
  return quantity <= minQuantity
    ? { label: `Solo ${units}`, tone: 'low', soldOut, note }
    : { label: units, tone: 'ok', soldOut, note }
}
