/**
 * bulk-selling verify item 1 + L1 — «is this product bulk?» for entry points that only know ids
 * (a scan off the visible cards, global search, «Vender ahora»). Reads the POS product
 * (GET /sales/pos-catalog/:productId, read:Sale), which also carries its presentations (§5.1).
 *
 * - A failure (network, timeout, malformed answer) is reported as `{ ok: false }` and never cached:
 *   the caller shows a retry message and never adds (a unit add of a bulk product is 1 gram).
 * - A success is remembered for `LOOKUP_TTL_MS` and dropped at once when the product is converted
 *   (`notifyBulkConverted`).
 * - A hung request gives up after `LOOKUP_TIMEOUT_MS`, so it cannot block the scans queued behind it.
 */
import { onBulkConverted } from '@/features/POS/products/utils/bulkConversionEvents'
import { saleApi } from '../api/sale.api'
import type { PosCatalogItem } from '../interfaces/sale.types'

export const LOOKUP_TTL_MS = 60_000
export const LOOKUP_TIMEOUT_MS = 8_000

export const LOOKUP_FAILED_MESSAGE = 'No se pudo revisar el producto. Revisa la conexión e inténtalo de nuevo.'

export type PosProductLookup = { ok: true; item: PosCatalogItem } | { ok: false }

const cache = new Map<string, { at: number; item: PosCatalogItem }>()
const inFlight = new Map<string, Promise<PosProductLookup>>()

export function resetPosProductLookups(productId?: string): void {
  if (productId === undefined) {
    cache.clear()
    inFlight.clear()
    return
  }
  cache.delete(productId)
  inFlight.delete(productId)
}

onBulkConverted((productId) => resetPosProductLookups(productId))

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOOKUP_TIMEOUT_MS)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

export function lookupPosProduct(productId: string): Promise<PosProductLookup> {
  const cached = cache.get(productId)
  if (cached && Date.now() - cached.at <= LOOKUP_TTL_MS) return Promise.resolve({ ok: true, item: cached.item })
  if (cached) cache.delete(productId)
  const pending = inFlight.get(productId)
  if (pending) return pending
  const request: Promise<PosProductLookup> = withTimeout(Promise.resolve().then(() => saleApi.getProductDetail(productId)))
    .then((detail): PosProductLookup => {
      if (!detail || typeof detail !== 'object' || typeof (detail as { id?: unknown }).id !== 'string') return { ok: false }
      const item = detail as PosCatalogItem
      cache.set(productId, { at: Date.now(), item })
      return { ok: true, item }
    })
    .catch((): PosProductLookup => ({ ok: false }))
    .finally(() => {
      if (inFlight.get(productId) === request) inFlight.delete(productId)
    })
  inFlight.set(productId, request)
  return request
}
