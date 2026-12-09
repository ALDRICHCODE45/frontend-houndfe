import { readonly, shallowRef } from 'vue'

/**
 * «Vender ahora» outside the sale screen (owner L6): the palette leaves the
 * product here and opens the POS; the sale screen takes it once its drafts are
 * ready and runs its OWN new-tab + add-to-sale handlers. In memory only (a
 * reload drops it on purpose: nothing is added without a fresh press).
 */
export interface SaleIntent {
  productId: string
  variantId: string | null
  /** Handoff 73 §5.2: a PRESENTATION hit sells one pack of it, never the bare product. */
  presentationId?: string
}

const pending = shallowRef<SaleIntent | null>(null)

/** Read-only view for the sale screen's watcher. */
export const pendingSaleIntent = readonly(pending)

export function requestSaleWithProduct(intent: SaleIntent): void {
  pending.value = intent.presentationId
    ? { productId: intent.productId, variantId: intent.variantId, presentationId: intent.presentationId }
    : { productId: intent.productId, variantId: intent.variantId }
}

/** Returns the pending product once and clears it. */
export function takeSaleIntent(): SaleIntent | null {
  const intent = pending.value
  pending.value = null
  return intent
}
