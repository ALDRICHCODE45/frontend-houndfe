import { computed, shallowRef } from 'vue'
import { saleApi } from '../api/sale.api'
import type { SaleCancelPreview } from '../interfaces/sale.types'

/**
 * `idle` (no preview asked: no payments, or no sale id), `loading`, `ready`, or `unavailable` (the
 * call failed or the endpoint does not exist yet on an older backend: the dialog falls back to the
 * cancel of today and never blocks it).
 */
export type SaleCancelPreviewStatus = 'idle' | 'loading' | 'ready' | 'unavailable'

/**
 * Handoff 74 §3.2 (T5): the refund the cancel would create, read fresh every time the dialog opens
 * (money must be current, so it is not cached). A late answer of an older load is ignored.
 */
export function useSaleCancelPreview() {
  const status = shallowRef<SaleCancelPreviewStatus>('idle')
  const preview = shallowRef<SaleCancelPreview | null>(null)
  let generation = 0

  async function load(saleId: string): Promise<void> {
    const current = ++generation
    status.value = 'loading'
    preview.value = null
    try {
      const value = await saleApi.getCancelPreview(saleId)
      if (current !== generation) return
      preview.value = value
      status.value = 'ready'
    } catch {
      if (current !== generation) return
      status.value = 'unavailable'
    }
  }

  function reset(): void {
    generation += 1
    status.value = 'idle'
    preview.value = null
  }

  return { status: computed(() => status.value), preview: computed(() => preview.value), load, reset }
}
