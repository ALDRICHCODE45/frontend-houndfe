/**
 * Requests the authenticated dashboard shell makes on every page, independent of the surface under test.
 * They are declared explicitly (exact method + path) so the strict network keeps failing on anything else.
 *
 * - `GET /notifications/unread-count`: the notifications bell badge (NotificationsCenter → useUnreadCount).
 *   It polls every 30 s while the tab is visible, so its count is not bounded; a surface's own request
 *   budget is asserted with `surfaceRequests()`, which leaves these shell reads out.
 */
import type { DeclaredRoute, RouteRequestLog } from './network'

export const APP_SHELL_ROUTES: readonly DeclaredRoute[] = Object.freeze([
  { method: 'GET', path: '/notifications/unread-count', json: { count: 0 } },
])

const isAppShellRequest = (request: RouteRequestLog): boolean =>
  APP_SHELL_ROUTES.some((route) => route.method === request.method && route.path === request.path)

/** The surface's declared routes plus the dashboard shell routes. */
export const withAppShell = (routes: readonly DeclaredRoute[]): DeclaredRoute[] => [...routes, ...APP_SHELL_ROUTES]

/** The logged requests that belong to the surface under test (shell reads excluded). */
export const surfaceRequests = (requests: readonly RouteRequestLog[]): RouteRequestLog[] =>
  requests.filter((request) => !isAppShellRequest(request))
