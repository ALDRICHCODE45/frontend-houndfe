import type { GlobalPriceList } from '@/features/POS/products/interfaces/product.types'

/**
 * bulk-selling T5 (S7, handoff 73 §4.2, §9.3): the name of a sale's or quotation's list when it is
 * not PUBLICO, or null when it is (no list, or the default list). The POS catalog and the search
 * only know PUBLICO prices; with another list a pack without a fixed price is charged at that
 * list, so those screens say so instead of showing the PUBLICO figure as the price.
 */
/** The sale's list when its name is not loaded yet; it already reads as a phrase. */
export const SALE_PRICE_LIST_FALLBACK = 'la lista de la venta'

export function nonPublicPriceListName(
  globalPriceListId: string | null | undefined,
  lists: readonly Pick<GlobalPriceList, 'id' | 'name' | 'isDefault'>[] | null | undefined,
): string | null {
  if (!globalPriceListId) return null
  const list = (lists ?? []).find((entry) => entry.id === globalPriceListId)
  if (list?.isDefault) return null
  return list?.name ?? SALE_PRICE_LIST_FALLBACK
}
