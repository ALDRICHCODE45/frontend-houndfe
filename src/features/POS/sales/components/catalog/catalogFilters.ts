import type { PosCatalogItem } from '../../interfaces/sale.types'

/**
 * T4e S3 «Con existencias»: the catalog API has no stock filter, so the panel
 * filters the page it already loaded (no new query param, no second request).
 *
 * Same facts as the card's stock line (ProductSearchResultItem): products that
 * do not track stock are always sellable; otherwise the product stock, or the
 * sum of its variants' stock when the product row carries none.
 */
export function isInStock(item: PosCatalogItem): boolean {
  if (!item.useStock) return true
  if (item.stock) return item.stock.quantity > 0
  const variantStocks = item.variants
    .map((variant) => variant.stock)
    .filter((stock): stock is NonNullable<typeof stock> => stock != null)
  // No stock facts at all: nothing says it is out, keep it visible.
  if (variantStocks.length === 0) return true
  return variantStocks.reduce((sum, stock) => sum + stock.quantity, 0) > 0
}

export function filterInStock(items: readonly PosCatalogItem[], inStockOnly: boolean): PosCatalogItem[] {
  return inStockOnly ? items.filter(isInStock) : [...items]
}

/** Value of the «Todas las categorías» option in the «Categoría» combobox. */
export const ALL_CATEGORIES = '__all__'

/** How many categories are offered as one-tap chips beside «Categoría» (board 06). */
export const FREQUENT_CATEGORY_COUNT = 3

export function productCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'producto' : 'productos'}`
}
