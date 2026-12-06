export const AUTH_SESSION_EXPIRED_EVENT = 'hound:auth-session-expired'

/**
 * `branch-access-lost` (SMOKE-02, handoff 51 §9): the refresh succeeded but returned no
 * permissions for the token's branch — the person was removed from it. The session itself
 * is still valid; the listener decides where they go.
 */
export type SessionExpiredReason =
  | 'missing-refresh-token'
  | 'refresh-failed'
  | 'tenant-required'
  | 'branch-access-lost'

/** Spanish notice for a person removed from the branch they were working in. */
export const BRANCH_ACCESS_LOST_NOTICE = 'Ya no tienes acceso a esta sucursal.'

let lastReason: SessionExpiredReason | null = null

/**
 * The reason of the event being (or last) dispatched. Listeners run synchronously inside
 * `emitSessionExpired`, so a listener that does not receive the reason can still tell a
 * lost branch from a real expiry.
 */
export function getLastSessionExpiredReason(): SessionExpiredReason | null {
  return lastReason
}

export function emitSessionExpired(reason: SessionExpiredReason) {
  lastReason = reason
  if (typeof window === 'undefined') return

  window.dispatchEvent(
    new CustomEvent<SessionExpiredReason>(AUTH_SESSION_EXPIRED_EVENT, {
      detail: reason,
    }),
  )
}

export function onSessionExpired(handler: (reason: SessionExpiredReason) => void) {
  if (typeof window === 'undefined') {
    return () => undefined
  }

  const listener = (event: Event) => {
    const customEvent = event as CustomEvent<SessionExpiredReason>
    handler(customEvent.detail)
  }

  window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, listener)

  return () => {
    window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, listener)
  }
}
