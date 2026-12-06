import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'

export const FORGOT_PASSWORD_ROUTE_NAME = 'forgot-password'
export const RESET_PASSWORD_ROUTE_NAME = 'reset-password'

/**
 * The reset token from the email link (handoff 51 §2). It is kept only in this module's
 * memory: never in the URL, storage, a store or a log. A reload of the clean page has no
 * token, so the view shows the dead-link message and offers a new link.
 */
let pendingToken: string | null = null

/**
 * Router guard step: on `/reset-password?token=…` keep the token in memory and redirect
 * (replacing the history entry) to the same page without query or hash, before any
 * session work or view rendering sees the token URL. Any other location returns null.
 *
 * The redirect only lands after session hydration and the lazy view chunk, so the address
 * bar is cleaned right here too (verifier L10): until then chunk recovery or a log could
 * read the token from `window.location`.
 */
export function captureResetTokenFromRoute(to: RouteLocationNormalized): RouteLocationRaw | null {
  if (to.name !== RESET_PASSWORD_ROUTE_NAME || !('token' in to.query)) return null
  const raw = to.query.token
  pendingToken = typeof raw === 'string' && raw.trim() !== '' ? raw : null
  clearTokenFromAddressBar()
  return { name: RESET_PASSWORD_ROUTE_NAME, query: {}, hash: '', replace: true }
}

/** Replaces the current entry with its bare path when the address bar holds a `token`. */
function clearTokenFromAddressBar(): void {
  if (typeof window === 'undefined') return
  const { pathname, search } = window.location
  if (!new URLSearchParams(search).has('token')) return
  window.history.replaceState(window.history.state, '', pathname)
}

/** Hands the captured token out once; the caller keeps it only as long as it needs it. */
export function takeResetToken(): string | null {
  const token = pendingToken
  pendingToken = null
  return token
}
