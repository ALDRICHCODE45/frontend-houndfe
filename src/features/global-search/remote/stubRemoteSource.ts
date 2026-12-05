import type { GlobalSearchRemoteSource, RemoteSearchResponse } from './remote.types'

const EMPTY: RemoteSearchResponse = { groups: [], exact: null }

/**
 * T3a stub: no GET /search yet (T3b). It reports itself unavailable, so the
 * palette never calls it and shows its placeholder state for remote scopes.
 */
export function createStubRemoteSource(): GlobalSearchRemoteSource {
  return {
    available: false,
    async searchRemote() {
      return { groups: [...EMPTY.groups], exact: EMPTY.exact }
    },
  }
}
