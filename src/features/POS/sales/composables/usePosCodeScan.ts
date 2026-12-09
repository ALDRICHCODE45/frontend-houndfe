import { onScopeDispose, type Ref } from 'vue'
import { createHttpSearchSources } from '@/features/global-search/remote/httpRemoteSource'
import type {
  GlobalSearchRemoteSource,
  RemoteProductMeta,
  RemoteSearchResponse,
} from '@/features/global-search/remote/remote.types'
import type { PosCatalogItem } from '../interfaces/sale.types'

/**
 * ODD pos-barcode-scan T1 (S1–S4) — Enter in «Buscar producto» resolves the
 * typed code to an EXACT product through the global search contract
 * (GET /search `exact`, handoff 47 §4: SKU, then barcode, product or variant).
 * The pos-catalog search is a fuzzy list, so it never decides what to add.
 *
 * Binding (S4): each Enter starts its own lookup for the text typed before it,
 * and the answers are handled in Enter order. A visible (maybe stale) card is
 * never used to decide the add. When the scanner types the next code before
 * the previous answer, the pending text is split off, so each code is looked
 * up alone; an added code is removed from the front of the input.
 */

export type PosCodeMatch =
  /**
   * `soldInBulk` from the search row (handoff 73 §5.2; absent on an older backend). `item` = the POS
   * catalog product when the code was resolved there (cashier path), so no lookup is needed.
   */
  | { kind: 'add'; productId: string; variantId: string | null; soldInBulk?: boolean; item?: PosCatalogItem }
  /** bulk-selling T2: the code of a presentation of a bulk product (when GET /search reports it). */
  | { kind: 'add-presentation'; productId: string; variantId: string | null; presentationId: string }
  | { kind: 'pick-variant'; productId: string }
  | { kind: 'not-addable'; title: string; outOfStock: boolean }
  | { kind: 'not-found' }
  | { kind: 'error' }

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

/** The exact product of one GET /search answer (any other scope is not a product code). */
export function resolvePosCode(response: RemoteSearchResponse | null): PosCodeMatch {
  const exact = response?.exact
  if (!exact || exact.scope !== 'products') return { kind: 'not-found' }
  const meta = exact.item.meta as Partial<RemoteProductMeta>
  const productId = str(meta.productId) ?? exact.item.id
  const variantId = str(meta.variantId)
  // Handoff 73 §5.2: a presentation row (`kind: "PRESENTATION"`) adds one pack; it is `addable` only
  // when a whole pack fits in stock.
  const presentationId = str((meta as { presentationId?: unknown }).presentationId)
  if (presentationId) {
    if (meta.addable === false) return { kind: 'not-addable', title: exact.item.title, outOfStock: true }
    return { kind: 'add-presentation', productId, variantId, presentationId }
  }
  if (meta.hasVariants === true && !variantId) return { kind: 'pick-variant', productId }
  if (meta.addable === true) {
    const soldInBulk = (meta as { soldInBulk?: unknown }).soldInBulk
    return typeof soldInBulk === 'boolean'
      ? { kind: 'add', productId, variantId, soldInBulk }
      : { kind: 'add', productId, variantId }
  }
  return {
    kind: 'not-addable',
    title: exact.item.title,
    outOfStock: typeof meta.stock === 'number' && meta.stock <= 0,
  }
}

/**
 * Handoff 73 §5.1 — the cashier path (no read:Product, so no GET /search): the code is looked up in
 * the POS catalog (read:Sale). A presentation code comes back as `matchedPresentation`; otherwise only
 * a product or variant whose barcode or SKU is exactly the code is taken (the catalog search is fuzzy).
 */
export function resolvePosCatalogCode(code: string, items: readonly PosCatalogItem[]): PosCodeMatch {
  const presentationHit = items.find((item) => item.matchedPresentation)
  if (presentationHit?.matchedPresentation) {
    const presentation = presentationHit.matchedPresentation
    return {
      kind: 'add-presentation',
      productId: presentationHit.id,
      variantId: presentation.variantId ?? null,
      presentationId: presentation.id,
    }
  }
  const wanted = code.trim()
  const same = (value: string | null | undefined, caseless = false) =>
    !!value && (caseless ? value.trim().toUpperCase() === wanted.toUpperCase() : value.trim() === wanted)
  for (const item of items) {
    if (same(item.barcode) || same(item.sku, true)) {
      if (item.hasVariants) return { kind: 'pick-variant', productId: item.id }
      return { kind: 'add', productId: item.id, variantId: null, soldInBulk: item.soldInBulk === true, item }
    }
    const variant = item.variants.find((v) => same(v.barcode) || same(v.sku, true))
    if (variant) return { kind: 'add', productId: item.id, variantId: variant.id, soldInBulk: item.soldInBulk === true, item }
  }
  return { kind: 'not-found' }
}

export interface PosCodeScanOptions {
  /** Called once per scanned code, in scan order, with the code's own answer. */
  onMatch: (match: PosCodeMatch, code: string) => void
  /** Defaults to the global search's live GET /search source. */
  remote?: GlobalSearchRemoteSource
  /**
   * Handoff 73 §5.1: resolves a code without GET /search (the cashier path through the POS catalog).
   * Read on every scan, so a permission change applies to the next code.
   */
  resolve?: () => ((code: string, signal: AbortSignal) => Promise<PosCodeMatch>) | null
}

export function usePosCodeScan(query: Ref<string>, options: PosCodeScanOptions) {
  const remote = options.remote ?? createHttpSearchSources().remote
  const controllers = new Set<AbortController>()
  let disposed = false
  // Input text that belongs to Enters still waiting for their answer.
  let pendingText = ''
  let queue: Promise<void> = Promise.resolve()

  function lookup(code: string): Promise<PosCodeMatch> {
    const controller = new AbortController()
    controllers.add(controller)
    const custom = options.resolve?.() ?? null
    const answer: Promise<PosCodeMatch> = custom
      ? custom(code, controller.signal).catch((): PosCodeMatch => ({ kind: 'error' }))
      : remote
          .searchRemote(code, ['products'], { signal: controller.signal, limit: 1 })
          .then(resolvePosCode, (): PosCodeMatch => ({ kind: 'error' }))
    return answer.finally(() => controllers.delete(controller))
  }

  function settle(segment: string, code: string, match: PosCodeMatch) {
    pendingText = pendingText.startsWith(segment) ? pendingText.slice(segment.length) : ''
    if (disposed) return
    if ((match.kind === 'add' || match.kind === 'add-presentation') && query.value.startsWith(segment)) {
      query.value = query.value.slice(segment.length)
    }
    options.onMatch(match, code)
  }

  /** The Enter of «Buscar producto». Returns false when there is no code to look up. */
  function submit(): boolean {
    const raw = query.value
    if (!pendingText || !raw.startsWith(pendingText)) pendingText = ''
    const segment = raw.slice(pendingText.length)
    const code = segment.trim()
    if (!code) return false
    pendingText += segment
    const answer = lookup(code)
    queue = queue.then(async () => settle(segment, code, await answer))
    return true
  }

  onScopeDispose(() => {
    disposed = true
    for (const controller of controllers) controller.abort()
    controllers.clear()
  })

  return { submit }
}
