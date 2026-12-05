import { http } from '@/core/shared/api/http'
import type {
  GlobalSearchRecentsSource,
  GlobalSearchRemoteSource,
  RemoteSearchResponse,
  SearchRecent,
  SearchRecentInput,
} from './remote.types'

/**
 * ODD global-search T3b/T3c — the live sources over the shared `http` client
 * (Bearer token and tenant header come from its interceptors).
 *
 * - `GET /search?q=&scopes=&limit=` (handoff 47 §1–§4). Debounce, stale-request
 *   abort and the per-scope limit are decided by `useGlobalSearch`; this adapter
 *   only keeps the request inside the contract (q ≤ 200, limit 1–10).
 * - `GET / POST / DELETE /me/search-recents` (§7).
 *
 * Privacy (risk item 2): nothing here logs the query or the response; a phone
 * typed in the field only travels in the request itself.
 */

const MAX_QUERY = 200
const MAX_LABEL = 120
const ENTITY_KINDS = new Set(['product', 'customer', 'sale', 'quotation'])

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return 3
  return Math.min(10, Math.max(1, Math.round(limit)))
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL)
}

export interface GlobalSearchSources {
  remote: GlobalSearchRemoteSource
  recents: GlobalSearchRecentsSource
}

export function createHttpSearchSources(): GlobalSearchSources {
  const remote: GlobalSearchRemoteSource = {
    available: true,
    async searchRemote(q, scopes, options = {}) {
      const { data } = await http.get<Partial<RemoteSearchResponse>>('/search', {
        params: { q: q.slice(0, MAX_QUERY), scopes: scopes.join(','), limit: clampLimit(options.limit) },
        signal: options.signal,
      })
      return { groups: Array.isArray(data?.groups) ? data.groups : [], exact: data?.exact ?? null }
    },
  }

  const recents: GlobalSearchRecentsSource = {
    async list(signal) {
      const { data } = await http.get<SearchRecent[]>('/me/search-recents', { signal })
      return Array.isArray(data) ? data : []
    },
    async add(input: SearchRecentInput) {
      const label = normalizeLabel(input.label)
      if (!label) return
      const refId = input.kind === 'query' ? null : (input.refId ?? null)
      // product/customer/sale/quotation need their UUID; the server would answer 400.
      if (ENTITY_KINDS.has(input.kind) && !refId) return
      await http.post('/me/search-recents', refId ? { kind: input.kind, refId, label } : { kind: input.kind, label })
    },
    async clear() {
      await http.delete('/me/search-recents')
    },
  }

  return { remote, recents }
}
