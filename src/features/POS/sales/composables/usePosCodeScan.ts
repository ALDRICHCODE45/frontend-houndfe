import { onScopeDispose, type Ref } from 'vue'
import { createHttpSearchSources } from '@/features/global-search/remote/httpRemoteSource'
import type {
  GlobalSearchRemoteSource,
  RemoteProductMeta,
  RemoteSearchResponse,
} from '@/features/global-search/remote/remote.types'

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
  | { kind: 'add'; productId: string; variantId: string | null }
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
  if (meta.hasVariants === true && !variantId) return { kind: 'pick-variant', productId }
  if (meta.addable === true) return { kind: 'add', productId, variantId }
  return {
    kind: 'not-addable',
    title: exact.item.title,
    outOfStock: typeof meta.stock === 'number' && meta.stock <= 0,
  }
}

export interface PosCodeScanOptions {
  /** Called once per scanned code, in scan order, with the code's own answer. */
  onMatch: (match: PosCodeMatch, code: string) => void
  /** Defaults to the global search's live GET /search source. */
  remote?: GlobalSearchRemoteSource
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
    return remote
      .searchRemote(code, ['products'], { signal: controller.signal, limit: 1 })
      .then(resolvePosCode, (): PosCodeMatch => ({ kind: 'error' }))
      .finally(() => controllers.delete(controller))
  }

  function settle(segment: string, code: string, match: PosCodeMatch) {
    pendingText = pendingText.startsWith(segment) ? pendingText.slice(segment.length) : ''
    if (disposed) return
    if (match.kind === 'add' && query.value.startsWith(segment)) {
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
