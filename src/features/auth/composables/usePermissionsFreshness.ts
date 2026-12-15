import { onScopeDispose } from 'vue'
import { http as defaultHttp } from '@/core/shared/api/http'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { announceMovedArrival } from '@/features/auth/membership-moved/announceMovedArrival'
import { safeSessionStorage } from '@/features/auth/membership-moved/useMembershipMovedSwitch'

/**
 * Keeps the session's permissions fresh, so a permission granted or revoked by an administrator
 * reaches an open session without a new login or a branch switch. The permissions are refetched:
 * - when the tab becomes visible again (at most once per PERMISSIONS_REFRESH_MIN_GAP_MS);
 * - every PERMISSIONS_REFRESH_INTERVAL_MS while the tab is visible;
 * - right after the server answers 403 (at most once per PERMISSIONS_FORBIDDEN_MIN_GAP_MS), so a
 *   screen that just hit a revoked or newly granted permission corrects itself.
 * A failed refetch changes nothing: the previous permissions stay and the next trigger retries.
 */
export const PERMISSIONS_REFRESH_MIN_GAP_MS = 60_000
export const PERMISSIONS_REFRESH_INTERVAL_MS = 5 * 60_000
export const PERMISSIONS_FORBIDDEN_MIN_GAP_MS = 15_000

const PERMISSIONS_URL = '/auth/me/permissions'

interface FreshnessAuth {
  isAuthenticated: boolean
  permissionsLoaded: boolean
  fetchPermissions: () => Promise<unknown>
}

interface FreshnessHttp {
  interceptors: {
    response: {
      use: (onFulfilled: undefined, onRejected: (error: unknown) => unknown) => number
      eject: (id: number) => void
    }
  }
}

interface ForbiddenLike {
  response?: { status?: number }
  config?: { url?: string }
}

export function usePermissionsFreshness(
  options: { auth?: FreshnessAuth; http?: FreshnessHttp; announceArrival?: () => void } = {},
) {
  const auth: FreshnessAuth = options.auth ?? useAuthStore()
  // S7 (doc 80 §3.4): the session that just switched after «Te movieron a …» says where it is now.
  ;(
    options.announceArrival ??
    (() =>
      void announceMovedArrival({
        // Review R3-004: never throws where storage is blocked. R4-004: a failed banner import is
        // caught inside announceMovedArrival, which then keeps the arrival for the next screen.
        storage: safeSessionStorage(),
        show: (notice) =>
          import('@/features/auth/membership-moved/openMembershipMovedNotice').then(({ openMovedArrivalBanner }) =>
            openMovedArrivalBanner(notice),
          ),
      }))
  )()
  const http = (options.http ?? defaultHttp) as unknown as FreshnessHttp

  // The permissions were just loaded with the session (router guard), so the clock starts now.
  let lastRefresh = Date.now()
  let inFlight = false

  async function refresh(minGapMs: number) {
    if (!auth.isAuthenticated || !auth.permissionsLoaded || inFlight) return
    if (Date.now() - lastRefresh < minGapMs) return
    inFlight = true
    lastRefresh = Date.now()
    try {
      await auth.fetchPermissions()
    } catch {
      /* keep the previous permissions; the next trigger retries */
    } finally {
      inFlight = false
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible') void refresh(PERMISSIONS_REFRESH_MIN_GAP_MS)
  }

  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') void refresh(0)
  }, PERMISSIONS_REFRESH_INTERVAL_MS)

  const interceptorId = http.interceptors.response.use(undefined, (error: unknown) => {
    const failure = error as ForbiddenLike
    const url = failure?.config?.url ?? ''
    if (failure?.response?.status === 403 && !url.includes(PERMISSIONS_URL)) {
      void refresh(PERMISSIONS_FORBIDDEN_MIN_GAP_MS)
    }
    return Promise.reject(error)
  })

  document.addEventListener('visibilitychange', onVisibilityChange)

  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clearInterval(timer)
    http.interceptors.response.eject(interceptorId)
  })
}
