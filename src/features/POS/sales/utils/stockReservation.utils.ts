import type { Sale, SaleItem } from '../interfaces/sale.types'
import { reservedForDeferredSaleMessage } from './saleStock.utils'
import { lineStockUnit } from './bulkLine.utils'
import { quantityText } from '@/features/POS/products/utils/bulk'

/**
 * Restock backorders: some units are held for «pedidos por reposición». The wording never says «sin stock»:
 * the stock exists, the counter just cannot sell the held part.
 */

const unitsApartadas = (reserved: number): string =>
  `${reserved} ${reserved === 1 ? 'unidad apartada' : 'unidades apartadas'}`

/** Add-item / quantity notice (non-blocking). Handoff 73: a bulk line's figures read kg. */
export function reservedForBackorderWarningMessage(
  available: number,
  reserved: number,
  bulk: ReturnType<typeof lineStockUnit> = null,
): string {
  if (bulk) {
    const kg = (value: number) => quantityText({ value, scale: bulk.scale, unit: bulk.unit })
    return `Hay ${kg(reserved)} apartados para pedidos por reposición; solo puedes vender ${kg(available)}.`
  }
  return `Hay ${unitsApartadas(reserved)} para pedidos por reposición; solo puedes vender ${available}.`
}

/** Charge 409: the sale stays DRAFT, so tell the cashier what to do next. */
export function reservedForBackorderChargeMessage(
  available: number | undefined,
  reserved: number | undefined,
): string {
  const next = 'La venta sigue abierta: ajusta las cantidades para cobrar.'
  if (typeof available !== 'number' || typeof reserved !== 'number') {
    return `Hay unidades apartadas para pedidos por reposición. ${next}`
  }
  return `${reservedForBackorderWarningMessage(available, reserved)} ${next}`
}

interface StockWarningOfLine {
  item: SaleItem
  available: number
  reserved: number
}

/** The warnings carried by the touched line(s) of an add-item / PATCH response. */
export function stockWarningsOf(sale: Sale): StockWarningOfLine[] {
  return sale.items.flatMap((item) =>
    item.stockWarning?.code === 'STOCK_RESERVED_FOR_BACKORDER'
      ? [{ item, available: item.stockWarning.available, reserved: item.stockWarning.reserved }]
      : [],
  )
}

/**
 * Handoff 70 §8.1: every notice of the touched line(s), backorders and deferred sales alike. The
 * line was saved; whether the deferred-sale units can be sold is decided at the charge (policy).
 */
export function stockWarningNoticesOf(sale: Sale): Array<{ title: string; description: string }> {
  return sale.items.flatMap((item) => {
    const warning = item.stockWarning
    if (warning?.code === 'STOCK_RESERVED_FOR_BACKORDER') {
      return [{
        title: 'Unidades apartadas',
        description: reservedForBackorderWarningMessage(warning.available, warning.reserved, lineStockUnit(item)),
      }]
    }
    if (warning?.code === 'STOCK_RESERVED_FOR_DEFERRED_SALE') {
      return [{
        title: 'Apartado para ventas por entregar',
        description: `${reservedForDeferredSaleMessage(warning, lineStockUnit(item))} Al cobrar se revisará si se pueden vender.`,
      }]
    }
    return []
  })
}

/** The warning lives only in that response: cached drafts never keep it. Same object when nothing to strip. */
export function withoutStockWarnings(sale: Sale): Sale {
  if (!sale.items.some((item) => 'stockWarning' in item)) return sale
  return {
    ...sale,
    items: sale.items.map((item) => {
      const { stockWarning: _stockWarning, ...rest } = item
      return rest
    }),
  }
}
