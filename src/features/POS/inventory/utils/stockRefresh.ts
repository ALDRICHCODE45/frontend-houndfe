/**
 * Handoff 70 §9: after a delivery, a cancellation, a re-reservation or a sale of reserved stock the
 * reserved figure changes even when the available one does not. Every reading of stock is marked
 * stale: products (list, detail, variants), the inventory panel and kardex, and the POS catalog.
 * Only active queries refetch; the rest reload when they are next shown.
 */
import type { QueryClient } from '@tanstack/vue-query'

export function invalidateStockReadings(queryClient: QueryClient, tenantId: string): void {
  for (const queryKey of [
    ['products', tenantId],
    ['inventory-stock'],
    ['inventory-movements'],
    ['sales', tenantId, 'pos-catalog'],
  ]) {
    void queryClient.invalidateQueries({ queryKey })
  }
}
