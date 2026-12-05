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
 */
export function captureResetTokenFromRoute(to: RouteLocationNormalized): RouteLocationRaw | null {
  if (to.name !== RESET_PASSWORD_ROUTE_NAME || !('token' in to.query)) return null
  const raw = to.query.token
  pendingToken = typeof raw === 'string' && raw.trim() !== '' ? raw : null
  return { name: RESET_PASSWORD_ROUTE_NAME, query: {}, hash: '', replace: true }
}

/** Hands the captured token out once; the caller keeps it only as long as it needs it. */
export function takeResetToken(): string | null {
  const token = pendingToken
  pendingToken = null
  return token
}
