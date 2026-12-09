import { onBeforeUnmount, reactive, watch } from 'vue'
import type { CatalogCost } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import { purchaseOrdersApi } from '@/features/procurement/purchase-orders/api/purchase-orders.api'
import type { ReceiptLineBuffer } from '../utils/receipt-form'

/**
 * The catalog's current cost of every product on the receipt (D30 GET current-cost), to show how this delivery moves
 * it. A read only: a failed answer just shows no comparison. `onLoaded` lets the form propose the cost of a product
 * added outside the order (D30), never over a typed one. Absent key = not read yet; null = the catalog has none.
 */
export function useReceiptCatalogCosts(lines: () => readonly ReceiptLineBuffer[], onLoaded: (key: string, productId: string, cost: CatalogCost | null) => void) {
  const costs = reactive(new Map<string, CatalogCost | null>())
  const requested = new Map<string, string>()
  const requests = new Map<string, AbortController>()
  async function load(key: string, productId: string, variantId: string | null) {
    requests.get(key)?.abort()
    const controller = new AbortController()
    requests.set(key, controller)
    try {
      const cost = await purchaseOrdersApi.currentCost(productId, variantId, controller.signal)
      if (controller.signal.aborted) return
      costs.set(key, cost ?? null)
      onLoaded(key, productId, cost ?? null)
    } catch { /* a courtesy: without it the row only shows this delivery's cost */ } finally {
      if (requests.get(key) === controller) requests.delete(key)
    }
  }
  watch(() => lines().map(line => [line.key, line.productId, line.variantId] as const), current => {
    const keys = new Set(current.map(([key]) => key))
    for (const [key] of requested) if (!keys.has(key)) { requests.get(key)?.abort(); requested.delete(key); costs.delete(key) }
    for (const [key, productId, variantId] of current) {
      const signature = `${productId}|${variantId}`
      if (!productId || requested.get(key) === signature) continue
      requested.set(key, signature)
      costs.delete(key)
      void load(key, productId, variantId)
    }
  }, { immediate: true })
  onBeforeUnmount(() => { requests.forEach(controller => controller.abort()); requests.clear() })
  return { costs }
}
