/**
 * bulk-selling verify item 1: a product that becomes bulk (or goes back to units) must not be sold
 * from a stale «is it bulk?» answer. The conversion announces itself here; the POS lookup listens and
 * drops what it remembered about the product. In-app only (other tabs rely on the lookup TTL).
 */
type Listener = (productId: string) => void

const listeners = new Set<Listener>()

export function onBulkConverted(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function notifyBulkConverted(productId: string): void {
  for (const listener of listeners) listener(productId)
}
