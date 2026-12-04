// T4j: «Con existencias» is `inStock=true` on GET /sales/pos-catalog (handoff 45);
// no client-side stock filter lives here any more.

/** Value of the «Todas las categorías» option in the «Categoría» combobox. */
export const ALL_CATEGORIES = '__all__'

/** How many categories are offered as one-tap chips beside «Categoría» (board 06). */
export const FREQUENT_CATEGORY_COUNT = 3

export function productCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'producto' : 'productos'}`
}
