/**
 * bulk-selling (handoff 73 §5): stock texts of the POS catalog for a bulk product — card, detail and
 * variant picker. The server's `*Display` text wins; a figure without one (a reserved count, a sum of
 * variants) goes through the one shared scale helper (`quantityText` → `scaledQuantityText`).
 */
import { reservedStockText } from '@/core/shared/components/ReservedStockLabel.vue'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import { quantityText } from '@/features/POS/products/utils/bulk'

export interface PosBulkUnit {
  unit: BulkDisplayUnit
  scale: number
}

/** The scale and unit of a bulk POS product (scale 1000 when an older payload omits it), else null. */
export function posBulkUnitOf(item: {
  soldInBulk?: boolean | null
  quantityScale?: number | null
  displayUnit?: BulkDisplayUnit | null
}): PosBulkUnit | null {
  if (!item.soldInBulk || !item.displayUnit) return null
  return { unit: item.displayUnit, scale: item.quantityScale && item.quantityScale > 1 ? item.quantityScale : 1000 }
}

/** «12.400 kg» for a bulk stock; null for a normal one (the caller keeps its own units text). */
export function posStockQuantityText(
  stock: { quantity: number; quantityDisplay?: string | null },
  bulk: PosBulkUnit | null,
): string | null {
  if (!bulk) return null
  return quantityText({ value: stock.quantity, display: stock.quantityDisplay, scale: bulk.scale, unit: bulk.unit })
}

/** «Disponible 12.400 kg · Apartado 0.400 kg» for bulk; the shared units text otherwise. */
export function posReservedStockText(
  stock: { quantity: number; availableToSellDisplay?: string | null; quantityDisplay?: string | null },
  reserved: number,
  bulk: PosBulkUnit | null,
): string {
  if (!bulk) return reservedStockText(stock.quantity, reserved)
  const available = quantityText({
    value: stock.quantity,
    display: stock.availableToSellDisplay ?? stock.quantityDisplay,
    scale: bulk.scale,
    unit: bulk.unit,
  })
  const held = quantityText({ value: reserved, scale: bulk.scale, unit: bulk.unit })
  return `Disponible ${available} · Apartado ${held}`
}
