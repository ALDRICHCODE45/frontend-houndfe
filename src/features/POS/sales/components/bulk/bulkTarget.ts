import type { BulkDisplayUnit, ProductPresentation } from '@/features/POS/products/interfaces/bulk.types'

/**
 * bulk-selling T2: the bulk product (or variant) the cashier is adding. Built from the POS catalog
 * card (or the POS product detail after a scan) — `priceCents` is the PUBLICO price per kg / l.
 */
export interface BulkAddTarget {
  productId: string
  variantId: string | null
  productName: string
  variantName: string | null
  displayUnit: BulkDisplayUnit
  priceCents: number | null
  imageUrl?: string | null
  /** Handoff 73 §5.1: the product's active presentations from the POS catalog (read:Sale). */
  presentations?: readonly ProductPresentation[]
}

/** A bulk card of GET /sales/pos-catalog (or its detail): `soldInBulk` with a display unit. */
export function bulkTargetOf(
  item: {
    id: string
    name: string
    soldInBulk?: boolean
    displayUnit?: BulkDisplayUnit | null
    price: { priceCents: number } | null
    mainImage?: string | null
    variants?: readonly { id: string; name: string; price: { priceCents: number } | null; mainImage?: string | null }[]
    presentations?: readonly ProductPresentation[] | null
  },
  variantId: string | null = null,
): BulkAddTarget | null {
  if (!item.soldInBulk) return null
  const variant = variantId ? item.variants?.find((v) => v.id === variantId) : undefined
  return {
    productId: item.id,
    variantId,
    productName: item.name,
    variantName: variant?.name ?? null,
    displayUnit: item.displayUnit ?? 'kg',
    priceCents: variant?.price?.priceCents ?? item.price?.priceCents ?? null,
    imageUrl: variant?.mainImage ?? item.mainImage ?? null,
    presentations: item.presentations ?? [],
  }
}
