/**
 * Recovery for navigations that fail silently (owner bug, also in production): a lazy route chunk
 * that cannot be fetched — a deploy replaced the hashed files, or the dev server re-optimized its
 * dependencies — rejects the navigation, and without `router.onError` the sidebar simply stops
 * working until a reload. A chunk error reloads the target once (guarded so it never loops); every
 * other navigation error is logged so the next failure is visible. Targets are reduced to their path.
 */

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i

const GUARD_KEY = 'hf:chunk-reload'
/** A second failure for the same target within this window is reported instead of reloaded. */
const GUARD_WINDOW_MS = 60_000

export interface RouterErrorDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  assign: (url: string) => void
  log: (...args: unknown[]) => void
  now: () => number
}

export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR.test(error.message)
}

function readGuard(storage: RouterErrorDeps['storage']): { target: string; at: number } | null {
  try {
    const raw = storage.getItem(GUARD_KEY)
    const parsed = raw ? (JSON.parse(raw) as { target?: unknown; at?: unknown }) : null
    return parsed && typeof parsed.target === 'string' && typeof parsed.at === 'number' ? { target: parsed.target, at: parsed.at } : null
  } catch {
    return null
  }
}

/**
 * Only the path of a target is ever stored, reloaded or logged: a query or hash may carry a
 * secret (the password reset link token, verifier L10) that must not reach sessionStorage or
 * the console. A reload of the bare path is enough to recover from a stale chunk.
 */
function pathOnly(target: string): string {
  return target.split(/[?#]/, 1)[0] || '/'
}

export function handleRouterError(error: unknown, rawTarget: string, deps: RouterErrorDeps): 'reloaded' | 'reported' {
  const target = pathOnly(rawTarget)
  if (isChunkLoadError(error)) {
    const guard = readGuard(deps.storage)
    const now = deps.now()
    if (!guard || guard.target !== target || now - guard.at > GUARD_WINDOW_MS) {
      try {
        deps.storage.setItem(GUARD_KEY, JSON.stringify({ target, at: now }))
      } catch {
        // Storage unavailable: still reload once; the browser's own reload stops a loop.
      }
      deps.assign(target)
      return 'reloaded'
    }
  }
  deps.log('[router] navigation failed', target, error)
  return 'reported'
}

/** Browser wiring for `router.onError`. */
export function browserRouterErrorDeps(): RouterErrorDeps {
  return {
    storage: window.sessionStorage,
    assign: (url) => window.location.assign(url),
    log: (...args) => console.error(...args),
    now: () => Date.now(),
  }
}
