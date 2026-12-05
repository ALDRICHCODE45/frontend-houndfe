import { readonly, shallowRef, type Ref } from 'vue'
import type { Router } from 'vue-router'

/**
 * What happens when the API reports that the session ended (AUTH-RRHH-16/-22).
 *
 * - A live session that expires lands on `/login?redirect=<the screen>` so the
 *   person returns to their work, and the login says why. The return path is
 *   only ever an internal app path, never `/login` itself.
 * - A voluntary logout lands on a plain `/login` (the logout handler navigates).
 *   Its 401 echoes (requests still in flight while, or after, the session ends)
 *   never claim an expiry and never add a return path.
 * - The public catalog has no session to lose: it stays where it is.
 */

export const SESSION_EXPIRED_NOTICE = 'Tu sesión expiró, vuelve a entrar.'

const notice = shallowRef<string | null>(null)
let voluntaryLogouts = 0

/** The reason the login shows, or null. */
export function useSessionNotice(): Readonly<Ref<string | null>> {
  return readonly(notice)
}

export function clearSessionNotice(): void {
  notice.value = null
}

/**
 * Marks a logout the person asked for; returns the function that ends the mark.
 * While marked, session-expired events neither show the notice nor navigate
 * (the logout handler does its own navigation).
 */
export function markVoluntaryLogout(): () => void {
  voluntaryLogouts++
  notice.value = null
  let ended = false
  return () => {
    if (ended) return
    ended = true
    voluntaryLogouts--
  }
}

export interface SessionExpiryDeps {
  router: Router
  authStore: { accessToken: string | null; clearSession: () => void }
}

const PUBLIC_CATALOG_ROUTES = new Set(['public-catalog', 'public-catalog-product'])

/** An in-app path to come back to: rooted, not protocol-relative, not the login. */
export function safeReturnPath(fullPath: string): string | null {
  if (!fullPath.startsWith('/') || fullPath.startsWith('//') || fullPath.includes('\\')) return null
  const path = fullPath.split(/[?#]/, 1)[0]!
  if (path === '/' || path === '/login' || path.startsWith('/login/')) return null
  return fullPath
}

export function handleSessionExpired({ router, authStore }: SessionExpiryDeps): void {
  const currentRoute = router.currentRoute.value
  const isOnLogin = currentRoute.path === '/login'
  const isOnPublicCatalog =
    typeof currentRoute.name === 'string' && PUBLIC_CATALOG_ROUTES.has(currentRoute.name)
  const loggingOut = voluntaryLogouts > 0
  const hadSession = authStore.accessToken !== null

  authStore.clearSession()

  if (loggingOut || isOnPublicCatalog || isOnLogin) return
  if (!hadSession) {
    void router.replace({ path: '/login' })
    return
  }
  notice.value = SESSION_EXPIRED_NOTICE
  const redirect = safeReturnPath(currentRoute.fullPath)
  void router.replace(redirect ? { path: '/login', query: { redirect } } : { path: '/login' })
}
