/**
 * bulk-selling T1 (S2, S3, handoff 73 §3, §11): converting a product to bulk and back.
 *
 * Opening reads the fresh stock snapshot (GET /inventory/products/:id/stock) for the preview and
 * its `untracked.version` as `expectedVersion`; without it (no inventory permission, network) the
 * conversion still goes, without the version. The preview comes from the product's own display
 * text; nothing is divided here. Errors stay in the dialog: blockers by kind (§3.4) or the
 * quantities that are not whole kg (§3.3).
 */
import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { inventoryApi } from '@/features/POS/inventory/api/inventory.api'
import { productBulkApi } from '../api/product-bulk.api'
import { notifyBulkConverted } from '../utils/bulkConversionEvents'
import type { ProductDetail } from '../interfaces/product.types'
import { canOfferBulk, conversionPreview, readBulkConversionError, type BulkConversionError } from '../utils/bulk'

export function useProductBulkConversion(
  product: MaybeRefOrGetter<ProductDetail | null | undefined>,
  onConverted: (detail: ProductDetail) => void,
) {
  const isBulk = computed(() => toValue(product)?.soldInBulk === true)
  /** Bulk products can always go back; only KILOGRAMO / LITRO non-services can become bulk. */
  const available = computed(() => {
    const current = toValue(product)
    return !!current && (isBulk.value || canOfferBulk(current))
  })

  const open = ref(false)
  const submitting = ref(false)
  const error = shallowRef<BulkConversionError | null>(null)
  const expectedVersion = ref<number | undefined>(undefined)

  const preview = computed(() => {
    const current = toValue(product)
    if (!current) return null
    return conversionPreview({
      toBulk: !isBulk.value,
      unit: current.unit,
      useStock: current.useStock,
      quantityDisplay: current.quantityDisplay ?? String(current.quantity),
      displayUnit: current.displayUnit ?? null,
      activePresentations: current.presentations?.length ?? 0,
    })
  })

  async function start() {
    const current = toValue(product)
    if (!current) return
    error.value = null
    expectedVersion.value = undefined
    open.value = true
    try {
      const snapshot = await inventoryApi.getStock(current.id)
      expectedVersion.value = snapshot.product.untracked.version
    } catch {
      // No snapshot: convert without the optimistic version (it is optional, §3).
    }
  }

  async function confirm() {
    const current = toValue(product)
    if (!current || submitting.value) return
    submitting.value = true
    error.value = null
    try {
      const body = {
        soldInBulk: !isBulk.value,
        ...(expectedVersion.value !== undefined ? { expectedVersion: expectedVersion.value } : {}),
      }
      const detail = await productBulkApi.convert(current.id, body)
      open.value = false
      // Verify item 1: the POS forgets what it knew about this product («bulk or not»).
      notifyBulkConverted(current.id)
      onConverted(detail)
    } catch (caught) {
      error.value = readBulkConversionError(caught, current.displayUnit ?? null)
    } finally {
      submitting.value = false
    }
  }

  function close() {
    if (submitting.value) return
    open.value = false
  }

  return { isBulk, available, open, submitting, error, preview, start, confirm, close }
}
