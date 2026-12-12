/**
 * linked-products T2 (handoff 75 §3.1): the other branches offered by «También crear en», loaded
 * when an alta opens (and reusable by «Copiar a…» in T3). Plain refs instead of a query: the list
 * is small, depends on the session branch and must be fresh each time the form opens. A failed
 * load never blocks the alta: `branches` stays null and «También crear en» simply does not show.
 */
import { ref } from 'vue'
import { productLinksApi } from '../api/product-links.api'
import type { LinkableBranch } from '../interfaces/product-links.types'

export function useLinkedBranches() {
  const branches = ref<LinkableBranch[] | null>(null)
  const loading = ref(false)
  const error = ref(false)
  let request = 0

  async function load(): Promise<void> {
    const current = ++request
    loading.value = true
    error.value = false
    try {
      const items = await productLinksApi.listBranches()
      if (current !== request) return
      branches.value = items
    } catch {
      if (current !== request) return
      branches.value = null
      error.value = true
    } finally {
      if (current === request) loading.value = false
    }
  }

  return { branches, loading, error, load }
}
