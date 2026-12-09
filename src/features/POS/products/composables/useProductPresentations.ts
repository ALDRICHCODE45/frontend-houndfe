/**
 * bulk-selling T1 (S2 «armar presentaciones», handoff 73 §4): the presentations of one bulk product.
 *
 * Reads every presentation (`archived=include`) so an archived one can be restored. Create and
 * edit send `baseQuantityKg` (kg with decimals); archive / restore go through PATCH `archived`
 * (§12.6: archive instead of delete; an archived one keeps its SKU and barcode).
 */
import { ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { productBulkApi } from '../api/product-bulk.api'
import type { CreatePresentationBody, ProductPresentation, UpdatePresentationBody } from '../interfaces/bulk.types'

export function useProductPresentations(productId: MaybeRefOrGetter<string>, onChanged: () => void = () => {}) {
  const presentations = shallowRef<ProductPresentation[]>([])
  const isLoading = ref(false)
  const loadError = ref(false)
  const pendingId = ref<string | null>(null)

  async function load() {
    const id = toValue(productId)
    if (!id) return
    isLoading.value = true
    loadError.value = false
    try {
      const list = await productBulkApi.listPresentations(id, 'include')
      presentations.value = [...list].sort(
        (a, b) => Number(a.archivedAt !== null) - Number(b.archivedAt !== null) || a.position - b.position,
      )
    } catch {
      loadError.value = true
    } finally {
      isLoading.value = false
    }
  }

  async function afterChange() {
    onChanged()
    await load()
  }

  async function create(body: CreatePresentationBody) {
    await productBulkApi.createPresentation(toValue(productId), body)
    await afterChange()
  }

  async function update(presentationId: string, body: UpdatePresentationBody) {
    await productBulkApi.updatePresentation(toValue(productId), presentationId, body)
    await afterChange()
  }

  async function setArchived(presentationId: string, archived: boolean) {
    pendingId.value = presentationId
    try {
      await (archived
        ? productBulkApi.archivePresentation(toValue(productId), presentationId)
        : productBulkApi.restorePresentation(toValue(productId), presentationId))
      await afterChange()
    } finally {
      pendingId.value = null
    }
  }

  watch(() => toValue(productId), () => void load(), { immediate: true })

  return { presentations, isLoading, loadError, pendingId, load, create, update, setArchived }
}
