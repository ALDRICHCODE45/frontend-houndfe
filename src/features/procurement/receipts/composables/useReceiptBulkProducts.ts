import { onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { purchaseOrderProductsApi } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { bulkUnitOf, type BulkScale } from '@/features/POS/products/utils/bulk'

/**
 * Handoff 73 §10.1: which products of a purchase order are sold in bulk, so their lines are received in kg. Since doc 69
 * §9.13 every order line carries soldInBulk / quantityScale / displayUnit, so this is only a FALLBACK for an older
 * answer without them: it asks GET /products/:id once per product, only for lines without the fields whose unit can
 * be bulk (KILOGRAMO / LITRO, §12.7). With the fields present it asks nothing and settles at once. The receipt form waits for it (`settled`): a line is never
 * shown in pieces first and in kg later. A failed or forbidden read leaves the product in whole units, as before
 * (its decimal pending stays out of the receipt and the body never carries grams).
 *
 * Resolved once per open form: once the order is known and its lookup settled, later changes of its lines or of the
 * permission are ignored, since re-reading would hide the form and remount it, losing what was typed. Only a new
 * `resetKey` (another session or branch, where the form restarts anyway) reads again.
 */
export function useReceiptBulkProducts(
  order: MaybeRefOrGetter<PurchaseOrder | null>,
  canReadProduct: MaybeRefOrGetter<boolean>,
  resetKey: MaybeRefOrGetter<string> = '',
) {
  const bulkProducts = shallowRef<Record<string, BulkScale | null>>({})
  const settled = shallowRef(false)
  let controller: AbortController | null = null
  let frozen = false
  onBeforeUnmount(() => controller?.abort())

  function signature(): string {
    const current = toValue(order)
    if (!current || !toValue(canReadProduct)) return ''
    const ids = new Set<string>()
    for (const line of current.lines) {
      const unit = current.lineDisplaySnapshots.find(item => item.lineId === line.lineId)?.unit
      // Doc 69 §9.13: a line that carries soldInBulk needs no lookup (this is a fallback for an older backend).
      if (line.productId && typeof line.soldInBulk !== 'boolean' && bulkUnitOf(unit)) ids.add(line.productId)
    }
    return [...ids].sort().join('|')
  }
  async function load(value: string) {
    controller?.abort()
    controller = null
    const forOrder = Boolean(toValue(order))
    const ids = value ? value.split('|') : []
    if (!ids.length) { bulkProducts.value = {}; settled.value = true; frozen = forOrder; return }
    settled.value = false
    const current = new AbortController()
    controller = current
    const read = await Promise.allSettled(ids.map(id => purchaseOrderProductsApi.bulkScale(id, current.signal)))
    if (current.signal.aborted) return
    bulkProducts.value = Object.fromEntries(ids.map((id, index) => {
      const result = read[index]!
      return [id, result.status === 'fulfilled' ? result.value : null]
    }))
    settled.value = true
    frozen = forOrder
  }

  watch(signature, value => { if (!frozen) void load(value) }, { immediate: true })
  watch(() => toValue(resetKey), () => { frozen = false; void load(signature()) })

  return { bulkProducts, settled }
}
